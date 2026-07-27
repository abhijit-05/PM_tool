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

import notificationsRouter from '../routes/notifications.js';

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

describe('notification routes', () => {
  beforeEach(() => { mockQuery.mockReset(); });

  it('should list notifications for current user', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { id: 'n-1', user_id: 'test-user-id', event_type: 'task.assigned', title: 'Assigned', body: 'You were assigned', metadata_json: {}, read_at: null, created_at: new Date() },
        { id: 'n-2', user_id: 'test-user-id', event_type: 'task.commented', title: 'Mentioned', body: 'You were mentioned', metadata_json: {}, read_at: new Date(), created_at: new Date() },
      ],
    });

    const res = await callRoute(notificationsRouter, 'get', '/');
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].eventType).toBe('task.assigned');
    expect(res.body[1].readAt).toBeTruthy();
  });

  it('should mark notification as read', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'n-1' }] });

    const res = await callRoute(notificationsRouter, 'patch', '/:id/read', undefined, { id: 'n-1' });
    expect(res.statusCode).toBe(200);
    expect(res.body.message).toBe('Notification marked as read');
  });

  it('should return 404 for non-existent notification', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const res = await callRoute(notificationsRouter, 'patch', '/:id/read', undefined, { id: 'nonexistent' });
    expect(res.statusCode).toBe(404);
  });
});
