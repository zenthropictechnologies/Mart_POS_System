import type { IncomingMessage, ServerResponse } from 'http';
import { resolveOfficialPlanPrice, sanitizeCheckoutOrigin } from './_pricing';
import { applyVercelRateLimit, readJsonBody } from './_rateLimit';

interface CreateSessionBody extends Record<string, unknown> {
  planId?: string;
  planName?: string;
  amountPkr?: number;
  billingCycle?: 'monthly' | 'yearly';
  orgName?: string;
  email?: string;
  counters?: number;
  autoRenew?: boolean;
  origin?: string;
}

export default async function handler(
  req: IncomingMessage & { body?: CreateSessionBody },
  res: ServerResponse,
): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  if (!applyVercelRateLimit(req, res, { keyPrefix: 'checkout_create', maxRequests: 15, windowMs: 60_000 })) {
    return;
  }

  const body = await readJsonBody<CreateSessionBody>(req);
  const resolved = resolveOfficialPlanPrice(body.planId, body.billingCycle);
  if (!resolved) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Invalid or non-billable subscription plan selected.' }));
    return;
  }

  // Server-authoritative PKR pricing — never trust client-supplied amountPkr
  const amountPkr = resolved.amountPkr;
  const origin = sanitizeCheckoutOrigin(body.origin);
  const planName = resolved.planName;
  const cycle = resolved.billingCycle === 'yearly' ? 'year' : 'month';

  // 1. Primary: Safepay Pakistan (Direct Meezan Bank Payouts, Cards, Wallets)
  const safepayKey = process.env.SAFEPAY_API_KEY;
  const safepaySecret = process.env.SAFEPAY_SECRET_KEY;
  if (safepayKey && safepaySecret) {
    const sfEnv = process.env.SAFEPAY_ENV === 'production' ? 'production' : 'sandbox';
    const apiBase =
      sfEnv === 'production' ? 'https://api.getsafepay.com' : 'https://sandbox.api.getsafepay.com';
    const checkoutBase =
      sfEnv === 'production' ? 'https://www.getsafepay.com' : 'https://sandbox.api.getsafepay.com';

    try {
      const initRes = await fetch(`${apiBase}/order/v1/init`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-SFPY-MERCHANT-SECRET': safepaySecret,
        },
        body: JSON.stringify({
          client: safepayKey,
          amount: amountPkr,
          currency: 'PKR',
          environment: sfEnv,
        }),
      });
      const initJson = (await initRes.json()) as {
        data?: { token?: string };
        status?: { errors?: string[]; message?: string };
      };
      const tracker = initJson.data?.token;
      if (!initRes.ok || !tracker) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            error:
              initJson.status?.errors?.[0] ||
              initJson.status?.message ||
              'Failed to initialize Safepay checkout tracker.',
          }),
        );
        return;
      }

      const orderId = `MP-${Date.now().toString(36).toUpperCase()}`;
      const redirectUrl = `${origin}/?login=1&safepay_tracker=${encodeURIComponent(
        tracker,
      )}&plan_id=${encodeURIComponent(resolved.planId)}&billing_cycle=${encodeURIComponent(resolved.billingCycle)}`;
      const cancelUrl = `${origin}/?login=1&stripe_cancelled=1`;
      const checkoutUrl = `${checkoutBase}/components?env=${sfEnv}&tracker=${encodeURIComponent(
        tracker,
      )}&beacon=${encodeURIComponent(tracker)}&order_id=${encodeURIComponent(
        orderId,
      )}&source=custom&redirect_url=${encodeURIComponent(redirectUrl)}&cancel_url=${encodeURIComponent(cancelUrl)}`;

      res.statusCode = 200;
      res.end(JSON.stringify({ gateway: 'safepay', sessionId: tracker, url: checkoutUrl }));
      return;
    } catch (err) {
      res.statusCode = 500;
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : 'Safepay gateway error.',
        }),
      );
      return;
    }
  }

  // 2. Secondary: Stripe (for US/UK/UAE merchant accounts)
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (stripeKey) {
    const amountPaisa = amountPkr * 100;
    const params = new URLSearchParams();
    params.set('mode', body.autoRenew ? 'subscription' : 'payment');
    params.set('success_url', `${origin}/?login=1&stripe_session_id={CHECKOUT_SESSION_ID}`);
    params.set('cancel_url', `${origin}/?login=1&stripe_cancelled=1`);
    if (body.email) params.set('customer_email', body.email);
    params.set('payment_method_types[0]', 'card');
    params.set('line_items[0][price_data][currency]', 'pkr');
    params.set('line_items[0][price_data][product_data][name]', `MartPOS — ${planName}`);
    params.set(
      'line_items[0][price_data][product_data][description]',
      `${body.orgName || 'Store'} · ${body.counters || 1} Counter(s)`,
    );
    params.set('line_items[0][price_data][unit_amount]', String(amountPaisa));
    if (body.autoRenew) {
      params.set('line_items[0][price_data][recurring][interval]', cycle);
    }
    params.set('line_items[0][quantity]', '1');
    params.set('metadata[org_name]', body.orgName || '');
    params.set('metadata[plan_id]', body.planId || '');
    params.set('metadata[billing_cycle]', body.billingCycle || 'monthly');

    try {
      const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const data = (await stripeRes.json()) as { id?: string; url?: string; error?: { message?: string } };
      if (!stripeRes.ok || !data.url) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: data.error?.message || 'Failed to create Stripe Checkout session.' }));
        return;
      }
      res.statusCode = 200;
      res.end(JSON.stringify({ gateway: 'stripe', sessionId: data.id, url: data.url }));
      return;
    } catch (err) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Stripe gateway error.' }));
      return;
    }
  }

  res.statusCode = 503;
  res.end(
    JSON.stringify({
      configured: false,
      error:
        'Safepay Pakistan keys (SAFEPAY_API_KEY & SAFEPAY_SECRET_KEY) are not set in Vercel Environment Variables. No payment was charged and OTP was not sent.',
    }),
  );
}
