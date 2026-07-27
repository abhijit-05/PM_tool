## Context

CAP-4 established tasks as the core work-tracking unit. CAP-5 adds discussion threads (comments) and an immutable activity feed within the same Task Service — additive schema and endpoints, no changes to existing task routes beyond adding activity log hooks.

**Current state:**
- Task Service has task CRUD, assignment, labels, status transitions (CAP-4)
- No comment or activity log tables exist
- Task operations (create, move, assign) do not yet append activity log entries

**Constraints:**
- ADR-003: Task Service owns its own `task` schema; comments and activity_log are within the same schema
- Activity log is append-only (NFR-6): no update or delete endpoints
- Comments can only be edited/deleted by their author

## Goals / Non-Goals

**Goals:**
- Comment CRUD (add, edit, delete own comment) scoped to task access
- @mention parsing in comment bodies for event payload
- `task.commented` event publishing with parsed mentions
- Immutable activity log with append-only API
- Activity log entries auto-created on task create, status change, assignment, comment, due date change

**Non-Goals:**
- Notification delivery for mentions (CAP-6)
- Comment threading/nesting (flat comments only)
- Rich text formatting in comments
- Activity log querying by actor or event type (basic listing only)

## Decisions

### 1. Activity log creation strategy

**Decision:** Activity log entries are created synchronously within the same database transaction as the triggering operation (e.g., task creation, status change). This ensures consistency — if the operation succeeds, the activity entry exists.

**Why:** Eventual consistency for activity logs would mean the audit trail could miss entries if the event consumer fails. Since both tables are in the same schema and service, a transaction is straightforward.

**Alternative considered:** Event-driven activity log creation via `task.status_changed` events — rejected because it adds latency and a failure mode for the audit trail.

### 2. Comment ownership enforcement

**Decision:** Edit/delete operations on comments check `author_id = current_user_id` in the SQL WHERE clause, returning 404 if not found (not 403, to avoid leaking existence).

**Why:** Consistent with the task retrieval pattern (404 for unauthorized access). Prevents information leakage about who commented.

### 3. @mention parsing

**Decision:** Simple regex parsing of `@username` patterns in comment bodies. Mentions are validated against workspace membership before inclusion in the event payload.

**Why:** The decomposition specifies mention parsing for Notification Service integration. Simple regex is sufficient for v1; a more sophisticated NLP approach is unnecessary.

## Risks / Trade-offs

- **[Risk] Activity log volume** → Every task operation creates an entry. Acceptable for pilot scale; can be partitioned/archived later.
- **[Risk] Comment edit/delete race conditions** → Two users editing the same comment simultaneously. Last write wins; acceptable for v1.
- **[Trade-off] Flat comments only** → No threading. Simpler to implement and display; can be extended later.
