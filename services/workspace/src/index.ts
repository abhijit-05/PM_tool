import express from 'express';
import { readFileSync } from 'fs';
import { loadConfig, createLogger, initTelemetry } from '@taskflow/shared';
import { getPool, closePool } from './db.js';
import workspacesRouter from './routes/workspaces.js';
import membersRouter from './routes/members.js';
import invitationsRouter from './routes/invitations.js';

const config = loadConfig('workspace', 3002);
initTelemetry(config.serviceName, config.otelExporterEndpoint);
const logger = createLogger(config.serviceName);

async function start() {
  // Load JWT public key from disk for token verification by downstream services.
  if (!process.env.JWT_PUBLIC_KEY) {
    try {
      process.env.JWT_PUBLIC_KEY = readFileSync('/app/jwt_public.pem', 'utf-8');
      logger.info('JWT public key loaded from PEM file');
    } catch {
      logger.error('JWT public key not found at /app/jwt_public.pem — auth will fail');
    }
  }

  // Test database connection
  try {
    const pool = getPool();
    await pool.query('SELECT 1');
    logger.info('Database connection established');
  } catch (error) {
    logger.error('Failed to connect to database', { error: error instanceof Error ? error.message : String(error) });
    process.exit(1);
  }

  const app = express();
  app.use(express.json());

  // Health endpoint (unauthenticated)
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: config.serviceName });
  });

  // Routes (nginx strips /api/workspaces/ prefix)
  app.use('/', workspacesRouter);
  app.use('/', membersRouter);
  app.use('/', invitationsRouter);

  // Graceful shutdown
  const server = app.listen(config.servicePort, () => {
    logger.info(`${config.serviceName} listening on port ${config.servicePort}`);
  });

  const shutdown = async () => {
    logger.info('Shutting down...');
    server.close();
    await closePool();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch((error) => {
  logger.error('Failed to start workspace service', { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
