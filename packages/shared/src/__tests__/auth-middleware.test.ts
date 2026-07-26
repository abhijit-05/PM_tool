import { describe, it, expect, beforeAll } from 'vitest';
import { generateKeyPair, signAccessToken } from '../jwt.js';
import { createAuthMiddleware, type AuthenticatedRequest } from '../auth-middleware.js';
import type { Response, NextFunction } from 'express';

let keyPair: { privateKey: string; publicKey: string };

beforeAll(async () => {
  keyPair = await generateKeyPair();
});

function mockRes(): Response {
  const res = {
    statusCode: 0,
    body: null as any,
    status(code: number) { res.statusCode = code; return res; },
    json(data: any) { res.body = data; return res; },
  } as unknown as Response;
  return res;
}

describe('auth-middleware', () => {
  it('should reject request without Authorization header', async () => {
    const middleware = createAuthMiddleware(keyPair.publicKey);
    const req = { headers: {} } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = { fn: null as any };
    next.fn = () => {};

    await middleware(req, res, next.fn);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe('Authorization header required');
  });

  it('should reject request with empty Bearer token', async () => {
    const middleware = createAuthMiddleware(keyPair.publicKey);
    const req = { headers: { authorization: 'Bearer ' } } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = { fn: null as any };
    next.fn = () => {};

    await middleware(req, res, next.fn);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe('Token required');
  });

  it('should reject invalid token', async () => {
    const middleware = createAuthMiddleware(keyPair.publicKey);
    const req = { headers: { authorization: 'Bearer invalid-token' } } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = { fn: null as any };
    next.fn = () => {};

    await middleware(req, res, next.fn);
    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe('Invalid or expired token');
  });

  it('should reject token signed with wrong key', async () => {
    const otherKeyPair = await generateKeyPair();
    const middleware = createAuthMiddleware(otherKeyPair.publicKey);
    const token = await signAccessToken({ sub: 'user-1', email: 'test@test.com' }, keyPair.privateKey);
    const req = { headers: { authorization: `Bearer ${token}` } } as unknown as AuthenticatedRequest;
    const res = mockRes();
    const next = { fn: null as any };
    next.fn = () => {};

    await middleware(req, res, next.fn);
    expect(res.statusCode).toBe(401);
  });

  it('should accept valid token and call next', async () => {
    const middleware = createAuthMiddleware(keyPair.publicKey);
    const token = await signAccessToken({ sub: 'user-1', email: 'test@test.com' }, keyPair.privateKey);
    const req = { headers: { authorization: `Bearer ${token}` } } as unknown as AuthenticatedRequest;
    const res = mockRes();
    let nextCalled = false;

    await middleware(req, res, () => { nextCalled = true; });
    expect(nextCalled).toBe(true);
    expect(req.user).toBeDefined();
    expect(req.user!.sub).toBe('user-1');
    expect(req.user!.email).toBe('test@test.com');
  });
});
