import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

// Mock the database module
const mockQuery = vi.fn();
const mockPool = { query: mockQuery };

vi.mock('../db.js', () => ({
  getPool: () => mockPool,
}));

// Mock auth middleware
vi.mock('@taskflow/shared', async () => {
  const actual = await vi.importActual('@taskflow/shared');
  return {
    ...actual,
    createAuthMiddleware: () => async (req: any, _res: any, next: any) => {
      req.user = { sub: 'test-user-id', email: 'test@example.com' };
      next();
    },
    // Mock token generation and hashing for predictable test results
    generateRefreshToken: () => 'mock-refresh-token-abc123',
    hashToken: (token: string) => `hashed-${token}`,
    appendToOutbox: vi.fn().mockResolvedValue(undefined),
  };
});

process.env.JWT_PUBLIC_KEY = 'test-public-key';
process.env.JWT_PRIVATE_KEY = 'test-private-key';

import invitationsRouter from '../routes/invitations.js';

// Mutable response state
let lastStatusCode: number;
let lastBody: any;

function createMockRes() {
  lastStatusCode = 200;
  lastBody = null;

  return {
    status(code: number) {
      lastStatusCode = code;
      return this;
    },
    json(data: any) {
      lastBody = data;
      return this;
    },
    sendStatus(code: number) {
      lastStatusCode = code;
      return this;
    },
  } as unknown as Response;
}

async function callRoute(
  router: any,
  method: string,
  path: string,
  body?: any,
  params?: any,
) {
  const layer = router.stack.find(
    (l: any) => l.route && l.route.path === path && l.route.methods[method],
  );
  if (!layer) throw new Error(`Route ${method.toUpperCase()} ${path} not found`);

  const req = {
    body: body ?? {},
    params: params ?? {},
    headers: {},
    user: { sub: 'test-user-id', email: 'test@example.com' },
  } as unknown as Request;

  const res = createMockRes();
  const handlers = layer.route.stack.map((s: any) => s.handle);

  async function runChain(i: number): Promise<void> {
    if (i >= handlers.length) return;
    await new Promise<void>((resolve, reject) => {
      let nextCalled = false;
      const next = (err?: any) => {
        if (nextCalled) return;
        nextCalled = true;
        if (err) reject(err);
        else runChain(i + 1).then(resolve, reject);
      };
      try {
        const result = handlers[i](req, res, next);
        if (result && typeof (result as any).then === 'function') {
          (result as Promise<void>).then(
            () => { if (!nextCalled) resolve(); },
            reject,
          );
        } else {
          if (!nextCalled) resolve();
        }
      } catch (e) {
        reject(e);
      }
    });
  }

  await runChain(0);
  return { statusCode: lastStatusCode, body: lastBody };
}

describe('invitation routes', () => {
  beforeEach(() => { mockQuery.mockReset(); });

  describe('POST /:wsId/invitations - invite member', () => {
    it('should reject missing email', async () => {
      const res = await callRoute(
        invitationsRouter, 'post', '/:wsId/invitations',
        {}, { wsId: 'ws-1' },
      );
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toContain('Email');
    });

    it('should reject invite by non-Owner/non-Admin', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ role: 'member' }] }); // checkMembership

      const res = await callRoute(
        invitationsRouter, 'post', '/:wsId/invitations',
        { email: 'new@example.com' }, { wsId: 'ws-1' },
      );
      expect(res.statusCode).toBe(403);
    });

    it('should reject duplicate member invite', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ role: 'owner' }] }); // checkMembership
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 'existing-member' }] }); // already a member

      const res = await callRoute(
        invitationsRouter, 'post', '/:wsId/invitations',
        { email: 'existing@example.com' }, { wsId: 'ws-1' },
      );
      expect(res.statusCode).toBe(409);
      expect(res.body.error).toContain('already a member');
    });

    it('should create invitation successfully', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ role: 'owner' }] }); // checkMembership
      mockQuery.mockResolvedValueOnce({ rows: [] }); // not already a member
      mockQuery.mockResolvedValueOnce({ rows: [] }); // no pending invite
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'inv-1', email: 'new@example.com', role: 'member', expires_at: new Date() }],
      }); // INSERT invitation

      const res = await callRoute(
        invitationsRouter, 'post', '/:wsId/invitations',
        { email: 'new@example.com', role: 'member' }, { wsId: 'ws-1' },
      );
      expect(res.statusCode).toBe(201);
      expect(res.body.id).toBe('inv-1');
      expect(res.body.email).toBe('new@example.com');
    });
  });

  describe('POST /invitations/:token/accept - accept invitation', () => {
    it('should reject invalid token', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] }); // no invitation found

      const res = await callRoute(
        invitationsRouter, 'post', '/invitations/:token/accept',
        {}, { token: 'bad-token' },
      );
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toContain('Invalid');
    });

    it('should reject already accepted invitation', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'inv-1', workspace_id: 'ws-1', email: 'user@example.com', role: 'member', expires_at: new Date(Date.now() + 86400000), status: 'accepted' }],
      }); // invitation found but already accepted

      const res = await callRoute(
        invitationsRouter, 'post', '/invitations/:token/accept',
        {}, { token: 'valid-token' },
      );
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toContain('accepted');
    });

    it('should reject expired invitation', async () => {
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'inv-1', workspace_id: 'ws-1', email: 'user@example.com', role: 'member', expires_at: new Date('2020-01-01'), status: 'pending' }],
      }); // expired invitation

      const res = await callRoute(
        invitationsRouter, 'post', '/invitations/:token/accept',
        {}, { token: 'valid-token' },
      );
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toContain('expired');
    });

    it('should accept invitation successfully', async () => {
      const futureDate = new Date(Date.now() + 86400000).toISOString();
      mockQuery.mockResolvedValueOnce({
        rows: [{ id: 'inv-1', workspace_id: 'ws-1', email: 'user@example.com', role: 'member', expires_at: futureDate, status: 'pending' }],
      }); // invitation found
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 'user-2' }] }); // user exists
      mockQuery.mockResolvedValueOnce({ rows: [] }); // BEGIN
      mockQuery.mockResolvedValueOnce({ rows: [] }); // INSERT membership
      mockQuery.mockResolvedValueOnce({ rows: [] }); // UPDATE invitation
      mockQuery.mockResolvedValueOnce({ rows: [] }); // COMMIT

      const res = await callRoute(
        invitationsRouter, 'post', '/invitations/:token/accept',
        {}, { token: 'valid-token' },
      );
      expect(res.body.message).toContain('accepted');
    });
  });

  describe('POST /invitations/:token/decline - decline invitation', () => {
    it('should reject invalid or already processed invitation', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [] }); // no pending invitation found

      const res = await callRoute(
        invitationsRouter, 'post', '/invitations/:token/decline',
        {}, { token: 'bad-token' },
      );
      expect(res.statusCode).toBe(400);
      expect(res.body.error).toContain('Invalid');
    });

    it('should decline invitation successfully', async () => {
      mockQuery.mockResolvedValueOnce({ rows: [{ id: 'inv-1' }] }); // UPDATE declined

      const res = await callRoute(
        invitationsRouter, 'post', '/invitations/:token/decline',
        {}, { token: 'valid-token' },
      );
      expect(res.body.message).toContain('declined');
    });
  });
});
