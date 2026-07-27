import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockQuery = vi.fn();
const mockPool = { query: mockQuery };

vi.mock('../db.js', () => ({
  getPool: () => mockPool,
}));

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

process.env.JWT_PUBLIC_KEY = 'test-public-key';
process.env.BOARD_SERVICE_URL = 'http://board:3003';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import assignmentsRouter from '../routes/assignments.js';
import type { Request, Response } from 'express';

let lastStatusCode: number;
let lastBody: any;

function createMockRes() {
  lastStatusCode = 200;
  lastBody = null;
  return {
    status(code: number) { lastStatusCode = code; return this; },
    json(data: any) { lastBody = data; return this; },
  } as unknown as Response;
}

async function callRoute(router: any, method: string, path: string, body?: any, params?: any) {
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
          (result as Promise<void>).then(() => { if (!nextCalled) resolve(); }, reject);
        } else {
          if (!nextCalled) resolve();
        }
      } catch (e) { reject(e); }
    });
  }

  await runChain(0);
  return { statusCode: lastStatusCode, body: lastBody };
}

describe('assignments routes', () => {
  beforeEach(() => { mockQuery.mockReset(); mockFetch.mockReset(); });

  it('should assign user to task', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'task-1', board_id: 'board-1' }] });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({ rows: [] }); // no existing
    mockQuery.mockResolvedValueOnce({ rows: [] }); // INSERT

    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const res = await callRoute(assignmentsRouter, 'post', '/tasks/:taskId/assignees', { userId: 'user-2' }, { taskId: 'task-1' });
    expect(res.statusCode).toBe(201);
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('should reject duplicate assignment', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'task-1', board_id: 'board-1' }] });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'existing' }] }); // already assigned

    const res = await callRoute(assignmentsRouter, 'post', '/tasks/:taskId/assignees', { userId: 'user-2' }, { taskId: 'task-1' });
    expect(res.statusCode).toBe(409);
  });

  it('should remove assignment', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'task-1', board_id: 'board-1' }] });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({ rowCount: 1 }); // DELETE

    const res = await callRoute(assignmentsRouter, 'delete', '/tasks/:taskId/assignees/:userId', undefined, { taskId: 'task-1', userId: 'user-2' });
    expect(res.statusCode).toBe(200);
  });

  it('should list assignees', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'task-1', board_id: 'board-1' }] });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 'user-2', assigned_at: new Date() }] });

    const res = await callRoute(assignmentsRouter, 'get', '/tasks/:taskId/assignees', undefined, { taskId: 'task-1' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveLength(1);
  });
});
