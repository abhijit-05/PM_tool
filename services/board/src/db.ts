/**
 * Database connection module for Board Service.
 */

import { Pool, type PoolConfig } from 'pg';
import { loadConfig } from '@taskflow/shared';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    const config = loadConfig('board', 3003);
    const connectionString = `postgresql://${config.postgresUser}:${config.postgresPassword}@${config.postgresHost}:${config.postgresPort}/${config.postgresDatabase}`;
    const poolConfig: PoolConfig = {
      connectionString,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };
    pool = new Pool(poolConfig);

    pool.on('connect', (client) => {
      client.query('SET search_path TO board');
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
