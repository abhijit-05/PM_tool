/**
 * Auth middleware for Board Service.
 * Wraps shared createAuthMiddleware with lazy initialization.
 */

import { createAuthMiddleware, type AuthenticatedRequest } from '@taskflow/shared';

let authMiddleware: ReturnType<typeof createAuthMiddleware> | null = null;

function getAuthMiddleware() {
  if (!authMiddleware) {
    const publicKey = process.env.JWT_PUBLIC_KEY;
    if (!publicKey) throw new Error('JWT public key not configured');
    authMiddleware = createAuthMiddleware(publicKey);
  }
  return authMiddleware;
}

export function requireAuth(req: any, res: any, next: any) {
  getAuthMiddleware()(req as AuthenticatedRequest, res, next);
}

export { AuthenticatedRequest };
