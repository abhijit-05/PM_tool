/**
 * Database connection module for Identity Service.
 * Uses pg Pool with schema-isolated connections.
 */

import { Pool, type PoolConfig } from 'pg';
import { loadConfig } from '@taskflow/shared';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    const config = loadConfig('identity', 3001);
    const connectionString = `postgresql://${config.postgresUser}:${config.postgresPassword}@${config.postgresHost}:${config.postgresPort}/${config.postgresDatabase}`;
    const poolConfig: PoolConfig = {
      connectionString,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };
    pool = new Pool(poolConfig);

    // Set search_path to identity schema on every new connection
    pool.on('connect', (client) => {
      client.query('SET search_path TO identity');
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
