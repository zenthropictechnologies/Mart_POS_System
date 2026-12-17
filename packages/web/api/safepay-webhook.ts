import type { IncomingMessage, ServerResponse } from 'http';
import { createHmac, timingSafeEqual } from 'node:crypto';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end('Method not allowed');
    return;
  }

  const webhookSecret = process.env.SAFEPAY_WEBHOOK_SECRET || process.env.SAFEPAY_SECRET_KEY;
  if (!webhookSecret) {
    res.statusCode = 503;
    res.end('Webhook secret not configured');
    return;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const rawBody = Buffer.concat(chunks);
  const sigHeader = String(req.headers['x-sfpy-signature'] || '');
  const tsHeader = String(req.headers['x-sfpy-timestamp'] || '');

  if (!sigHeader || !tsHeader) {
    res.statusCode = 400;
    res.end('Missing Safepay signature headers');
    return;
  }

  const payloadToSign = Buffer.concat([Buffer.from(`${tsHeader}.`, 'utf8'), rawBody]);
  const computedHex = createHmac('sha256', webhookSecret).update(payloadToSign).digest('hex');
  const expectedHeader = `sha256=${computedHex}`;

  const bufA = Buffer.from(sigHeader);
  const bufB = Buffer.from(expectedHeader);
  if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
    res.statusCode = 401;
    res.end('Invalid Safepay webhook signature');
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ received: true }));
}
