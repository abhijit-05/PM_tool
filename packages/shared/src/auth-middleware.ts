/**
 * Auth middleware for downstream services.
 * Extracts and validates JWT from Authorization header.
 * Attaches decoded user to request context.
 * Uses jose (ESM-only) via dynamic import.
 */

import type { Request, Response, NextFunction } from 'express';
import type { AccessTokenPayload } from './jwt.js';

export interface AuthenticatedRequest extends Request {
  user?: AccessTokenPayload;
}

/**
 * Create an auth middleware that validates JWT access tokens.
 * @param publicKeyPem - The PEM-encoded public key for JWT validation
 */
export function createAuthMiddleware(publicKeyPem: string) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authorization header required' });
      return;
    }

    const token = authHeader.slice(7);
    if (!token) {
      res.status(401).json({ error: 'Token required' });
      return;
    }

    try {
      const jose = await import('jose');
      const key = await jose.importSPKI(publicKeyPem, 'RS256');
      const { payload } = await jose.jwtVerify(token, key);
      req.user = payload as unknown as AccessTokenPayload;
      next();
    } catch (error) {
      res.status(401).json({ error: 'Invalid or expired token' });
    }
  };
}
