import { Pool } from 'pg';
import { getDatabaseUrl } from '@taskflow/shared';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString: getDatabaseUrl('search'),
      application_name: 'search-service',
    });
  }
  return pool;
}
