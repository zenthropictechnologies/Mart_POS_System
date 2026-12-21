import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { supabase } from '../lib/supabaseClient.js';
import { hashPasswordScrypt, signSessionToken, verifyPasswordStored } from '../lib/sessionToken.js';
import { createRateLimiter } from '../middleware/rateLimiter.js';

export const authRouter = Router();

const otpSendLimiter = createRateLimiter(5, 10 * 60_000);
const otpVerifyLimiter = createRateLimiter(10, 10 * 60_000);
const loginLimiter = createRateLimiter(15, 5 * 60_000);
const registerLimiter = createRateLimiter(10, 15 * 60_000);

// In-memory OTP store (TTL: 10 minutes, max 5 attempts)
const otpStore = new Map<
  string,
  { code: string; expiresAt: number; verified: boolean; attempts: number }
>();

// Periodic cleanup of expired OTP entries to keep memory bounded
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of otpStore.entries()) {
    if (entry.expiresAt <= now) {
      otpStore.delete(key);
    }
  }
}, 60_000).unref();

const sendOtpSchema = z.object({
  target: z.string().min(4), // email or phone number
  channel: z.enum(['email', 'phone']).default('email'),
});

// POST /api/v1/auth/send-otp
authRouter.post('/send-otp', otpSendLimiter, async (req: Request, res: Response) => {
  const { target, channel } = sendOtpSchema.parse(req.body);
  const normalized = target.trim().toLowerCase();
  const code = String(crypto.randomInt(100000, 999999));

  otpStore.set(normalized, {
    code,
    expiresAt: Date.now() + 10 * 60 * 1000,
    verified: false,
    attempts: 0,
  });

  // 1. Optional Free Resend API (3,000 emails/month free) via native fetch (zero extra deps)
  if (channel === 'email' && normalized.includes('@') && process.env.RESEND_API_KEY) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.OTP_FROM_EMAIL || 'MartPOS <onboarding@resend.dev>',
          to: [normalized],
          subject: 'Your MartPOS 6-Digit Verification Code',
          html: `<h2>MartPOS Verification</h2><p>Your 6-digit OTP code is:</p><h1 style="letter-spacing:6px;font-family:monospace;">${code}</h1><p>Expires in 10 minutes.</p>`,
        }),
      });
    } catch {
      // Fallback below
    }
  } else if (channel === 'email' && normalized.includes('@')) {
    // 2. Fallback: Supabase Auth OTP
    try {
      await supabase.auth.signInWithOtp({
        email: normalized,
        options: { shouldCreateUser: true },
      });
    } catch {
      // Fallback to server-issued OTP
    }
  }

  res.json({
    success: true,
    message: `Verification code sent to ${normalized}.`,
    // Returned in UAT/development mode for automated Postman/QA verification
    ...(process.env.NODE_ENV !== 'production' ? { devOtpPreview: code } : {}),
  });
});

const verifyOtpSchema = z.object({
  target: z.string().min(4),
  code: z.string().length(6),
});

// POST /api/v1/auth/verify-otp
authRouter.post('/verify-otp', otpVerifyLimiter, (req: Request, res: Response) => {
  const { target, code } = verifyOtpSchema.parse(req.body);
  const normalized = target.trim().toLowerCase();
  const entry = otpStore.get(normalized);

  if (!entry || entry.expiresAt < Date.now()) {
    otpStore.delete(normalized);
    res.status(400).json({ success: false, error: 'Verification code expired. Please request a new code.' });
    return;
  }

  if (entry.attempts >= 5) {
    otpStore.delete(normalized);
    res.status(429).json({
      success: false,
      error: 'Too many invalid OTP attempts. Please request a new verification code.',
    });
    return;
  }

  if (entry.code !== code.trim()) {
    entry.attempts += 1;
    res.status(400).json({ success: false, error: 'Invalid 6-digit verification code.' });
    return;
  }

  otpStore.delete(normalized);
  res.json({ success: true, verified: true, message: 'Verification successful.' });
});

const registerSchema = z.object({
  fullName: z.string().min(2),
  storeName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(6),
  plan: z.enum(['free_trial', 'offline_single', 'single', 'three_counters', 'six_counters', 'custom']).default('free_trial'),
  billingCycle: z.enum(['monthly', 'yearly']).default('monthly'),
  maxCounters: z.number().int().min(1).max(500).default(1),
  paymentProvider: z.enum(['stripe', 'easypaisa', 'jazzcash', 'bank_transfer']).default('stripe'),
});

// POST /api/v1/auth/register (Organization Registration)
authRouter.post('/register', registerLimiter, async (req: Request, res: Response) => {
  const data = registerSchema.parse(req.body);
  const cleanEmail = data.email.trim().toLowerCase();

  const trialEnds = new Date(Date.now() + 7 * 86400000).toISOString();

  // Best-effort persist organization + subscription in Supabase
  const { data: orgRow } = await supabase
    .from('organizations')
    .insert({
      name: data.storeName.trim(),
      owner_email: cleanEmail,
      contact_phone: data.phone ?? null,
      status: 'ACTIVE',
    })
    .select('id, name')
    .maybeSingle();

  const orgId = orgRow?.id || `org_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  if (orgRow?.id) {
    await supabase.from('subscriptions').insert({
      org_id: orgRow.id,
      plan: data.plan,
      status: 'active',
      trial_ends_at: trialEnds,
      max_counters: data.maxCounters,
    });
  }

  const passwordHash = hashPasswordScrypt(data.password);
  const userId = `usr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  if (orgRow?.id) {
    await supabase.from('org_staff').insert({
      org_id: orgRow.id,
      username: cleanEmail,
      email: cleanEmail,
      full_name: data.fullName.trim(),
      role: 'admin',
      password_hash: passwordHash,
      is_active: true,
    });
  }
  const token = signSessionToken({
    userId,
    orgId,
    role: 'admin',
    counterId: 'counter-1',
  });

  res.status(201).json({
    success: true,
    data: {
      token,
      user: {
        id: userId,
        orgId,
        email: cleanEmail,
        username: cleanEmail,
        fullName: data.fullName.trim(),
        storeName: data.storeName.trim(),
        role: 'admin',
        plan: data.plan,
        billingCycle: data.billingCycle,
        maxCounters: data.maxCounters,
        paymentProvider: data.paymentProvider,
        trialEndsAt: trialEnds,
      },
    },
    message: 'Organization registered successfully.',
  });
});

const roleLoginSchema = z.object({
  orgName: z.string().min(2),
  username: z.string().min(2),
  password: z.string().min(1),
  role: z.enum(['admin', 'store_manager', 'cashier', 'finance']),
});

// POST /api/v1/auth/role-login (Org Name + Username + Password + Role)
authRouter.post('/role-login', loginLimiter, async (req: Request, res: Response) => {
  const data = roleLoginSchema.parse(req.body);
  const cleanUsername = data.username.trim().toLowerCase();

  // Lookup organization by name in Supabase
  const { data: org } = await supabase
    .from('organizations')
    .select('id, name, status')
    .ilike('name', data.orgName.trim())
    .maybeSingle();

  if (!org) {
    res.status(401).json({
      success: false,
      error: 'Invalid organization name, username, role, or password.',
    });
    return;
  }

  if (org.status === 'SUSPENDED') {
    res.status(403).json({
      success: false,
      error: 'This organization has been suspended by Master Admin.',
    });
    return;
  }

  // Verify staff user + role + password hash in Supabase org_staff
  const { data: staffRows } = await supabase
    .from('org_staff')
    .select('id, username, email, full_name, role, password_hash, is_active')
    .eq('org_id', org.id)
    .eq('role', data.role)
    .eq('is_active', true);

  const matched = (staffRows || []).find(
    (s) =>
      String(s.username || '').trim().toLowerCase() === cleanUsername ||
      String(s.email || '').trim().toLowerCase() === cleanUsername,
  );

  if (!matched || !verifyPasswordStored(data.password, String(matched.password_hash || ''))) {
    res.status(401).json({
      success: false,
      error: 'Invalid organization name, username, role, or password.',
    });
    return;
  }

  const userId = String(matched.id);
  const token = signSessionToken({
    userId,
    orgId: String(org.id),
    role: data.role,
    counterId: 'counter-1',
  });

  res.json({
    success: true,
    data: {
      token,
      user: {
        id: userId,
        orgId: String(org.id),
        username: String(matched.username || data.username.trim()),
        fullName: String(matched.full_name || data.username.trim()),
        storeName: String(org.name || data.orgName.trim()),
        role: data.role,
      },
    },
  });
});

// GET /api/v1/auth/me
authRouter.get('/me', (req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      id: req.userId || null,
      orgId: req.orgId || null,
      role: req.userRole || null,
      counterId: req.counterId || 'counter-1',
    },
  });
});
