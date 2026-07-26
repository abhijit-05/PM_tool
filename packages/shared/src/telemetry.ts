/**
 * OpenTelemetry bootstrap module.
 * Initializes tracer provider with OTLP exporter for each service.
 * Configured to export to a configurable OTLP endpoint (defaults to localhost:4318).
 */

import { NodeSDK } from '@opentelemetry/sdk-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

let sdk: NodeSDK | null = null;

/**
 * Initialize OpenTelemetry for a service.
 * Must be called before any other imports that use the OTel API.
 *
 * @param serviceName - The name of the service (used in traces)
 * @param otlpEndpoint - OTLP exporter endpoint URL (default: http://localhost:4318)
 */
export function initTelemetry(serviceName: string, otlpEndpoint?: string): void {
  const endpoint = otlpEndpoint || process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318';

  const resource = new Resource({
    [ATTR_SERVICE_NAME]: serviceName,
  });

  const traceExporter = new OTLPTraceExporter({
    url: `${endpoint}/v1/traces`,
  });

  sdk = new NodeSDK({
    resource,
    traceExporter,
  });

  sdk.start();

  // Graceful shutdown
  process.on('SIGTERM', () => {
    sdk
      ?.shutdown()
      .then(() => {
        process.exit(0);
      })
      .catch((error) => {
        console.error('Error shutting down OpenTelemetry', error);
        process.exit(1);
      });
  });
}

/**
 * Shut down OpenTelemetry SDK gracefully.
 */
export async function shutdownTelemetry(): Promise<void> {
  if (sdk) {
    await sdk.shutdown();
    sdk = null;
  }
}
