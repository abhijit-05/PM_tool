import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

import { requireBoardMembership } from '../middleware/membership.js';

function createMockReq(userId?: string, boardId?: string) {
  return {
    user: userId ? { sub: userId, email: 'test@example.com' } : undefined,
    params: { boardId },
    headers: { authorization: 'Bearer test-token' },
    boardWorkspaceId: undefined,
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

describe('requireBoardMembership middleware', () => {
  beforeEach(() => { mockFetch.mockReset(); });

  it('should return 401 if no user', async () => {
    const req = createMockReq(undefined, 'board-1');
    const res = createMockRes();
    const next = vi.fn();

    await requireBoardMembership(req, res, next);
    expect(res.statusCode).toBe(401);
  });

  it('should return 400 if no board ID', async () => {
    const req = createMockReq('user-1', undefined);
    const res = createMockRes();
    const next = vi.fn();

    await requireBoardMembership(req, res, next);
    expect(res.statusCode).toBe(400);
  });

  it('should call next with workspaceId on success', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ workspaceId: 'ws-1' }),
    });

    const req = createMockReq('user-1', 'board-1');
    const res = createMockRes();
    const next = vi.fn();

    await requireBoardMembership(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.boardWorkspaceId).toBe('ws-1');
  });

  it('should return 403 if board access denied', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });

    const req = createMockReq('user-1', 'board-1');
    const res = createMockRes();
    const next = vi.fn();

    await requireBoardMembership(req, res, next);
    expect(res.statusCode).toBe(403);
  });

  it('should return 502 on network error', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network error'));

    const req = createMockReq('user-1', 'board-1');
    const res = createMockRes();
    const next = vi.fn();

    await requireBoardMembership(req, res, next);
    expect(res.statusCode).toBe(502);
  });
});
