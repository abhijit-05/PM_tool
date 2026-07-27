/**
 * Outbox consumer / poller.
 * Polls unpublished events from a service's outbox table and invokes handlers.
 * Marks events as processed after successful handling.
 */

import type { Pool } from 'pg';

export interface OutboxHandler {
  (eventType: string, payload: Record<string, unknown>): Promise<void>;
}

export interface PollerOptions {
  /** Poll interval in milliseconds (default: 5000) */
  pollIntervalMs?: number;
  /** Maximum events to fetch per poll (default: 50) */
  batchSize?: number;
  /** Maximum retries before giving up (default: 3) */
  maxRetries?: number;
}

/**
 * Start polling the outbox table for unpublished events.
 * Returns a stop function to halt polling.
 */
export function startOutboxPoller(
  pool: Pool,
  serviceName: string,
  handler: OutboxHandler,
  options: PollerOptions = {},
): () => void {
  const { pollIntervalMs = 5000, batchSize = 50, maxRetries = 3 } = options;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  async function poll(): Promise<void> {
    if (stopped) return;

    try {
      // Fetch unpublished events in order
      const result = await pool.query(
        `SELECT id, event_type, payload_json FROM event_outbox
         WHERE NOT published
         ORDER BY created_at ASC
         LIMIT $1
         FOR UPDATE SKIP LOCKED`,
        [batchSize],
      );

      for (const row of result.rows) {
        try {
          await handler(row.event_type, typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json);
          await pool.query(
            `UPDATE event_outbox SET published = TRUE, published_at = NOW() WHERE id = $1`,
            [row.id],
          );
        } catch (err) {
          console.error(`[${serviceName}] Failed to process outbox event ${row.id} (${row.event_type}):`, err);
          // Event stays unpublished — will be retried on next poll
          // In production, implement retry count and dead-lettering
        }
      }
    } catch (err) {
      console.error(`[${serviceName}] Outbox poll error:`, err);
    }

    if (!stopped) {
      timer = setTimeout(poll, pollIntervalMs);
    }
  }

  // Start first poll after a short delay
  timer = setTimeout(poll, 1000);

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
