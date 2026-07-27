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
    appendToOutbox: vi.fn().mockResolvedValue(undefined),
  };
});

// Set env AFTER mock setup, before route imports
process.env.JWT_PUBLIC_KEY = 'test-public-key';
process.env.WORKSPACE_SERVICE_URL = 'http://workspace:3002';

// Mock the membership middleware to pass through
vi.mock('../middleware/membership.js', () => ({
  requireMembership: (req: any, _res: any, next: any) => {
    req.workspaceRole = 'member';
    next();
  },
  requireRole: (...roles: string[]) => (req: any, res: any, next: any) => {
    if (roles.includes(req.workspaceRole)) {
      next();
    } else {
      res.status(403).json({ error: 'Insufficient permissions' });
    }
  },
}));

// Mock global fetch for membership checks
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import boardsRouter from '../routes/boards.js';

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

/**
 * Invoke ALL handlers in an Express route stack sequentially.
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
    headers: { authorization: 'Bearer test-token' },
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

describe('boards routes', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockFetch.mockReset();
  });

  it('should create board with default columns', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // BEGIN
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', name: 'Test Board', description: null, created_by: 'test-user-id', created_at: new Date() }],
    }); // INSERT board
    mockQuery.mockResolvedValueOnce({ rows: [] }); // INSERT Backlog
    mockQuery.mockResolvedValueOnce({ rows: [] }); // INSERT In Progress
    mockQuery.mockResolvedValueOnce({ rows: [] }); // INSERT Done
    mockQuery.mockResolvedValueOnce({ rows: [] }); // COMMIT
    mockQuery.mockResolvedValueOnce({
      rows: [
        { id: 'col-1', name: 'Backlog', position: 1 },
        { id: 'col-2', name: 'In Progress', position: 2 },
        { id: 'col-3', name: 'Done', position: 3 },
      ],
    }); // SELECT columns

    const res = await callRoute(boardsRouter, 'post', '/workspaces/:wsId/boards', { name: 'Test Board' }, { wsId: 'ws-1' });

    expect(res.statusCode).toBe(201);
    expect(res.body.name).toBe('Test Board');
    expect(res.body.columns).toHaveLength(3);
    expect(res.body.columns[0].name).toBe('Backlog');
  });

  it('should reject missing board name', async () => {
    const res = await callRoute(boardsRouter, 'post', '/workspaces/:wsId/boards', {}, { wsId: 'ws-1' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('name');
  });

  it('should list boards in workspace', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { id: 'board-1', name: 'Board 1', description: null, created_by: 'user-1', archived_at: null, created_at: new Date() },
        { id: 'board-2', name: 'Board 2', description: null, created_by: 'user-2', archived_at: null, created_at: new Date() },
      ],
    });

    const res = await callRoute(boardsRouter, 'get', '/workspaces/:wsId/boards', undefined, { wsId: 'ws-1' });

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].name).toBe('Board 1');
  });

  it('should get board by ID with columns', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1', name: 'Test Board', description: null, created_by: 'user-1', archived_at: null, created_at: new Date() }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [
        { id: 'col-1', name: 'Backlog', position: 1 },
        { id: 'col-2', name: 'Done', position: 2 },
      ],
    }); // SELECT columns

    const res = await callRoute(boardsRouter, 'get', '/boards/:id', undefined, { id: 'board-1' });

    expect(res.statusCode).toBe(200);
    expect(res.body.name).toBe('Test Board');
    expect(res.body.columns).toHaveLength(2);
  });

  it('should return 404 for non-existent board', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // SELECT board

    const res = await callRoute(boardsRouter, 'get', '/boards/:id', undefined, { id: 'nonexistent' });

    expect(res.statusCode).toBe(404);
  });

  it('should reject board update by non-admin', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check

    const res = await callRoute(boardsRouter, 'patch', '/boards/:id', { name: 'New Name' }, { id: 'board-1' });

    expect(res.statusCode).toBe(403);
  });

  it('should reject board deletion by non-owner', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'admin' }),
    }); // membership check

    const res = await callRoute(boardsRouter, 'delete', '/boards/:id', undefined, { id: 'board-1' });

    expect(res.statusCode).toBe(403);
  });

  it('should archive board successfully', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'admin' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({ rows: [] }); // UPDATE archived_at

    const res = await callRoute(boardsRouter, 'post', '/boards/:id/archive', {}, { id: 'board-1' });

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toContain('archived');
  });

  it('should reject archive by member', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check

    const res = await callRoute(boardsRouter, 'post', '/boards/:id/archive', {}, { id: 'board-1' });

    expect(res.statusCode).toBe(403);
  });

  it('should soft-delete board successfully', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'owner' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({ rows: [] }); // UPDATE deleted_at

    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const res = await callRoute(boardsRouter, 'delete', '/boards/:id', undefined, { id: 'board-1' });

    expect(res.statusCode).toBe(200);
    expect(res.body.message).toContain('deleted');
    expect(consoleSpy).toHaveBeenCalled();

    consoleSpy.mockRestore();
  });

  it('should return 404 for deleted board', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // SELECT board (deleted_at IS NULL)

    const res = await callRoute(boardsRouter, 'get', '/boards/:id', undefined, { id: 'deleted-board' });

    expect(res.statusCode).toBe(404);
  });

  it('should return 404 for archived board in list', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [], // archived boards excluded
    });

    const res = await callRoute(boardsRouter, 'get', '/workspaces/:wsId/boards', undefined, { wsId: 'ws-1' });

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(0);
  });
});
