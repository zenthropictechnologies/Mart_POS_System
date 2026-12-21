import type { Request, Response, NextFunction, RequestHandler } from 'express';

/**
 * Wraps Express 4 async route handlers so thrown errors (including ZodError)
 * are always forwarded to the global errorHandler instead of causing unhandled rejections.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void> | void,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

const orgMutexQueues = new Map<string, Promise<unknown>>();

/**
 * Per-organization async mutex to serialize read-modify-write stock/balance mutations
 * and prevent lost-update race conditions under concurrent multi-counter traffic.
 */
export async function withOrgLock<T>(orgId: string, task: () => Promise<T>): Promise<T> {
  const previous = orgMutexQueues.get(orgId) ?? Promise.resolve();
  const next = previous.then(task, task);
  orgMutexQueues.set(orgId, next);
  try {
    return await next;
  } finally {
    if (orgMutexQueues.get(orgId) === next) {
      orgMutexQueues.delete(orgId);
    }
  }
}
