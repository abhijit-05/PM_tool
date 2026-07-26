import { describe, it, expect, beforeEach } from 'vitest';
import { loadConfig } from '../config.js';

describe('Config module', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  it('should load config with default values', () => {
    const config = loadConfig('test-service', 3000);
    expect(config.serviceName).toBe('test-service');
    expect(config.servicePort).toBe(3000);
    expect(config.nodeEnv).toBe('development');
  });

  it('should respect SERVICE_PORT environment variable', () => {
    process.env.SERVICE_PORT = '4000';
    const config = loadConfig('test-service', 3000);
    expect(config.servicePort).toBe(4000);
  });

  it('should use default postgres values', () => {
    const config = loadConfig('test-service', 3000);
    expect(config.postgresHost).toBe('localhost');
    expect(config.postgresPort).toBe(5432);
    expect(config.postgresUser).toBe('taskflow');
  });
});
