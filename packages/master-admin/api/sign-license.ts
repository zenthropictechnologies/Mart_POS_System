import type { IncomingMessage, ServerResponse } from 'http';
import { createHmac, timingSafeEqual } from 'node:crypto';

interface SignBody {
  payload?: Record<string, unknown>;
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function getSessionSecret(): string {
  return (
    process.env.MASTER_SESSION_SECRET ||
    process.env.MASTER_ADMIN_PASSWORD ||
    'zent_master_ephemeral_fallback_2026_rotate_in_vercel'
  );
}

function verifyMasterToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const expectedSig = createHmac('sha256', getSessionSecret()).update(payload).digest('hex');
  if (!safeEqualHex(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    return Boolean(parsed.sub && parsed.exp && parsed.exp >= Date.now());
  } catch {
    return false;
  }
}

function getLicenseSecret(): string {
  return process.env.LICENSE_SIGNING_SECRET || 'ZENTHROPIC_MARTPOS_HMAC_2026_HYD_PK_V3';
}

export default async function handler(
  req: IncomingMessage & { body?: SignBody },
  res: ServerResponse,
): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!verifyMasterToken(token)) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: 'Unauthorized: valid Master Console session token required.' }));
    return;
  }

  let body: SignBody = req.body || {};
  if (!req.body) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as SignBody;
    } catch {
      body = {};
    }
  }

  if (!body.payload || typeof body.payload !== 'object') {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Missing license payload.' }));
    return;
  }

  const payloadB64 = Buffer.from(JSON.stringify(body.payload), 'utf8').toString('base64');
  const sig = createHmac('sha256', getLicenseSecret()).update(payloadB64).digest('hex');
  res.statusCode = 200;
  res.end(JSON.stringify({ licenseKey: `ZENT.${payloadB64}.${sig}` }));
}
