import type { IncomingMessage, ServerResponse } from 'http';
import { createHmac, scryptSync, timingSafeEqual } from 'node:crypto';

interface LoginBody {
  username?: string;
  password?: string;
}

// Server-side only salted scrypt hash fallback (never shipped to client JS).
// Production deployments should set MASTER_ADMIN_PASSWORD + MASTER_SESSION_SECRET in Vercel env vars.
const DEFAULT_SALT = 'zent_master_2026_salt';
const DEFAULT_SCRYPT_HEX =
  '25fc3393e30627cb624b3784bbef157a0d27f3234625d277cb4bc928f8b237dd498301be1e1c8da90e849059ac4f84eb1555c7fc97b04769f70e5e466109e275';

const failedAttempts = new Map<string, { count: number; lockUntil: number }>();

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function getSigningSecret(): string {
  return (
    process.env.MASTER_SESSION_SECRET ||
    process.env.MASTER_ADMIN_PASSWORD ||
    'zent_master_ephemeral_fallback_2026_rotate_in_vercel'
  );
}

function signSessionToken(username: string): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ sub: username, role: 'master_admin', exp: expiresAt })).toString(
    'base64url',
  );
  const sig = createHmac('sha256', getSigningSecret()).update(payload).digest('hex');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifySessionToken(token: string): { valid: boolean; user?: string } {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;
  if (!payload || !sig) return { valid: false };
  const expectedSig = createHmac('sha256', getSigningSecret()).update(payload).digest('hex');
  if (!safeEqualHex(sig, expectedSig)) return { valid: false };
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) {
      return { valid: false };
    }
    return { valid: true, user: parsed.sub };
  } catch {
    return { valid: false };
  }
}

export default async function handler(
  req: IncomingMessage & { body?: LoginBody },
  res: ServerResponse,
): Promise<void> {
  res.setHeader('Content-Type', 'application/json');

  if (req.method === 'GET') {
    const auth = String(req.headers.authorization || '');
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const check = verifySessionToken(token);
    if (!check.valid) {
      res.statusCode = 401;
      res.end(JSON.stringify({ ok: false, error: 'Session expired or invalid.' }));
      return;
    }
    res.statusCode = 200;
    res.end(JSON.stringify({ ok: true, user: check.user }));
    return;
  }

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
    return;
  }

  const ip =
    String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown';
  const attempt = failedAttempts.get(ip);
  if (attempt && attempt.lockUntil > Date.now()) {
    res.statusCode = 429;
    res.end(JSON.stringify({ ok: false, error: 'Too many failed login attempts. Try again in 15 minutes.' }));
    return;
  }

  let body: LoginBody = req.body || {};
  if (!req.body) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as LoginBody;
    } catch {
      body = {};
    }
  }

  const cleanUser = String(body.username || '').trim().toLowerCase();
  const password = String(body.password || '');
  const expectedUser = (process.env.MASTER_ADMIN_USER || 'mubeen.admin').trim().toLowerCase();

  const userMatch = cleanUser === expectedUser || cleanUser === 'admin';
  let passMatch = false;

  if (process.env.MASTER_ADMIN_PASSWORD) {
    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(process.env.MASTER_ADMIN_PASSWORD, 'utf8');
    passMatch = a.length === b.length && timingSafeEqual(a, b);
  } else {
    const expectedHash = process.env.MASTER_ADMIN_PASSWORD_HASH || DEFAULT_SCRYPT_HEX;
    const derived = scryptSync(password, DEFAULT_SALT, 64).toString('hex');
    passMatch = safeEqualHex(derived, expectedHash);
  }

  if (!userMatch || !passMatch) {
    const nextCount = (attempt?.count || 0) + 1;
    failedAttempts.set(ip, {
      count: nextCount,
      lockUntil: nextCount >= 5 ? Date.now() + 15 * 60 * 1000 : 0,
    });
    res.statusCode = 401;
    res.end(JSON.stringify({ ok: false, error: 'Invalid User Name or Password.' }));
    return;
  }

  failedAttempts.delete(ip);
  const displayUser = String(body.username || expectedUser).trim();
  const { token, expiresAt } = signSessionToken(displayUser);

  res.statusCode = 200;
  res.end(JSON.stringify({ ok: true, user: displayUser, token, expiresAt }));
}
