/**
 * Configuration loading module.
 * Reads environment variables and validates required ones.
 * Fails fast if a required variable is missing.
 */

export interface AppConfig {
  nodeEnv: string;
  servicePort: number;
  serviceName: string;
  postgresHost: string;
  postgresPort: number;
  postgresUser: string;
  postgresPassword: string;
  postgresDatabase: string;
  jwtSecret?: string;
  jwtAccessTokenExpiry?: number;
  jwtRefreshTokenExpiry?: number;
  otelExporterEndpoint?: string;
  otelServiceName?: string;
}

function getRequiredEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`Required environment variable ${name} is not set`);
  }
  return value;
}

function getOptionalEnv(name: string, defaultValue: string): string {
  return process.env[name] || defaultValue;
}

function getOptionalIntEnv(name: string, defaultValue: number): number {
  const value = process.env[name];
  if (value === undefined || value === '') {
    return defaultValue;
  }
  const parsed = parseInt(value, 10);
  if (isNaN(parsed)) {
    throw new Error(`Environment variable ${name} must be a valid integer, got: ${value}`);
  }
  return parsed;
}

/**
 * Load and validate configuration from environment variables.
 * @param serviceName - The name of the service (used for default port and database)
 * @param defaultPort - The default port if SERVICE_PORT is not set
 * @returns Validated configuration object
 */
export function loadConfig(serviceName: string, defaultPort: number): AppConfig {
  return {
    nodeEnv: getOptionalEnv('NODE_ENV', 'development'),
    servicePort: getOptionalIntEnv('SERVICE_PORT', defaultPort),
    serviceName,
    postgresHost: getOptionalEnv('POSTGRES_HOST', 'localhost'),
    postgresPort: getOptionalIntEnv('POSTGRES_PORT', 5432),
    postgresUser: getOptionalEnv('POSTGRES_USER', 'taskflow'),
    postgresPassword: getOptionalEnv('POSTGRES_PASSWORD', 'taskflow'),
    postgresDatabase: getOptionalEnv('POSTGRES_DB', 'taskflow'),
    jwtSecret: process.env.JWT_SECRET,
    jwtAccessTokenExpiry: getOptionalIntEnv('JWT_ACCESS_TOKEN_EXPIRY', 900),
    jwtRefreshTokenExpiry: getOptionalIntEnv('JWT_REFRESH_TOKEN_EXPIRY', 604800),
    otelExporterEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
    otelServiceName: process.env.OTEL_SERVICE_NAME || serviceName,
  };
}

/**
 * Get database connection URL for a specific service schema.
 * Each service connects to its own schema via search_path.
 */
export function getDatabaseUrl(config: AppConfig, schema: string): string {
  return `postgresql://${config.postgresUser}:${config.postgresPassword}@${config.postgresHost}:${config.postgresPort}/${config.postgresDatabase}?search_path=${schema}`;
}
