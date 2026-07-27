import express from 'express';
import { loadConfig, createLogger, initTelemetry, getPool, startOutboxPoller } from '@taskflow/shared';
import { readFileSync } from 'fs';
import searchRouter from './routes/search.js';
import reindexRouter from './routes/reindex.js';
import { handleTaskEvent } from './consumers/task-event.js';
import { handleBoardEvent } from './consumers/board-event.js';

const config = loadConfig('search', 3006);
initTelemetry(config.serviceName, config.otelExporterEndpoint);
const logger = createLogger(config.serviceName);

// Load JWT public key from disk (same pattern as other services)
try {
  const publicKey = readFileSync('/app/jwt_public.pem', 'utf-8');
  process.env.JWT_PUBLIC_KEY = publicKey;
} catch {
  // Fallback for local development
}

const app = express();
app.use(express.json());

// Health endpoint (unauthenticated)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: config.serviceName });
});

// API routes
app.use('/', searchRouter);
app.use('/reindex', reindexRouter);

// Start outbox pollers for task and board events
const pool = getPool();

const eventHandlers: Record<string, (eventType: string, payload: Record<string, unknown>) => Promise<void>> = {
  'task.created': handleTaskEvent,
  'task.status_changed': handleTaskEvent,
  'task.assigned': handleTaskEvent,
  'task.commented': handleTaskEvent,
  'task.deleted': handleTaskEvent,
  'board.deleted': handleBoardEvent,
};

startOutboxPoller(pool, config.serviceName, async (eventType, payload) => {
  const handler = eventHandlers[eventType];
  if (handler) {
    await handler(eventType, payload);
    logger.info(`Processed event: ${eventType}`);
  } else {
    logger.info(`Ignoring unhandled event type: ${eventType}`);
  }
});

app.listen(config.servicePort, () => {
  logger.info(`${config.serviceName} listening on port ${config.servicePort}`);
});
