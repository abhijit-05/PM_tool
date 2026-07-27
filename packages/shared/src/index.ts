/**
 * @taskflow/shared
 *
 * Cross-cutting concerns shared across all TaskFlow backend services.
 * Contains only infrastructure code — no domain logic.
 */

export { loadConfig, getDatabaseUrl } from './config.js';
export type { AppConfig } from './config.js';

export { createLogger, Logger } from './logger.js';
export type { LogLevel } from './logger.js';

export { initTelemetry, shutdownTelemetry } from './telemetry.js';

export type { EventPublisher, EventSubscriber, EventEnvelope } from './events.js';
export { EventTopics } from './events.js';

export { hashPassword, comparePassword, validatePasswordComplexity } from './password.js';

export {
  generateKeyPair,
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashToken,
  exportJWK,
} from './jwt.js';
export type { AccessTokenPayload } from './jwt.js';

export { createAuthMiddleware } from './auth-middleware.js';
export type { AuthenticatedRequest } from './auth-middleware.js';

export { appendToOutbox } from './outbox.js';
export type { OutboxEvent } from './outbox.js';

export { startOutboxPoller } from './outbox-consumer.js';
export type { OutboxHandler, PollerOptions } from './outbox-consumer.js';
