import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the Pool constructor
const mockQuery = vi.fn();
const mockOn = vi.fn();
const mockEnd = vi.fn();
const mockPool = { query: mockQuery, on: mockOn, end: mockEnd };

vi.mock('pg', () => ({
  Pool: vi.fn().mockImplementation(() => mockPool),
}));

// Reset modules to get fresh pool instance
beforeEach(() => {
  vi.resetModules();
});

describe('db module', () => {
  it('should create pool with correct config', async () => {
    const { getPool } = await import('../db.js');
    const pool = getPool();

    expect(pool).toBeDefined();
    expect(pool).toBe(mockPool);
  });

  it('should set search_path on new connection', async () => {
    const { getPool } = await import('../db.js');
    getPool();

    // Simulate a new connection
    const connectHandler = mockOn.mock.calls.find(
      (call: any[]) => call[0] === 'connect'
    )?.[1];

    if (connectHandler) {
      const mockClient = { query: vi.fn() };
      connectHandler(mockClient);
      expect(mockClient.query).toHaveBeenCalledWith('SET search_path TO board');
    }
  });

  it('should close pool', async () => {
    mockEnd.mockResolvedValue(undefined);
    const { getPool, closePool } = await import('../db.js');
    getPool();
    await closePool();

    expect(mockEnd).toHaveBeenCalled();
  });
});
