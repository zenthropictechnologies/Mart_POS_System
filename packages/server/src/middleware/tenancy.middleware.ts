import type { Request, Response, NextFunction } from 'express';
import { verifySessionToken } from '../lib/sessionToken.js';

// Extend Express Request to include tenant and user metadata
declare global {
  namespace Express {
    interface Request {
      orgId?: string;
      counterId?: string;
      userId?: string;
      userRole?: string;
    }
  }
}

/**
 * Tenancy & Auth Middleware
 * Enforces signed Bearer session verification and strict multi-tenant org isolation.
 */
export function tenancyMiddleware(req: Request, res: Response, next: NextFunction): void {
  const headerOrgId = (req.headers['x-org-id'] as string) || (req.headers['x-tenant-id'] as string);
  const counterId = (req.headers['x-counter-id'] as string) || 'counter-1';
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const claims = bearerToken ? verifySessionToken(bearerToken) : null;

  if (claims) {
    req.userId = claims.userId;
    req.orgId = claims.orgId;
    req.userRole = claims.role;
    req.counterId = claims.counterId || counterId;
  }

  // Public routes (health check, root, auth login/register/otp)
  if (
    req.path.startsWith('/api/v1/auth') ||
    req.path === '/health' ||
    req.path === '/'
  ) {
    if (!req.orgId && headerOrgId) req.orgId = headerOrgId;
    if (!req.counterId) req.counterId = counterId;
    next();
    return;
  }

  // Master Admin routes require master_admin role or valid MASTER_ADMIN_PASSWORD header
  if (req.path.startsWith('/api/v1/master-admin')) {
    const masterSecret = process.env.MASTER_ADMIN_PASSWORD;
    const headerSecret = String(req.headers['x-master-secret'] || '');
    const isMasterAuthed =
      claims?.role === 'master_admin' ||
      Boolean(masterSecret && headerSecret && headerSecret === masterSecret);
    if (!isMasterAuthed) {
      res.status(401).json({
        success: false,
        error: 'Unauthorized: Master Admin authentication required.',
        code: 'MASTER_AUTH_REQUIRED',
      });
      return;
    }
    next();
    return;
  }

  // All business endpoints require a valid signed session token
  if (!claims) {
    res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in to obtain a valid session token.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  // Prevent cross-tenant header spoofing
  if (headerOrgId && headerOrgId !== claims.orgId) {
    res.status(403).json({
      success: false,
      error: 'Forbidden: x-org-id header does not match authenticated organization.',
      code: 'TENANT_MISMATCH',
    });
    return;
  }

  next();
}
