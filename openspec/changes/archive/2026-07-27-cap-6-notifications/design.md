## Context

TaskFlow publishes domain events (`task.assigned`, `task.commented`, `task.due_soon`, `workspace.invite_sent`) from existing services, but no consumer exists. Users need an in-app notification feed and optional email alerts. The Notification Service is the first event consumer — it must subscribe to those events, persist notifications, and expose a CRUD API for the frontend.

Per ADR-004 (amended by ADR-008), the pilot uses a **PostgreSQL transactional outbox with a poller** — not Azure Service Bus. Events are written to an `event_outbox` table in the producing service's DB in the same transaction as the state change. A poller reads unpublished rows and delivers them. Notification Service subscribes by polling the outbox and processing events relevant to it.

The notification service is the first consumer, so it also validates the outbox pattern end-to-end: poll → process → mark published.

## Goals / Non-Goals

**Goals:**
- Consume `task.assigned`, `task.commented`, `task.due_soon`, `workspace.invite_sent` events from the outbox.
- Persist notifications in a `notifications` table (per-user, with read state).
- Expose `GET /notifications`, `PATCH /notifications/:id/read` API.
- Store per-user preferences (`notification_prefs`) for email opt-out per event type.
- Stub email sending (log only) for assignment, mention, and invitation notifications.
- Use the existing health endpoint and structured logging conventions from CAP-0.

**Non-Goals:**
- Real email delivery (stub only for pilot — FR-6.3 placeholder).
- Push notifications to mobile/web (out of scope for pilot).
- Dead-letter queue management UI.
- Notification grouping or batching.
- Real-time WebSocket push to frontend (frontend polls GET endpoint).

## Decisions

### D1: Outbox poller lives in Notification Service

**Decision:** The Notification Service runs its own poller that reads from the outbox tables in other services' databases.

**Rationale:** Each service owns its own outbox table (written in the same transaction as state changes). The Notification Service connects to each producing service's database to poll — this keeps the outbox per-service (ADR-003 isolation) without requiring a centralized broker for the pilot.

**Alternatives considered:**
- Shared outbox in a central DB: violates database-per-service isolation (ADR-003).
- Event Bus / Service Bus: rejected per ADR-008 amendment for pilot.

### D2: Notifications are per-user, created synchronously from event processing

**Decision:** When the poller processes an event (e.g., `task.assigned`), it immediately inserts a row into `notifications` for the relevant user(s). This happens in the Notification Service's own DB transaction.

**Rationale:** Simpler than batching; the pilot scale doesn't require batching. The poller interval controls latency.

### D3: Preferences default to email-enabled

**Decision:** `notification_prefs` rows are created lazily (on first read/update) with defaults: email enabled for all event types.

**Rationale:** Avoids an upsert migration on user registration. The GET preferences endpoint returns defaults for any missing rows.

### D4: No consumer-side idempotency for pilot

**Decision:** The poller marks events as processed after successful handling. On redelivery (if poller crashes mid-processing), duplicate notifications may appear.

**Rationale:** Acceptable for pilot. Production would need idempotency keys (event ID + user ID unique constraint).

## Risks / Trade-offs

- **[Latency]** Polling introduces delay proportional to poll interval. → Mitigation: Use a short interval (5 seconds) for pilot. Production would use Service Bus push.
- **[Cross-service DB access]** Notification Service connects to other services' databases to poll their outbox tables. → Mitigation: Read-only access, limited to outbox tables. Connection strings stored as environment variables.
- **[Duplicate notifications]** No idempotency guarantee on redelivery. → Mitigation: Acceptable for pilot. Add unique constraint on (event_id, user_id) in production.
- **[Email stub]** No real email delivery. → Mitigation: Log email content to structured logger; production replaces with SMTP/API call.
