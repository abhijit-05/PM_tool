import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('outbox module', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('should insert event into outbox table', async () => {
    const mockQuery = vi.fn().mockResolvedValue({ rows: [] });
    const mockPool = { query: mockQuery };

    const { appendToOutbox } = await import('../outbox.js');
    await appendToOutbox(mockPool as any, {
      eventType: 'task.assigned',
      payload: { taskId: 'task-1', assigneeId: 'user-1' },
    });

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO event_outbox'),
      ['task.assigned', expect.stringContaining('"taskId":"task-1"')],
    );
  });

  it('should insert with correct payload format', async () => {
    const mockQuery = vi.fn().mockResolvedValue({ rows: [] });
    const mockClient = { query: mockQuery };

    const { appendToOutbox } = await import('../outbox.js');
    await appendToOutbox(mockClient as any, {
      eventType: 'board.deleted',
      payload: { boardId: 'board-1', workspaceId: 'ws-1' },
    });

    const callArgs = mockQuery.mock.calls[0];
    expect(callArgs[0]).toContain('INSERT INTO event_outbox');
    expect(callArgs[1][0]).toBe('board.deleted');
    const payload = JSON.parse(callArgs[1][1]);
    expect(payload.boardId).toBe('board-1');
    expect(payload.workspaceId).toBe('ws-1');
  });
});

describe('outbox consumer', () => {
  it('should export startOutboxPoller function', async () => {
    const mod = await import('../outbox-consumer.js');
    expect(typeof mod.startOutboxPoller).toBe('function');
  });
});
