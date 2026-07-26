/**
 * Unit tests for identity service routes.
 * Uses mocked database pool to test route logic without real DB.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Request, Response } from 'express';

// Mock the database module
const mockQuery = vi.fn();
const mockPool = { query: mockQuery };

vi.mock('../db.js', () => ({
  getPool: () => mockPool,
}));

// We need to import the route after mocking
import registerRouter from '../routes/register.js';
import verifyRouter from '../routes/verify.js';
import loginRouter from '../routes/login.js';
import logoutRouter from '../routes/logout.js';
import passwordResetRouter from '../routes/password-reset.js';

// Helper to extract route handlers from Express Router
function getRouteHandler(router: any, method: string, path: string) {
  const layer = router.stack.find(
    (l: any) => l.route && l.route.path === path && l.route.methods[method]
  );
  return layer ? layer.route.stack[0].handle : null;
}

// Helper to create mock request/response
function mockReqRes(body: any = {}, params: any = {}, query: any = {}) {
  const req = {
    body,
    params,
    query,
    headers: {},
    user: undefined as any,
  } as unknown as Request;

  let statusCode = 200;
  let responseBody: any = null;
  const res = {
    status(code: number) { statusCode = code; return res; },
    json(data: any) { responseBody = data; return res; },
    get statusCode() { return statusCode; },
    get body() { return responseBody; },
  } as unknown as Response & { statusCode: number; body: any };

  return { req, res };
}

describe('register route', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    process.env.NODE_ENV = 'test';
  });

  it('should register a new user successfully', async () => {
    // Mock: no existing user
    mockQuery.mockResolvedValueOnce({ rows: [] });
    // Mock: insert user
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'user-1', email: 'test@example.com', display_name: 'Test', email_verified: false, created_at: new Date() }],
    });
    // Mock: insert verification token
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const handler = getRouteHandler(registerRouter, 'post', '/register');
    const { req, res } = mockReqRes({ email: 'test@example.com', password: 'TestPass123', displayName: 'Test' });

    await handler(req, res, () => {});

    expect(res.statusCode).toBe(201);
    expect(res.body.message).toContain('Registration successful');
    expect(res.body.userId).toBeDefined();
    expect(mockQuery).toHaveBeenCalledTimes(3);
  });

  it('should reject duplicate email without revealing existence', async () => {
    // Mock: existing user found
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'existing-user' }] });

    const handler = getRouteHandler(registerRouter, 'post', '/register');
    const { req, res } = mockReqRes({ email: 'existing@example.com', password: 'TestPass123' });

    await handler(req, res, () => {});

    expect(res.statusCode).toBe(201); // Same as success to prevent enumeration
    expect(res.body.message).toContain('Registration successful');
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it('should reject missing email', async () => {
    const handler = getRouteHandler(registerRouter, 'post', '/register');
    const { req, res } = mockReqRes({ password: 'TestPass123' });

    await handler(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('required');
  });

  it('should reject weak password', async () => {
    const handler = getRouteHandler(registerRouter, 'post', '/register');
    const { req, res } = mockReqRes({ email: 'test@example.com', password: 'weak' });

    await handler(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('at least 8 characters');
  });
});

describe('verify route', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    process.env.NODE_ENV = 'test';
  });

  it('should verify email with valid token', async () => {
    // Mock: find token
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'token-1', user_id: 'user-1', expires_at: new Date(Date.now() + 3600000), used_at: null }],
    });
    // Mock: BEGIN
    mockQuery.mockResolvedValueOnce({ rows: [] });
    // Mock: update user
    mockQuery.mockResolvedValueOnce({ rows: [] });
    // Mock: update token
    mockQuery.mockResolvedValueOnce({ rows: [] });
    // Mock: COMMIT
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const handler = getRouteHandler(verifyRouter, 'post', '/verify');
    const { req, res } = mockReqRes({ token: 'valid-token' });

    await handler(req, res, () => {});

    expect(res.body.message).toContain('verified');
  });

  it('should reject already-used token', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'token-1', user_id: 'user-1', expires_at: new Date(Date.now() + 3600000), used_at: new Date() }],
    });

    const handler = getRouteHandler(verifyRouter, 'post', '/verify');
    const { req, res } = mockReqRes({ token: 'used-token' });

    await handler(req, res, () => {});

    expect(res.body.error).toContain('already been used');
  });

  it('should reject expired token', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'token-1', user_id: 'user-1', expires_at: new Date(Date.now() - 1000), used_at: null }],
    });

    const handler = getRouteHandler(verifyRouter, 'post', '/verify');
    const { req, res } = mockReqRes({ token: 'expired-token' });

    await handler(req, res, () => {});

    expect(res.body.error).toContain('expired');
  });

  it('should reject invalid token', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const handler = getRouteHandler(verifyRouter, 'post', '/verify');
    const { req, res } = mockReqRes({ token: 'invalid-token' });

    await handler(req, res, () => {});

    expect(res.body.error).toContain('Invalid');
  });
});

describe('login route', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    process.env.JWT_PRIVATE_KEY = 'test-private-key';
  });

  it('should reject invalid credentials', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // No user found

    const handler = getRouteHandler(loginRouter, 'post', '/login');
    const { req, res } = mockReqRes({ email: 'nonexistent@example.com', password: 'TestPass123' });

    await handler(req, res, () => {});

    expect(res.statusCode).toBe(401);
    expect(res.body.error).toBe('Invalid email or password');
  });

  it('should reject missing credentials', async () => {
    const handler = getRouteHandler(loginRouter, 'post', '/login');
    const { req, res } = mockReqRes({});

    await handler(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('required');
  });
});

describe('logout route', () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it('should revoke refresh token', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'token-1' }] }); // Token found and revoked

    const handler = getRouteHandler(logoutRouter, 'post', '/logout');
    const { req, res } = mockReqRes({ refreshToken: 'some-token' });

    await handler(req, res, () => {});

    expect(res.body.message).toContain('Logged out');
  });

  it('should succeed even for already revoked token', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // Token not found or already revoked

    const handler = getRouteHandler(logoutRouter, 'post', '/logout');
    const { req, res } = mockReqRes({ refreshToken: 'revoked-token' });

    await handler(req, res, () => {});

    expect(res.body.message).toContain('Logged out');
  });
});

describe('password-reset route', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    process.env.NODE_ENV = 'test';
  });

  it('should always return uniform response for request', async () => {
    // Mock: user not found
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const handler = getRouteHandler(passwordResetRouter, 'post', '/request');
    const { req, res } = mockReqRes({ email: 'nonexistent@example.com' });

    await handler(req, res, () => {});

    expect(res.body.message).toContain('If an account');
  });

  it('should create reset token for existing user', async () => {
    // Mock: user found
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'user-1' }] });
    // Mock: insert token
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const handler = getRouteHandler(passwordResetRouter, 'post', '/request');
    const { req, res } = mockReqRes({ email: 'test@example.com' });

    await handler(req, res, () => {});

    expect(res.body.message).toContain('If an account');
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });
});
