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
    appendToOutbox: vi.fn().mockResolvedValue(undefined),
  };
});

process.env.JWT_PUBLIC_KEY = 'test-public-key';
process.env.BOARD_SERVICE_URL = 'http://board:3003';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import commentsRouter from '../routes/comments.js';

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

describe('comments routes', () => {
  beforeEach(() => { mockQuery.mockReset(); mockFetch.mockReset(); });

  it('should add comment to task', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'task-1', board_id: 'board-1' }] });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'comment-1', body: 'Test comment', created_at: new Date() }],
    });
    mockQuery.mockResolvedValueOnce({ rows: [] }); // activity log

    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const res = await callRoute(commentsRouter, 'post', '/tasks/:taskId/comments', { body: 'Test comment' }, { taskId: 'task-1' });
    expect(res.statusCode).toBe(201);
    expect(res.body.body).toBe('Test comment');
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it('should reject empty comment body', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'task-1', board_id: 'board-1' }] });
    mockFetch.mockResolvedValueOnce({ ok: true });

    const res = await callRoute(commentsRouter, 'post', '/tasks/:taskId/comments', { body: '' }, { taskId: 'task-1' });
    expect(res.statusCode).toBe(400);
  });

  it('should edit own comment', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'comment-1' }] });

    const res = await callRoute(commentsRouter, 'patch', '/comments/:commentId', { body: 'Updated' }, { commentId: 'comment-1' });
    expect(res.statusCode).toBe(200);
  });

  it('should reject editing others comments', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // no match

    const res = await callRoute(commentsRouter, 'patch', '/comments/:commentId', { body: 'Hacked' }, { commentId: 'comment-1' });
    expect(res.statusCode).toBe(404);
  });

  it('should delete own comment', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'comment-1' }] });

    const res = await callRoute(commentsRouter, 'delete', '/comments/:commentId', undefined, { commentId: 'comment-1' });
    expect(res.statusCode).toBe(200);
  });

  it('should reject deleting others comments', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // no match (different author)

    const res = await callRoute(commentsRouter, 'delete', '/comments/:commentId', undefined, { commentId: 'comment-1' });
    expect(res.statusCode).toBe(404);
  });

  it('should include parsed @mentions in activity payload', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'task-1', board_id: 'board-1' }] });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'comment-1', body: 'Hello @alice and @bob', created_at: new Date() }],
    });
    mockQuery.mockResolvedValueOnce({ rows: [] }); // activity log insert

    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const res = await callRoute(commentsRouter, 'post', '/tasks/:taskId/comments', { body: 'Hello @alice and @bob' }, { taskId: 'task-1' });
    expect(res.statusCode).toBe(201);
    expect(res.body.body).toBe('Hello @alice and @bob');
    // Verify the event published contains mentions
    const eventCall = consoleSpy.mock.calls.find((c: any[]) => typeof c[0] === 'string' && c[0].includes('task.commented'));
    expect(eventCall).toBeTruthy();
    const event = JSON.parse(eventCall![0]);
    expect(event.payload.mentions).toEqual(['alice', 'bob']);
    consoleSpy.mockRestore();
  });

  it('should list comments on task', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'task-1', board_id: 'board-1' }] });
    mockFetch.mockResolvedValueOnce({ ok: true });
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: 'comment-1', author_id: 'user-1', body: 'Hello', edited_at: null, created_at: new Date() }],
    });

    const res = await callRoute(commentsRouter, 'get', '/tasks/:taskId/comments', undefined, { taskId: 'task-1' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveLength(1);
  });
});
