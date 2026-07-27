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
  };
});

// Set env AFTER mock setup
process.env.JWT_PUBLIC_KEY = 'test-public-key';
process.env.TASK_SERVICE_URL = 'http://task:3004';

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import columnsRouter from '../routes/columns.js';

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

describe('columns routes', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockFetch.mockReset();
  });

  it('should add column at highest position', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [{ max_pos: 3 }],
    }); // SELECT max position
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'col-4', name: 'New Column', position: 4 }],
    }); // INSERT column

    const res = await callRoute(columnsRouter, 'post', '/boards/:boardId/columns', { name: 'New Column' }, { boardId: 'board-1' });

    expect(res.statusCode).toBe(201);
    expect(res.body.name).toBe('New Column');
    expect(res.body.position).toBe(4);
  });

  it('should reject missing column name', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check

    const res = await callRoute(columnsRouter, 'post', '/boards/:boardId/columns', {}, { boardId: 'board-1' });

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('name');
  });

  it('should rename column', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'col-1' }],
    }); // SELECT column
    mockQuery.mockResolvedValueOnce({ rows: [] }); // UPDATE column

    const res = await callRoute(columnsRouter, 'patch', '/boards/:boardId/columns/:colId', { name: 'Renamed' }, { boardId: 'board-1', colId: 'col-1' });

    expect(res.statusCode).toBe(200);
  });

  it('should reject empty column name', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'col-1' }],
    }); // SELECT column

    const res = await callRoute(columnsRouter, 'patch', '/boards/:boardId/columns/:colId', { name: '' }, { boardId: 'board-1', colId: 'col-1' });

    expect(res.statusCode).toBe(400);
  });

  it('should delete column with no tasks', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'col-1' }],
    }); // SELECT column
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve([]), // no tasks
    }); // task check
    mockQuery.mockResolvedValueOnce({ rows: [] }); // DELETE column

    const res = await callRoute(columnsRouter, 'delete', '/boards/:boardId/columns/:colId', undefined, { boardId: 'board-1', colId: 'col-1' });

    expect(res.statusCode).toBe(200);
  });

  it('should reject deleting column with tasks', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'col-1' }],
    }); // SELECT column
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve([{ id: 'task-1' }]), // has tasks
    }); // task check

    const res = await callRoute(columnsRouter, 'delete', '/boards/:boardId/columns/:colId', undefined, { boardId: 'board-1', colId: 'col-1' });

    expect(res.statusCode).toBe(409);
    expect(res.body.error).toContain('tasks');
  });

  it('should return 404 for non-existent column', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'board-1', workspace_id: 'ws-1' }],
    }); // SELECT board
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [], // column not found
    }); // SELECT column

    const res = await callRoute(columnsRouter, 'delete', '/boards/:boardId/columns/:colId', undefined, { boardId: 'board-1', colId: 'nonexistent' });

    expect(res.statusCode).toBe(404);
  });
});
