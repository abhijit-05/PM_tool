/**
 * Transactional outbox publisher (ADR-004, ADR-008 pilot amendment).
 * Writes events to an outbox table in the same DB transaction as the state change.
 */

import type { Pool } from 'pg';

export interface OutboxEvent {
  eventType: string;
  payload: Record<string, unknown>;
}

/**
 * Append an event to the outbox table.
 * Must be called within an existing transaction (pass the client, not the pool).
 */
export async function appendToOutbox(
  clientOrPool: Pool | { query: (text: string, params?: unknown[]) => Promise<unknown> },
  event: OutboxEvent,
): Promise<void> {
  await clientOrPool.query(
    `INSERT INTO event_outbox (event_type, payload_json) VALUES ($1, $2)`,
    [event.eventType, JSON.stringify(event.payload)],
  );
}
