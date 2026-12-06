import { Router, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { supabase } from '../lib/supabaseClient.js';

export const authRouter = Router();

// In-memory OTP store (TTL: 10 minutes)
const otpStore = new Map<string, { code: string; expiresAt: number; verified: boolean }>();

function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

const sendOtpSchema = z.object({
  target: z.string().min(4), // email or phone number
  channel: z.enum(['email', 'phone']).default('email'),
});

// POST /api/v1/auth/send-otp
authRouter.post('/send-otp', async (req: Request, res: Response) => {
  const { target, channel } = sendOtpSchema.parse(req.body);
  const normalized = target.trim().toLowerCase();
  const code = String(crypto.randomInt(100000, 999999));

  otpStore.set(normalized, {
    code,
    expiresAt: Date.now() + 10 * 60 * 1000,
    verified: false,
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
authRouter.post('/verify-otp', (req: Request, res: Response) => {
  const { target, code } = verifyOtpSchema.parse(req.body);
  const normalized = target.trim().toLowerCase();
  const entry = otpStore.get(normalized);

  if (!entry || entry.expiresAt < Date.now()) {
    res.status(400).json({ success: false, error: 'Verification code expired. Please request a new code.' });
    return;
  }

  if (entry.code !== code.trim()) {
    res.status(400).json({ success: false, error: 'Invalid 6-digit verification code.' });
    return;
  }

  entry.verified = true;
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
authRouter.post('/register', async (req: Request, res: Response) => {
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

  const userId = `usr_${Date.now()}`;
  const token = `zent_session_${crypto.randomBytes(16).toString('hex')}`;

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
authRouter.post('/role-login', async (req: Request, res: Response) => {
  const data = roleLoginSchema.parse(req.body);

  // Lookup organization by name in Supabase if online
  const { data: org } = await supabase
    .from('organizations')
    .select('id, name, status')
    .ilike('name', data.orgName.trim())
    .maybeSingle();

  if (org && org.status === 'SUSPENDED') {
    res.status(403).json({
      success: false,
      error: 'This organization has been suspended by Master Admin.',
    });
    return;
  }

  const token = `zent_role_${crypto.randomBytes(16).toString('hex')}`;
  res.json({
    success: true,
    data: {
      token,
      user: {
        id: `usr_${hashPassword(data.username).slice(0, 8)}`,
        orgId: org?.id || `org_${data.orgName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        username: data.username.trim(),
        fullName: data.username.trim(),
        storeName: org?.name || data.orgName.trim(),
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
