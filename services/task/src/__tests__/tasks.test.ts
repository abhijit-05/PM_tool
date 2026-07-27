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
    appendToOutbox: vi.fn().mockResolvedValue(undefined),
  };
});

// Mock membership middleware
vi.mock('../middleware/membership.js', () => ({
  requireBoardMembership: (req: any, _res: any, next: any) => {
    req.boardWorkspaceId = 'ws-1';
    next();
  },
}));

process.env.JWT_PUBLIC_KEY = 'test-public-key';
process.env.BOARD_SERVICE_URL = 'http://board:3003';

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import tasksRouter from '../routes/tasks.js';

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

async function callRoute(router: any, method: string, path: string, body?: any, params?: any, query?: any) {
  const layer = router.stack.find(
    (l: any) => l.route && l.route.path === path && l.route.methods[method],
  );
  if (!layer) throw new Error(`Route ${method.toUpperCase()} ${path} not found`);

  const req = {
    body: body ?? {},
    params: params ?? {},
    query: query ?? {},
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

describe('tasks routes', () => {
  beforeEach(() => { mockQuery.mockReset(); mockFetch.mockReset(); });

  it('should create task with default column', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'col-1' }] }); // first column
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'task-1', title: 'Test Task', description: null, priority: 'medium', due_date: null, created_by: 'test-user-id', created_at: new Date(), updated_at: new Date() }],
    }); // INSERT task

    const res = await callRoute(tasksRouter, 'post', '/boards/:boardId/tasks', { title: 'Test Task' }, { boardId: 'board-1' });

    expect(res.statusCode).toBe(201);
    expect(res.body.title).toBe('Test Task');
  });

  it('should reject missing title', async () => {
    const res = await callRoute(tasksRouter, 'post', '/boards/:boardId/tasks', {}, { boardId: 'board-1' });
    expect(res.statusCode).toBe(400);
  });

  it('should list tasks on board', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'task-1', column_id: 'col-1', title: 'Task 1', description: null, priority: 'medium', due_date: null, created_by: 'user-1', created_at: new Date(), updated_at: new Date() }],
    });

    const res = await callRoute(tasksRouter, 'get', '/boards/:boardId/tasks', undefined, { boardId: 'board-1' });
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(1);
  });

  it('should get task by ID', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'task-1', board_id: 'board-1', column_id: 'col-1', title: 'Task 1', description: null, priority: 'medium', due_date: null, created_by: 'user-1', created_at: new Date(), updated_at: new Date() }],
    });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({ rows: [] }); // assignees
    mockQuery.mockResolvedValueOnce({ rows: [] }); // labels

    const res = await callRoute(tasksRouter, 'get', '/tasks/:id', undefined, { id: 'task-1' });
    expect(res.statusCode).toBe(200);
    expect(res.body.title).toBe('Task 1');
  });

  it('should return 404 for non-existent task', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const res = await callRoute(tasksRouter, 'get', '/tasks/:id', undefined, { id: 'nonexistent' });
    expect(res.statusCode).toBe(404);
  });

  it('should move task to different column', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'task-1', board_id: 'board-1', column_id: 'col-1' }],
    });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'col-2' }] }); // target column belongs to board
    mockQuery.mockResolvedValueOnce({ rows: [] }); // UPDATE

    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const res = await callRoute(tasksRouter, 'patch', '/tasks/:id/move', { columnId: 'col-2' }, { id: 'task-1' });
    expect(res.statusCode).toBe(200);
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('should soft-delete task', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'task-1', board_id: 'board-1' }],
    });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({ rows: [] }); // UPDATE

    const res = await callRoute(tasksRouter, 'delete', '/tasks/:id', undefined, { id: 'task-1' });
    expect(res.statusCode).toBe(200);
  });
});
