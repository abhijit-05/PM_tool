import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { requireMembership, requireRole } from '../middleware/membership.js';

function createMockReq(userId?: string, wsId?: string, authHeader?: string) {
  return {
    user: userId ? { sub: userId, email: 'test@example.com' } : undefined,
    params: { wsId },
    headers: { authorization: authHeader || 'Bearer test-token' },
    workspaceRole: undefined,
  } as any;
}

function createMockRes() {
  let statusCode = 200;
  let body: any = null;

  return {
    status(code: number) { statusCode = code; return this; },
    json(data: any) { body = data; return this; },
    get statusCode() { return statusCode; },
    get body() { return body; },
  } as any;
}

describe('requireMembership middleware', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('should return 401 if no user', async () => {
    const req = createMockReq(undefined, 'ws-1');
    const res = createMockRes();
    const next = vi.fn();

    requireMembership(req, res, next);

    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 400 if no workspace ID', async () => {
    const req = createMockReq('user-1', undefined);
    const res = createMockRes();
    const next = vi.fn();

    requireMembership(req, res, next);

    expect(res.statusCode).toBe(400);
    expect(next).not.toHaveBeenCalled();
  });

  it('should call next with role on successful membership check', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ role: 'member' }),
    });

    const req = createMockReq('user-1', 'ws-1');
    const res = createMockRes();
    const next = vi.fn();

    await requireMembership(req, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.workspaceRole).toBe('member');
  });

  it('should return 403 if not a member', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
    });

    const req = createMockReq('user-1', 'ws-1');
    const res = createMockRes();
    const next = vi.fn();

    await requireMembership(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 502 on workspace service error', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
    });

    const req = createMockReq('user-1', 'ws-1');
    const res = createMockRes();
    const next = vi.fn();

    await requireMembership(req, res, next);

    expect(res.statusCode).toBe(502);
  });

  it('should return 502 on network error', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    const req = createMockReq('user-1', 'ws-1');
    const res = createMockRes();
    const next = vi.fn();

    await requireMembership(req, res, next);

    expect(res.statusCode).toBe(502);
  });
});

describe('requireRole middleware', () => {
  it('should call next if role matches', () => {
    const req = { workspaceRole: 'owner' } as any;
    const res = createMockRes();
    const next = vi.fn();

    requireRole('owner', 'admin')(req, res, next);

    expect(next).toHaveBeenCalled();
  });

  it('should return 403 if role does not match', () => {
    const req = { workspaceRole: 'member' } as any;
    const res = createMockRes();
    const next = vi.fn();

    requireRole('owner', 'admin')(req, res, next);

    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 403 if no role set', () => {
    const req = { workspaceRole: undefined } as any;
    const res = createMockRes();
    const next = vi.fn();

    requireRole('owner')(req, res, next);

    expect(res.statusCode).toBe(403);
  });
});
