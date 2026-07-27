## 1. Database Schema & DDL

- [x] 1.1 Add `event_outbox` table DDL to each producing service's schema (identity, workspace, board, task) in `docker/postgres/init.sql`
- [x] 1.2 Add `notifications` and `notification_prefs` table DDL to the `notification` schema in `docker/postgres/init.sql`

## 2. Shared Outbox Library

- [x] 2.1 Create `packages/shared/src/outbox.ts` — `appendToOutbox(pool, eventType, payload)` function that inserts into `event_outbox` in the same transaction
- [x] 2.2 Create `packages/shared/src/outbox-consumer.ts` — `pollOutbox(pool, consumerName, handler)` function that polls unpublished rows, invokes handler, and marks as processed

## 3. Notification Service — Event Consumers

- [x] 3.1 Create `services/notification/src/consumers/task-assigned.ts` — handles `task.assigned` events, creates notification for assignee
- [x] 3.2 Create `services/notification/src/consumers/task-commented.ts` — handles `task.commented` events, creates notifications for mentioned users
- [x] 3.3 Create `services/notification/src/consumers/task-due-soon.ts` — handles `task.due_soon` events, creates notifications for assignees
- [x] 3.4 Create `services/notification/src/consumers/workspace-invite.ts` — handles `workspace.invite_sent` events, creates notification for invited user

## 4. Notification Service — Database Layer

- [x] 4.1 Create `services/notification/src/db.ts` — PostgreSQL connection pool for notification schema
- [x] 4.2 Create `services/notification/src/notifications.ts` — CRUD operations: `createNotification`, `listNotifications`, `markRead`
- [x] 4.3 Create `services/notification/src/preferences.ts` — `getPreferences`, `updatePreferences` with defaults

## 5. Notification Service — API Routes

- [x] 5.1 Create `services/notification/src/routes/notifications.ts` — `GET /` (list), `PATCH /:id/read` (mark read)
- [x] 5.2 Create `services/notification/src/routes/preferences.ts` — `GET /` (get), `PATCH /` (update)
- [x] 5.3 Mount routes and start outbox pollers in `services/notification/src/index.ts`

## 6. Event Publishing Integration

- [x] 6.1 Add outbox insert calls to Identity Service for `user.registered` events
- [x] 6.2 Add outbox insert calls to Workspace Service for `workspace.invite_sent` events
- [x] 6.3 Add outbox insert calls to Board Service for `board.deleted` events
- [x] 6.4 Add outbox insert calls to Task Service for `task.assigned`, `task.status_changed`, `task.commented`, `task.due_soon` events

## 7. Infrastructure

- [x] 7.1 Update `docker-compose.yml` to add `notification` service container with health check
- [x] 7.2 Update nginx config to route `/api/notifications` to the notification service

## 8. Tests

- [x] 8.1 Create `services/notification/src/__tests__/notifications.test.ts` — notification CRUD tests
- [x] 8.2 Create `services/notification/src/__tests__/preferences.test.ts` — preference read/write tests
- [x] 8.3 Create `packages/shared/src/__tests__/outbox.test.ts` — outbox insert and poll tests

## 9. Integration Verification

- [x] 9.1 Verify DDL applied: `event_outbox`, `notifications`, `notification_prefs` tables exist
- [x] 9.2 End-to-end test: produce task.assigned event → poll outbox → verify notification created → mark read
