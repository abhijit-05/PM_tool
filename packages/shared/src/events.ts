/**
 * Transport-agnostic event publisher and subscriber interfaces.
 * No concrete transport implementation — that belongs to the first capability
 * that publishes an event (per ADR-004, ADR-008).
 */

/**
 * Publishes domain events to a topic.
 * Implementations must provide at-least-once delivery semantics.
 */
export interface EventPublisher {
  /**
   * Publish an event to a topic.
   * @param topic - The event topic (e.g., 'user.registered', 'task.assigned')
   * @param event - The event payload
   */
  publish<T>(topic: string, event: T): Promise<void>;
}

/**
 * Subscribes to domain events from a topic.
 * Implementations must handle at-least-once delivery (consumers must be idempotent).
 */
export interface EventSubscriber {
  /**
   * Subscribe to events on a topic.
   * @param topic - The event topic to subscribe to
   * @param handler - Async handler that processes the event
   */
  subscribe<T>(topic: string, handler: (event: T) => Promise<void>): Promise<void>;
}

/**
 * Common event envelope wrapping all domain events.
 */
export interface EventEnvelope<T = unknown> {
  /** Unique event ID for idempotency */
  eventId: string;
  /** Event topic */
  topic: string;
  /** ISO 8601 timestamp */
  timestamp: string;
  /** Correlation ID for distributed tracing */
  correlationId?: string;
  /** The event payload */
  payload: T;
}

/**
 * Well-known event topics used across TaskFlow services.
 */
export const EventTopics = {
  USER_REGISTERED: 'user.registered',
  USER_VERIFIED: 'user.verified',
  WORKSPACE_MEMBER_ADDED: 'workspace.member_added',
  WORKSPACE_INVITE_SENT: 'workspace.invite_sent',
  WORKSPACE_DELETED: 'workspace.deleted',
  BOARD_CREATED: 'board.created',
  BOARD_DELETED: 'board.deleted',
  TASK_ASSIGNED: 'task.assigned',
  TASK_COMMENTED: 'task.commented',
  TASK_STATUS_CHANGED: 'task.status_changed',
  TASK_DUE_SOON: 'task.due_soon',
} as const;
