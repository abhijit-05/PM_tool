/**
 * Activity log helper.
 * Appends immutable activity entries for task operations.
 */

import { getPool } from './db.js';

export interface ActivityEntry {
  taskId: string;
  actorId: string;
  eventType: string;
  payload: Record<string, any>;
}

export async function appendActivity(entry: ActivityEntry): Promise<void> {
  const pool = getPool();
  await pool.query(
    `INSERT INTO activity_log (task_id, actor_id, event_type, payload_json)
     VALUES ($1, $2, $3, $4)`,
    [entry.taskId, entry.actorId, entry.eventType, JSON.stringify(entry.payload)]
  );
}
