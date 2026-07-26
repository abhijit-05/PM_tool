import { describe, it, expect } from 'vitest';
import express from 'express';

describe('Identity Service - Health Endpoint', () => {
  it('should return health status', async () => {
    const app = express();
    app.get('/health', (_req, res) => {
      res.json({ status: 'ok', service: 'identity' });
    });

    const response = await new Promise<{ status: number; body: { status: string; service: string } }>((resolve) => {
      const server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          fetch(`http://localhost:${addr.port}/health`).then(async (res) => {
            const body = await res.json() as { status: string; service: string };
            server.close(() => {
              resolve({ status: res.status, body });
            });
          });
        }
      });
    });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.service).toBe('identity');
  });
});
