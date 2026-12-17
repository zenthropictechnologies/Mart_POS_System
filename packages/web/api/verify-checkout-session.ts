import type { IncomingMessage, ServerResponse } from 'http';

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json');
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    res.statusCode = 503;
    res.end(JSON.stringify({ paid: false, error: 'STRIPE_SECRET_KEY is not configured.' }));
    return;
  }

  const urlObj = new URL(req.url || '/', 'http://localhost');
  const sessionId = urlObj.searchParams.get('session_id')?.trim();
  if (!sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    res.statusCode = 400;
    res.end(JSON.stringify({ paid: false, error: 'Invalid Stripe session_id.' }));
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
      customer_email?: string;
      error?: { message?: string };
    };
    if (!stripeRes.ok) {
      res.statusCode = 400;
      res.end(JSON.stringify({ paid: false, error: session.error?.message || 'Could not verify Stripe session.' }));
      return;
    }

    const isPaid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        paid: isPaid,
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
