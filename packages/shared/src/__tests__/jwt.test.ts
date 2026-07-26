import { describe, it, expect } from 'vitest';
import {
  generateKeyPair,
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashToken,
} from '../jwt.js';

describe('jwt', () => {
  let keyPair: { privateKey: string; publicKey: string };

  it('should generate RSA key pair', async () => {
    keyPair = await generateKeyPair();
    expect(keyPair.privateKey).toContain('BEGIN PRIVATE KEY');
    expect(keyPair.publicKey).toContain('BEGIN PUBLIC KEY');
  });

  describe('signAccessToken', () => {
    it('should sign a JWT with RS256', async () => {
      const token = await signAccessToken(
        { sub: 'user-123', email: 'test@example.com' },
        keyPair.privateKey
      );
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3); // JWT has 3 parts
    });
  });

  describe('verifyAccessToken', () => {
    it('should verify a valid token', async () => {
      const token = await signAccessToken(
        { sub: 'user-123', email: 'test@example.com' },
        keyPair.privateKey
      );
      const payload = await verifyAccessToken(token, keyPair.publicKey);
      expect(payload.sub).toBe('user-123');
      expect(payload.email).toBe('test@example.com');
    });

    it('should reject token signed with wrong key', async () => {
      const otherKeyPair = await generateKeyPair();
      const token = await signAccessToken(
        { sub: 'user-123', email: 'test@example.com' },
        keyPair.privateKey
      );
      await expect(
        verifyAccessToken(token, otherKeyPair.publicKey)
      ).rejects.toThrow();
    });
  });

  describe('generateRefreshToken', () => {
    it('should generate a random hex string', () => {
      const token = generateRefreshToken();
      expect(token).toMatch(/^[0-9a-f]{80}$/); // 40 bytes = 80 hex chars
    });

    it('should generate unique tokens', () => {
      const token1 = generateRefreshToken();
      const token2 = generateRefreshToken();
      expect(token1).not.toBe(token2);
    });
  });

  describe('hashToken', () => {
    it('should hash a token with SHA-256', () => {
      const hash = hashToken('test-token');
      expect(hash).toMatch(/^[0-9a-f]{64}$/); // SHA-256 = 32 bytes = 64 hex chars
    });

    it('should produce consistent hashes', () => {
      const hash1 = hashToken('test-token');
      const hash2 = hashToken('test-token');
      expect(hash1).toBe(hash2);
    });
  });
});
