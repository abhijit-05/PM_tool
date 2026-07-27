## Why

Tasks need discussion threads and an audit trail. Without comments, team members must use external channels to discuss task details. Without an activity log, there is no record of who did what and when — critical for accountability and debugging.

## What Changes

- Task Service gains comment CRUD endpoints (add, edit, delete own comment)
- Task Service gains activity log endpoint (append-only, immutable)
- @mention parsing in comments for Notification Service integration
- DDL for `comments` and `activity_log` tables in `task` schema
- `task.commented` event publishing with parsed mentions
- Activity log entries automatically appended on task creation, status change, assignment, comment, and due date change

## Capabilities

### New Capabilities

- `comments-activity-log`: Comment CRUD, @mention parsing, immutable activity log, event publishing

### Modified Capabilities

(none — CAP-4 task routes gain activity log entries but spec-level behavior is unchanged)

## Impact

- **Code:** `services/task/` — new routes for comments and activity, DDL additions
- **Database:** `task.comments` and `task.activity_log` tables added to `docker/postgres/init.sql`
- **Events:** `task.commented` published with parsed `@mentions` payload
- **Cross-service:** Activity log entries created in response to task operations (requires hooks in existing task routes)
- **Dependencies:** Requires CAP-4 (comments attach to tasks)
