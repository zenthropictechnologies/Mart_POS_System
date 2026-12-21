import type { IncomingMessage, ServerResponse } from 'http';

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

function pruneExpired(now: number): void {
  if (buckets.size < 500) return;
  for (const [k, b] of buckets.entries()) {
    if (b.resetAt <= now) {
      buckets.delete(k);
    }
  }
}

export function applyVercelRateLimit(
  req: IncomingMessage,
  res: ServerResponse,
  opts: { keyPrefix: string; maxRequests: number; windowMs: number },
): boolean {
  const now = Date.now();
  pruneExpired(now);

  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim();
  const ip = forwarded || req.socket.remoteAddress || 'unknown';
  const key = `${opts.keyPrefix}:${ip}`;

  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 1, resetAt: now + opts.windowMs };
    buckets.set(key, bucket);
  } else {
    bucket.count += 1;
  }

  res.setHeader('X-RateLimit-Limit', String(opts.maxRequests));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, opts.maxRequests - bucket.count)));

  if (bucket.count > opts.maxRequests) {
    res.statusCode = 429;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: 'Too many requests. Please wait a moment and try again.',
        code: 'RATE_LIMIT_EXCEEDED',
      }),
    );
    return false;
  }

  return true;
}

export async function readJsonBody<T extends Record<string, unknown>>(
  req: IncomingMessage & { body?: T },
): Promise<T> {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return {} as T;
  }
}
