/**
 * JWT and token utilities.
 * Uses jose (ESM-only) via dynamic import for RS256 signing/verification.
 * Uses Node.js crypto for opaque refresh token generation and hashing.
 */

import crypto from 'node:crypto';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

/**
 * Generate an RSA key pair for JWT signing.
 * Returns the private key (PEM) and public key (PEM).
 */
export async function generateKeyPair(): Promise<{ privateKey: string; publicKey: string }> {
  return new Promise((resolve, reject) => {
    crypto.generateKeyPair(
      'rsa',
      {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      },
      (err, publicKey, privateKey) => {
        if (err) reject(err);
        else resolve({ privateKey, publicKey });
      }
    );
  });
}

/**
 * Sign an access token using RS256.
 */
export async function signAccessToken(
  payload: { sub: string; email: string },
  privateKey: string,
  expiresIn: number = 900 // 15 minutes
): Promise<string> {
  const jose = await import('jose');
  const key = await jose.importPKCS8(privateKey, 'RS256');
  return new jose.SignJWT({ sub: payload.sub, email: payload.email })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(key);
}

/**
 * Verify an access token using the public key.
 */
export async function verifyAccessToken(
  token: string,
  publicKey: string
): Promise<AccessTokenPayload> {
  const jose = await import('jose');
  const key = await jose.importSPKI(publicKey, 'RS256');
  const { payload } = await jose.jwtVerify(token, key);
  return payload as unknown as AccessTokenPayload;
}

/**
 * Generate an opaque refresh token (random hex string).
 */
export function generateRefreshToken(): string {
  return crypto.randomBytes(40).toString('hex');
}

/**
 * Hash a token using SHA-256 for secure storage.
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Export a public key in JWKS format.
 */
export async function exportJWK(publicKey: string, kid: string): Promise<object> {
  const jose = await import('jose');
  const key = await jose.importSPKI(publicKey, 'RS256');
  const jwk = await jose.exportJWK(key);
  return {
    ...jwk,
    kid,
    alg: 'RS256',
    use: 'sig',
  };
}
