/**
 * GET /.well-known/jwks.json - JWKS endpoint for JWT validation.
 */

import { Router, type Request, type Response } from 'express';

const router = Router();

// Cache the JWKS response
let jwksCache: { keys: object[] } | null = null;

router.get('/.well-known/jwks.json', async (_req: Request, res: Response) => {
  try {
    if (jwksCache) {
      res.json(jwksCache);
      return;
    }

    const publicKey = process.env.JWT_PUBLIC_KEY;
    const kid = process.env.JWT_KID || 'taskflow-key-1';

    if (!publicKey) {
      res.status(500).json({ error: 'JWKS not configured' });
      return;
    }

    // Import the public key and export as JWK
    const { importSPKI, exportJWK } = await import('jose');
    const key = await importSPKI(publicKey, 'RS256');
    const jwk = await exportJWK(key);

    jwksCache = {
      keys: [
        {
          ...jwk,
          kid,
          alg: 'RS256',
          use: 'sig',
        },
      ],
    };

    res.json(jwksCache);
  } catch (error) {
    console.error('JWKS error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
