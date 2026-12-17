import type { IncomingMessage, ServerResponse } from 'http';

interface CreateSessionBody {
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

export default async function handler(req: IncomingMessage & { body?: CreateSessionBody }, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed' }));
    return;
  }

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    res.statusCode = 503;
    res.end(
      JSON.stringify({
        configured: false,
        error:
          'Real card payments require STRIPE_SECRET_KEY in Vercel Environment Variables. No payment was charged and OTP was not sent.',
      }),
    );
    return;
  }

  const body = req.body || {};
  const amountPaisa = Math.max(100, Math.round(Number(body.amountPkr || 0) * 100));
  const origin = (body.origin || 'https://zenthropic-martpos-web.vercel.app').replace(/\/$/, '');
  const planName = body.planName || 'MartPOS Subscription';
  const cycle = body.billingCycle === 'yearly' ? 'year' : 'month';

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
        Authorization: `Bearer ${secretKey}`,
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
    res.end(JSON.stringify({ sessionId: data.id, url: data.url }));
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Stripe gateway error.' }));
  }
}
