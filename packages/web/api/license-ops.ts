import type { IncomingMessage, ServerResponse } from 'http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { applyVercelRateLimit, readJsonBody } from './_rateLimit';

interface LicenseOpsBody {
  action?: 'sign' | 'verify';
  payload?: Record<string, unknown>;
  paymentRef?: string;
  gateway?: 'safepay' | 'stripe';
  licenseKey?: string;
}

function getLicenseSecret(): string {
  return process.env.LICENSE_SIGNING_SECRET || 'ZENTHROPIC_MARTPOS_HMAC_2026_HYD_PK_V3';
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a.toLowerCase());
  const bb = Buffer.from(b.toLowerCase());
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

async function verifyPaymentProof(gateway: string | undefined, paymentRef: string | undefined): Promise<boolean> {
  const ref = String(paymentRef || '').trim();
  if (!ref) return false;

  if (gateway === 'safepay' || /^track_[A-Za-z0-9-]+$/.test(ref)) {
    const safepaySecret = process.env.SAFEPAY_SECRET_KEY;
    if (!safepaySecret) return false;
    const sfEnv = process.env.SAFEPAY_ENV === 'production' ? 'production' : 'sandbox';
    const apiBase =
      sfEnv === 'production' ? 'https://api.getsafepay.com' : 'https://sandbox.api.getsafepay.com';
    try {
      const r = await fetch(`${apiBase}/order/v1/${encodeURIComponent(ref)}`, {
        headers: { 'Content-Type': 'application/json', 'X-SFPY-MERCHANT-SECRET': safepaySecret },
      });
      if (!r.ok) return false;
      const json = (await r.json()) as { data?: { state?: string } };
      const state = String(json.data?.state || '').toUpperCase();
      return state === 'TRACKER_ENDED' || state === 'PAID' || state === 'COMPLETED' || state === 'SETTLED';
    } catch {
      return false;
    }
  }

  if (gateway === 'stripe' || /^cs_[A-Za-z0-9_]+$/.test(ref) || /^pi_[A-Za-z0-9_]+$/.test(ref)) {
    const stripeKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeKey) return false;
    try {
      const url = ref.startsWith('cs_')
        ? `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(ref)}`
        : `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(ref)}`;
      const r = await fetch(url, { headers: { Authorization: `Bearer ${stripeKey}` } });
      if (!r.ok) return false;
      const json = (await r.json()) as { payment_status?: string; status?: string };
      return json.payment_status === 'paid' || json.status === 'succeeded';
    } catch {
      return false;
    }
  }

  return false;
}

export default async function handler(
  req: IncomingMessage & { body?: LicenseOpsBody },
  res: ServerResponse,
): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  if (!applyVercelRateLimit(req, res, { keyPrefix: 'license_ops', maxRequests: 20, windowMs: 60_000 })) {
    return;
  }

  const body = await readJsonBody<LicenseOpsBody>(req);

  if (body.action === 'sign') {
    if (!body.payload || typeof body.payload !== 'object') {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Missing license payload.' }));
      return;
    }

    const proofOk = await verifyPaymentProof(body.gateway, body.paymentRef);
    if (!proofOk) {
      res.statusCode = 401;
      res.end(
        JSON.stringify({
          error: 'Verified Safepay/Stripe payment proof is required to mint a license key.',
          code: 'PAYMENT_PROOF_REQUIRED',
        }),
      );
      return;
    }

    const payloadB64 = Buffer.from(JSON.stringify(body.payload), 'utf8').toString('base64');
    const sig = createHmac('sha256', getLicenseSecret()).update(payloadB64).digest('hex');
    res.statusCode = 200;
    res.end(JSON.stringify({ licenseKey: `ZENT.${payloadB64}.${sig}` }));
    return;
  }

  if (body.action === 'verify') {
    const raw = String(body.licenseKey || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 3 || parts[0] !== 'ZENT') {
      res.statusCode = 200;
      res.end(JSON.stringify({ valid: false, error: 'Invalid license key format.' }));
      return;
    }
    const payloadB64 = parts[1] || '';
    const sig = parts[2] || '';
    if (!/^[a-f0-9]{64}$/i.test(sig)) {
      res.statusCode = 200;
      res.end(JSON.stringify({ valid: false, error: 'Invalid signature format.' }));
      return;
    }
    const expected = createHmac('sha256', getLicenseSecret()).update(payloadB64).digest('hex');
    const valid = safeEqualHex(expected, sig);
    let decoded: Record<string, unknown> | undefined;
    if (valid) {
      try {
        decoded = JSON.parse(Buffer.from(payloadB64, 'base64').toString('utf8')) as Record<string, unknown>;
      } catch {
        res.statusCode = 200;
        res.end(JSON.stringify({ valid: false, error: 'Corrupted license payload.' }));
        return;
      }
    }
    res.statusCode = 200;
    res.end(JSON.stringify({ valid, payload: decoded }));
    return;
  }

  res.statusCode = 400;
  res.end(JSON.stringify({ error: 'Invalid action. Expected sign or verify.' }));
}
