import { describe, it, expect } from 'vitest';
import { createLogger } from '../logger.js';

describe('Logger module', () => {
  it('should create a logger instance', () => {
    const logger = createLogger('test-service');
    expect(logger).toBeDefined();
    expect(typeof logger.info).toBe('function');
    expect(typeof logger.error).toBe('function');
  });

  it('should log info messages without throwing', () => {
    const logger = createLogger('test-service');
    expect(() => logger.info('test message')).not.toThrow();
  });
});
