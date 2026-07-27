/**
 * Notification CRUD operations.
 */
import { getPool } from './db.js';

export interface Notification {
  id: string;
  userId: string;
  eventType: string;
  title: string;
  body: string | null;
  metadata: Record<string, unknown>;
  readAt: Date | null;
  createdAt: Date;
}

export interface CreateNotificationInput {
  userId: string;
  eventType: string;
  title: string;
  body?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Create a notification for a user.
 */
export async function createNotification(input: CreateNotificationInput): Promise<Notification> {
  const pool = getPool();
  const result = await pool.query(
    `INSERT INTO notifications (user_id, event_type, title, body, metadata_json)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, user_id, event_type, title, body, metadata_json, read_at, created_at`,
    [input.userId, input.eventType, input.title, input.body ?? null, JSON.stringify(input.metadata ?? {})],
  );
  const row = result.rows[0];
  return {
    id: row.id,
    userId: row.user_id,
    eventType: row.event_type,
    title: row.title,
    body: row.body,
    metadata: typeof row.metadata_json === 'string' ? JSON.parse(row.metadata_json) : row.metadata_json,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

/**
 * List notifications for a user, newest first.
 */
export async function listNotifications(userId: string, limit = 50): Promise<Notification[]> {
  const pool = getPool();
  const result = await pool.query(
    `SELECT id, user_id, event_type, title, body, metadata_json, read_at, created_at
     FROM notifications
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, limit],
  );
  return result.rows.map((row: any) => ({
    id: row.id,
    userId: row.user_id,
    eventType: row.event_type,
    title: row.title,
    body: row.body,
    metadata: typeof row.metadata_json === 'string' ? JSON.parse(row.metadata_json) : row.metadata_json,
    readAt: row.read_at,
    createdAt: row.created_at,
  }));
}

/**
 * Mark a notification as read.
 */
export async function markNotificationRead(notificationId: string, userId: string): Promise<boolean> {
  const pool = getPool();
  const result = await pool.query(
    `UPDATE notifications SET read_at = NOW()
     WHERE id = $1 AND user_id = $2 AND read_at IS NULL
     RETURNING id`,
    [notificationId, userId],
  );
  return result.rows.length > 0;
}
