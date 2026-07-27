import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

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
  };
});

process.env.JWT_PUBLIC_KEY = 'test-public-key';
process.env.WORKSPACE_SERVICE_URL = 'http://workspace:3002';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import searchRouter from '../routes/search.js';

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

async function callRoute(router: any, method: string, path: string, query?: any) {
  const layer = router.stack.find(
    (l: any) => l.route && l.route.path === path && l.route.methods[method],
  );
  if (!layer) throw new Error(`Route ${method.toUpperCase()} ${path} not found`);

  const req = {
    body: {},
    params: {},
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

describe('search routes', () => {
  beforeEach(() => { mockQuery.mockReset(); mockFetch.mockReset(); });

  it('should require workspaceId', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true }); // membership check
    const res = await callRoute(searchRouter, 'get', '/', {});
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toContain('workspaceId');
  });

  it('should reject non-members', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false }); // membership check fails
    const res = await callRoute(searchRouter, 'get', '/', { workspaceId: 'ws-1', q: 'test' });
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toContain('Access denied');
  });

  it('should search tasks with keyword', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [
        { task_id: 't-1', board_id: 'b-1', title: 'Fix login bug', description: 'Login page crashes', priority: 'high', status: 'in_progress', due_date: null, assignee_ids: ['u-1'], label_ids: [], rank: 0.8, updated_at: new Date() },
      ],
    });

    const res = await callRoute(searchRouter, 'get', '/', { workspaceId: 'ws-1', q: 'login' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].title).toBe('Fix login bug');
  });

  it('should filter by priority', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true }); // membership check
    mockQuery.mockResolvedValueOnce({
      rows: [
        { task_id: 't-2', board_id: 'b-1', title: 'Urgent fix', description: null, priority: 'urgent', status: 'backlog', due_date: null, assignee_ids: [], label_ids: [], rank: 0, updated_at: new Date() },
      ],
    });

    const res = await callRoute(searchRouter, 'get', '/', { workspaceId: 'ws-1', priority: 'urgent' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].priority).toBe('urgent');
  });

  it('should return empty array for no results', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true }); // membership check
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await callRoute(searchRouter, 'get', '/', { workspaceId: 'ws-1', q: 'nonexistent' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveLength(0);
  });
});
