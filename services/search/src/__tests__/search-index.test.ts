import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockQuery = vi.fn();
const mockPool = { query: mockQuery };

vi.mock('../db.js', () => ({
  getPool: () => mockPool,
}));

describe('search-index module', () => {
  beforeEach(() => { mockQuery.mockReset(); });

  it('should upsert task into index', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { upsertIndex } = await import('../search-index.js');
    await upsertIndex({
      taskId: 't-1',
      workspaceId: 'ws-1',
      boardId: 'b-1',
      title: 'Test task',
      description: 'A test task description',
    });

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO search_index'),
      expect.arrayContaining(['t-1', 'ws-1', 'b-1', 'Test task']),
    );
  });

  it('should remove task from index', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { removeFromIndex } = await import('../search-index.js');
    await removeFromIndex('t-1');

    expect(mockQuery).toHaveBeenCalledWith(
      'DELETE FROM search_index WHERE task_id = $1',
      ['t-1'],
    );
  });

  it('should remove all tasks for a board', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { removeByBoard } = await import('../search-index.js');
    await removeByBoard('b-1');

    expect(mockQuery).toHaveBeenCalledWith(
      'DELETE FROM search_index WHERE board_id = $1',
      ['b-1'],
    );
  });

  it('should search with workspace filter', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const { searchTasks } = await import('../search-index.js');
    await searchTasks({ workspaceId: 'ws-1' });

    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining('workspace_id = $1'),
      ['ws-1'],
    );
  });
});
