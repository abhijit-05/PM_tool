## Why

TaskFlow currently publishes domain events (`task.assigned`, `task.commented`, `workspace.invite_sent`) but no service consumes them. Users have no in-app notification feed and no email alerts. This capability wires up the Notification Service to consume those events, stores notifications, and exposes a read/write API so the frontend can display a notification bell and mark items read.

## What Changes

- **New**: Notification Service consumes domain events via the async messaging infrastructure (ADR-004) and persists notifications in a `notifications` table.
- **New**: `GET /api/notifications` — list current user's notifications (newest first, paginated).
- **New**: `PATCH /api/notifications/:id/read` — mark a notification as read.
- **New**: `GET /api/notifications/preferences` — retrieve per-user email/notification preferences.
- **New**: `PATCH /api/notifications/preferences` — update preferences (opt out of email per event type).
- **New**: DDL for `notifications` and `notification_prefs` tables in the notification schema.
- **Modified**: Event consumers for `task.assigned`, `task.commented`, `task.due_soon`, `workspace.invite_sent` are added to the Notification Service.
- **Modified**: Email sending stub for assignment, mention, and invitation notifications (respects user preference).

## Capabilities

### New Capabilities

- `notification-feed`: In-app notification CRUD, read state management, preference storage, and event-driven notification creation for assignments, comments/mentions, due-date alerts, and workspace invitations.

### Modified Capabilities

_(none — this is purely additive; no existing spec requirements change)_

## Impact

- **Code**: New `services/notification/` service with routes, event handlers, and email stub.
- **API**: New notification endpoints under `/api/notifications`.
- **Infrastructure**: Docker Compose adds a `notification` service container. nginx routes `/api/notifications` to it.
- **Database**: New `notification` schema with `notifications` and `notification_prefs` tables.
- **Events**: Notification Service subscribes to `task.assigned`, `task.commented`, `task.due_soon`, `workspace.invite_sent` via the messaging infrastructure.
