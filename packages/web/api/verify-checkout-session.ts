import type { IncomingMessage, ServerResponse } from 'http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { resolveOfficialPlanPrice } from './_pricing';
import { applyVercelRateLimit } from './_rateLimit';

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  if (!applyVercelRateLimit(req, res, { keyPrefix: 'checkout_verify', maxRequests: 20, windowMs: 60_000 })) {
    return;
  }
  const urlObj = new URL(req.url || '/', 'http://localhost');
  const queryPlanId = urlObj.searchParams.get('plan_id')?.trim();
  const queryBillingCycle = urlObj.searchParams.get('billing_cycle')?.trim();

  // 1. Safepay Pakistan Tracker Verification
  const tracker = urlObj.searchParams.get('tracker')?.trim();
  const sig = urlObj.searchParams.get('sig')?.trim();
  if (tracker) {
    const safepaySecret = process.env.SAFEPAY_SECRET_KEY;
    if (!safepaySecret) {
      res.statusCode = 503;
      res.end(JSON.stringify({ paid: false, error: 'SAFEPAY_SECRET_KEY is not configured.' }));
      return;
    }
    if (!/^track_[A-Za-z0-9-]+$/.test(tracker)) {
      res.statusCode = 400;
      res.end(JSON.stringify({ paid: false, error: 'Invalid Safepay tracker token.' }));
      return;
    }

    // Verify HMAC-SHA256 signature if Safepay appended `sig` on redirect
    if (sig) {
      const expectedSig = createHmac('sha256', safepaySecret).update(tracker).digest('hex');
      if (!constantTimeMatch(sig.toLowerCase(), expectedSig.toLowerCase())) {
        res.statusCode = 400;
        res.end(JSON.stringify({ paid: false, error: 'Safepay signature mismatch. Payment not verified.' }));
        return;
      }
    }

    const sfEnv = process.env.SAFEPAY_ENV === 'production' ? 'production' : 'sandbox';
    const apiBase =
      sfEnv === 'production' ? 'https://api.getsafepay.com' : 'https://sandbox.api.getsafepay.com';

    try {
      const statusRes = await fetch(`${apiBase}/order/v1/${encodeURIComponent(tracker)}`, {
        headers: {
          'Content-Type': 'application/json',
          'X-SFPY-MERCHANT-SECRET': safepaySecret,
        },
      });
      const json = (await statusRes.json()) as {
        data?: { state?: string; amount?: number; currency?: string; token?: string };
        status?: { message?: string; errors?: string[] };
      };
      const state = String(json.data?.state || '').toUpperCase();
      const isPaid =
        state === 'TRACKER_ENDED' ||
        state === 'PAID' ||
        state === 'COMPLETED' ||
        state === 'SETTLED';

      if (!statusRes.ok || !isPaid) {
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            paid: false,
            paymentStatus: state || 'UNPAID',
            error: 'Safepay payment is not completed yet. OTP will not be sent.',
          }),
        );
        return;
      }

      const paidAmount = Number(json.data?.amount || 0);
      const paidCurrency = String(json.data?.currency || 'PKR').toUpperCase();
      const expectedPlan = resolveOfficialPlanPrice(queryPlanId, queryBillingCycle);
      if (paidCurrency !== 'PKR' || (expectedPlan && paidAmount < expectedPlan.amountPkr)) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            paid: false,
            paymentStatus: 'AMOUNT_MISMATCH',
            error: `Paid amount (${paidCurrency} ${paidAmount}) does not match selected plan requirement.`,
          }),
        );
        return;
      }

      res.statusCode = 200;
      res.end(
        JSON.stringify({
          paid: true,
          gateway: 'safepay',
          paymentStatus: state || 'PAID',
          paymentRef: tracker,
          amountTotal: paidAmount,
          currency: paidCurrency,
        }),
      );
      return;
    } catch (err) {
      res.statusCode = 500;
      res.end(JSON.stringify({ paid: false, error: err instanceof Error ? err.message : 'Safepay verification failed.' }));
      return;
    }
  }

  // 2. Stripe Checkout Session Verification
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    res.statusCode = 503;
    res.end(JSON.stringify({ paid: false, error: 'Payment gateway secret key is not configured.' }));
    return;
  }

  const sessionId = urlObj.searchParams.get('session_id')?.trim();
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    res.statusCode = 400;
    res.end(JSON.stringify({ paid: false, error: 'Invalid checkout session_id.' }));
    return;
  }

  try {
    const stripeRes = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const session = (await stripeRes.json()) as {
      id?: string;
      payment_status?: string;
      payment_intent?: string;
      subscription?: string;
      amount_total?: number;
      currency?: string;
      metadata?: { plan_id?: string; billing_cycle?: string };
      error?: { message?: string };
    };
    if (!stripeRes.ok) {
      res.statusCode = 400;
      res.end(JSON.stringify({ paid: false, error: session.error?.message || 'Could not verify Stripe session.' }));
      return;
    }

    const isPaid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
    const expectedPlan = resolveOfficialPlanPrice(
      session.metadata?.plan_id || queryPlanId,
      session.metadata?.billing_cycle || queryBillingCycle,
    );
    const paidPaisa = Number(session.amount_total || 0);
    const paidCurrency = String(session.currency || '').toLowerCase();

    if (isPaid && expectedPlan && (paidCurrency !== 'pkr' || paidPaisa < expectedPlan.amountPkr * 100)) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          paid: false,
          paymentStatus: 'AMOUNT_MISMATCH',
          error: 'Paid Stripe amount does not match the selected subscription plan price.',
        }),
      );
      return;
    }
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        paid: isPaid,
        gateway: 'stripe',
        paymentStatus: session.payment_status,
        paymentRef: session.payment_intent || session.subscription || session.id,
        amountTotal: session.amount_total,
        currency: session.currency,
      }),
    );
  } catch (err) {
    res.statusCode = 500;
    res.end(JSON.stringify({ paid: false, error: err instanceof Error ? err.message : 'Verification failed.' }));
  }
}
