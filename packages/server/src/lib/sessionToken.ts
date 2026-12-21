import crypto from 'node:crypto';

export interface SessionClaims {
  userId: string;
  orgId: string;
  role: string;
  counterId: string;
  exp: number;
}

function getSessionSecret(): string {
  return process.env.SESSION_SIGNING_SECRET || 'zent_server_session_secret_2026_rotate_in_prod';
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function signSessionToken(claims: Omit<SessionClaims, 'exp'>, ttlMs = 24 * 60 * 60 * 1000): string {
  const payload: SessionClaims = {
    ...claims,
    exp: Date.now() + ttlMs,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payloadB64).digest('hex');
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(payloadB64).digest('hex');
  if (!safeEqualHex(sig, expectedSig)) return null;

  try {
    const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionClaims;
    if (!claims.orgId || !claims.userId || !claims.exp || claims.exp < Date.now()) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordStored(password: string, stored: string): boolean {
  if (!stored) return false;

  // Format 1: scrypt$salt$hash
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expected] = parts;
    if (!salt || !expected) return false;
    const actual = crypto.scryptSync(password, salt, 64).toString('hex');
    return safeEqualHex(actual, expected);
  }

  // Format 2: pbkdf2_sha256$salt$hash (from Web security.ts)
  if (stored.startsWith('pbkdf2_sha256$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, saltHex, expected] = parts;
    if (!saltHex || !expected) return false;
    const saltBuf = Buffer.from(saltHex, 'hex');
    const actual = crypto.pbkdf2Sync(password, saltBuf, 100000, 32, 'sha256').toString('hex');
    return safeEqualHex(actual, expected);
  }

  // Legacy sha256 or plaintext fallback
  if (/^[a-f0-9]{64}$/i.test(stored)) {
    const sha = crypto.createHash('sha256').update(password).digest('hex');
    return safeEqualHex(sha.toLowerCase(), stored.toLowerCase());
  }

  return password === stored;
}
