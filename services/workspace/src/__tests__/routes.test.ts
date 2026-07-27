import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

// Mock the database module
const mockQuery = vi.fn();
const mockPool = { query: mockQuery };

vi.mock('../db.js', () => ({
  getPool: () => mockPool,
}));

// Mock auth middleware — must be hoisted before route imports
vi.mock('@taskflow/shared', async () => {
  const actual = await vi.importActual('@taskflow/shared');
  return {
    ...actual,
    createAuthMiddleware: () => async (req: any, _res: any, next: any) => {
      req.user = { sub: 'test-user-id', email: 'test@example.com' };
      next();
    },
  };
});

// Set env AFTER mock setup, before route imports
process.env.JWT_PUBLIC_KEY = 'test-public-key';
process.env.JWT_PRIVATE_KEY = 'test-private-key';

import workspacesRouter from '../routes/workspaces.js';
import membersRouter from '../routes/members.js';

// Mutable response state — avoids getter/setter conflicts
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

/**
 * Invoke ALL handlers in an Express route stack sequentially.
 * This mimics how Express processes middleware + handler for a matched route.
 */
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

  // Chain every handler in the route's stack
  const handlers = layer.route.stack.map((s: any) => s.handle);

  async function runChain(i: number): Promise<void> {
    if (i >= handlers.length) return;
    await new Promise<void>((resolve, reject) => {
      let nextCalled = false;
      const next = (err?: any) => {
        if (nextCalled) return; // prevent double-resolve
        nextCalled = true;
        if (err) reject(err);
        else runChain(i + 1).then(resolve, reject);
      };
      try {
        const result = handlers[i](req, res, next);
        if (result && typeof (result as any).then === 'function') {
          // For async middleware (e.g. auth), wait for it to complete
          (result as Promise<void>).then(
            () => { if (!nextCalled) resolve(); },
            reject,
          );
        } else {
          // Sync middleware may have called next() synchronously — only resolve
          // if it didn't, meaning this is a terminal handler (no next() call).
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

describe('workspaces routes', () => {
  beforeEach(() => { mockQuery.mockReset(); });

  it('should create workspace and add creator as Owner', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // BEGIN
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'ws-1', name: 'My Workspace', created_at: new Date() }] }); // INSERT workspace
    mockQuery.mockResolvedValueOnce({ rows: [] }); // INSERT membership
    mockQuery.mockResolvedValueOnce({ rows: [] }); // COMMIT

    const res = await callRoute(workspacesRouter, 'post', '/', { name: 'My Workspace' });

    expect(res.statusCode).toBe(201);
    expect(res.body.name).toBe('My Workspace');
  });

  it('should reject missing workspace name', async () => {
    const res = await callRoute(workspacesRouter, 'post', '/', {});

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('name');
  });

  it('should list workspaces for authenticated user', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'ws-1', name: 'My Workspace', role: 'owner', created_at: new Date() }],
    });

    const res = await callRoute(workspacesRouter, 'get', '/');

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0].name).toBe('My Workspace');
    expect(res.body[0].role).toBe('owner');
  });

  it('should reject workspace update by Member', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ role: 'member' }] }); // checkMembership

    const res = await callRoute(workspacesRouter, 'patch', '/:id', { name: 'New Name' }, { id: 'ws-1' });

    expect(res.statusCode).toBe(403);
  });

  it('should reject workspace deletion by non-Owner', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ role: 'admin' }] }); // checkMembership

    const res = await callRoute(workspacesRouter, 'delete', '/:id', undefined, { id: 'ws-1' });

    expect(res.statusCode).toBe(403);
  });
});

describe('members routes', () => {
  beforeEach(() => { mockQuery.mockReset(); });

  it('should reject role change by Member', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ role: 'member' }] }); // actor membership

    const res = await callRoute(membersRouter, 'patch', '/:wsId/members/:userId',
      { role: 'admin' }, { wsId: 'ws-1', userId: 'user-2' });

    expect(res.statusCode).toBe(403);
  });

  it('should reject removing last Owner', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ role: 'owner' }] }); // actor is Owner
    mockQuery.mockResolvedValueOnce({ rows: [{ role: 'owner' }] }); // target is Owner
    mockQuery.mockResolvedValueOnce({ rows: [{ count: 0 }] }); // last owner check (0 other owners)

    const res = await callRoute(membersRouter, 'delete', '/:wsId/members/:userId',
      undefined, { wsId: 'ws-1', userId: 'user-2' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('last Owner');
  });
});
