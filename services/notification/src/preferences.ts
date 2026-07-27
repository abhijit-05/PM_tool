/**
 * Notification preferences management.
 */
import { getPool } from './db.js';

const DEFAULT_EMAIL_PREFS: Record<string, boolean> = {
  'task.assigned': true,
  'task.commented': true,
  'task.due_soon': true,
  'workspace.invite_sent': true,
};

export interface NotificationPrefs {
  id: string;
  userId: string;
  emailEnabled: Record<string, boolean>;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Get preferences for a user. Returns defaults if no row exists.
 */
export async function getPreferences(userId: string): Promise<NotificationPrefs> {
  const pool = getPool();
  const result = await pool.query(
    `SELECT id, user_id, email_enabled, created_at, updated_at
     FROM notification_prefs
     WHERE user_id = $1`,
    [userId],
  );

  if (result.rows.length === 0) {
    return {
      id: '',
      userId,
      emailEnabled: { ...DEFAULT_EMAIL_PREFS },
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  const row = result.rows[0];
  return {
    id: row.id,
    userId: row.user_id,
    emailEnabled: typeof row.email_enabled === 'string' ? JSON.parse(row.email_enabled) : row.email_enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Update preferences for a user. Creates the row if it doesn't exist.
 */
export async function updatePreferences(
  userId: string,
  emailEnabled: Record<string, boolean>,
): Promise<NotificationPrefs> {
  const pool = getPool();

  // Upsert
  const result = await pool.query(
    `INSERT INTO notification_prefs (user_id, email_enabled)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET email_enabled = $2, updated_at = NOW()
     RETURNING id, user_id, email_enabled, created_at, updated_at`,
    [userId, JSON.stringify(emailEnabled)],
  );

  const row = result.rows[0];
  return {
    id: row.id,
    userId: row.user_id,
    emailEnabled: typeof row.email_enabled === 'string' ? JSON.parse(row.email_enabled) : row.email_enabled,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Check if email is enabled for a given event type (default: true).
 */
export async function isEmailEnabled(userId: string, eventType: string): Promise<boolean> {
  const prefs = await getPreferences(userId);
  return prefs.emailEnabled[eventType] ?? true;
}
