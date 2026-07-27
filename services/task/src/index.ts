import express from 'express';
import { readFileSync } from 'fs';
import { loadConfig, createLogger, initTelemetry } from '@taskflow/shared';
import { getPool, closePool } from './db.js';
import tasksRouter from './routes/tasks.js';
import assignmentsRouter from './routes/assignments.js';
import labelsRouter from './routes/labels.js';
import commentsRouter from './routes/comments.js';
import activityRouter from './routes/activity.js';
import { handleBoardDeleted } from './events/board-deleted.js';

const config = loadConfig('task', 3004);
initTelemetry(config.serviceName, config.otelExporterEndpoint);
const logger = createLogger(config.serviceName);

async function start() {
  // Load JWT public key from disk for token verification.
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

  // Routes — nginx strips prefix before forwarding
  // Board-scoped task routes: /boards/:boardId/tasks
  app.use('/', tasksRouter);
  // Task-scoped assignment routes: /tasks/:taskId/assignees
  app.use('/', assignmentsRouter);
  // Workspace-scoped label routes and task-label routes
  app.use('/', labelsRouter);
  // Comment routes: /tasks/:taskId/comments, /comments/:commentId
  app.use('/', commentsRouter);
  // Activity log routes: /tasks/:taskId/activity
  app.use('/', activityRouter);

  // Event endpoint for board.deleted (called by event consumer)
  app.post('/events/board-deleted', async (req, res) => {
    try {
      await handleBoardDeleted(req.body);
      res.json({ message: 'Event processed' });
    } catch (error) {
      logger.error('Failed to process board.deleted event', { error: error instanceof Error ? error.message : String(error) });
      res.status(500).json({ error: 'Event processing failed' });
    }
  });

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
  logger.error('Failed to start task service', { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
