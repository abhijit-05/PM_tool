import express from 'express';
import { readFileSync } from 'fs';
import { loadConfig, createLogger, initTelemetry, generateKeyPair } from '@taskflow/shared';
import { getPool, closePool } from './db.js';
import registerRouter from './routes/register.js';
import verifyRouter from './routes/verify.js';
import loginRouter from './routes/login.js';
import refreshRouter from './routes/refresh.js';
import logoutRouter from './routes/logout.js';
import passwordResetRouter from './routes/password-reset.js';
import profileRouter from './routes/profile.js';
import jwksRouter from './routes/jwks.js';

const config = loadConfig('identity', 3001);
initTelemetry(config.serviceName, config.otelExporterEndpoint);
const logger = createLogger(config.serviceName);

async function start() {
  // Load RSA key pair for JWT signing.
  // Priority: 1) pre-generated PEM files on disk, 2) env vars, 3) generate at runtime.
  if (!process.env.JWT_PRIVATE_KEY || !process.env.JWT_PUBLIC_KEY) {
    try {
      process.env.JWT_PRIVATE_KEY = readFileSync('/app/jwt_private.pem', 'utf-8');
      process.env.JWT_PUBLIC_KEY = readFileSync('/app/jwt_public.pem', 'utf-8');
      logger.info('RSA key pair loaded from PEM files');
    } catch {
      logger.info('Generating RSA key pair for JWT signing...');
      const keyPair = await generateKeyPair();
      process.env.JWT_PRIVATE_KEY = keyPair.privateKey;
      process.env.JWT_PUBLIC_KEY = keyPair.publicKey;
      logger.info('RSA key pair generated successfully');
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

  // Public routes (no auth required)
  // nginx strips /api/identity/ prefix, so routes receive paths without it
  app.use('/', registerRouter);
  app.use('/', verifyRouter);
  app.use('/', loginRouter);
  app.use('/', refreshRouter);
  app.use('/', logoutRouter);
  app.use('/password-reset', passwordResetRouter);
  app.use('/', jwksRouter);

  // Protected routes (auth required)
  app.use('/', profileRouter);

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
  logger.error('Failed to start identity service', { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});
