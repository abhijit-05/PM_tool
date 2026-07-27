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

import preferencesRouter from '../routes/preferences.js';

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

async function callRoute(router: any, method: string, path: string, body?: any) {
  const layer = router.stack.find(
    (l: any) => l.route && l.route.path === path && l.route.methods[method],
  );
  if (!layer) throw new Error(`Route ${method.toUpperCase()} ${path} not found`);

  const req = {
    body: body ?? {},
    params: {},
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

describe('preferences routes', () => {
  beforeEach(() => { mockQuery.mockReset(); });

  it('should return default preferences when no row exists', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] }); // no existing prefs

    const res = await callRoute(preferencesRouter, 'get', '/');
    expect(res.statusCode).toBe(200);
    expect(res.body.emailEnabled).toEqual({
      'task.assigned': true,
      'task.commented': true,
      'task.due_soon': true,
      'workspace.invite_sent': true,
    });
  });

  it('should return existing preferences', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'p-1',
        user_id: 'test-user-id',
        email_enabled: { 'task.assigned': false, 'task.commented': true, 'task.due_soon': true, 'workspace.invite_sent': true },
        created_at: new Date(),
        updated_at: new Date(),
      }],
    });

    const res = await callRoute(preferencesRouter, 'get', '/');
    expect(res.statusCode).toBe(200);
    expect(res.body.emailEnabled['task.assigned']).toBe(false);
  });

  it('should update preferences', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: 'p-1',
        user_id: 'test-user-id',
        email_enabled: { 'task.assigned': false, 'task.commented': false, 'task.due_soon': true, 'workspace.invite_sent': true },
        created_at: new Date(),
        updated_at: new Date(),
      }],
    });

    const res = await callRoute(preferencesRouter, 'patch', '/', {
      emailEnabled: { 'task.assigned': false, 'task.commented': false, 'task.due_soon': true, 'workspace.invite_sent': true },
    });
    expect(res.statusCode).toBe(200);
    expect(res.body.emailEnabled['task.assigned']).toBe(false);
  });

  it('should reject missing emailEnabled', async () => {
    const res = await callRoute(preferencesRouter, 'patch', '/', {});
    expect(res.statusCode).toBe(400);
  });
});
