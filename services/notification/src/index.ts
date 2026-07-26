import express from 'express';
import { loadConfig, createLogger, initTelemetry } from '@taskflow/shared';

const config = loadConfig('notification', 3005);
initTelemetry(config.serviceName, config.otelExporterEndpoint);
const logger = createLogger(config.serviceName);

const app = express();
app.use(express.json());

// Health endpoint (unauthenticated)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: config.serviceName });
});

app.listen(config.servicePort, () => {
  logger.info(`${config.serviceName} listening on port ${config.servicePort}`);
});
