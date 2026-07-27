import express from 'express';
import { loadConfig, createLogger, initTelemetry, getPool, startOutboxPoller } from '@taskflow/shared';
import { readFileSync } from 'fs';
import notificationsRouter from './routes/notifications.js';
import preferencesRouter from './routes/preferences.js';
import { handleTaskAssigned } from './consumers/task-assigned.js';
import { handleTaskCommented } from './consumers/task-commented.js';
import { handleTaskDueSoon } from './consumers/task-due-soon.js';
import { handleWorkspaceInvite } from './consumers/workspace-invite.js';

const config = loadConfig('notification', 3005);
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
app.use('/', notificationsRouter);
app.use('/preferences', preferencesRouter);

// Start outbox pollers for each producing service
// In production, each would poll a different database; for pilot, we poll our own
const pool = getPool();

const eventHandlers: Record<string, (payload: Record<string, unknown>) => Promise<void>> = {
  'task.assigned': handleTaskAssigned,
  'task.commented': handleTaskCommented,
  'task.due_soon': handleTaskDueSoon,
  'workspace.invite_sent': handleWorkspaceInvite,
};

startOutboxPoller(pool, config.serviceName, async (eventType, payload) => {
  const handler = eventHandlers[eventType];
  if (handler) {
    await handler(payload);
    logger.info(`Processed event: ${eventType}`);
  } else {
    logger.info(`Ignoring unhandled event type: ${eventType}`);
  }
});

app.listen(config.servicePort, () => {
  logger.info(`${config.serviceName} listening on port ${config.servicePort}`);
});
