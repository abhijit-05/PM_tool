## Why

Boards need tasks — the core work-tracking units. Without tasks, boards are empty containers with no purpose. CAP-4 implements task CRUD, assignment, status transitions, and label management, building on the board structure from CAP-3.

## What Changes

- Task Service gains CRUD endpoints for tasks, assignment management, and label operations
- Tasks are scoped to boards and columns (boards own columns, tasks live in columns)
- Task assignment publishes `task.assigned` events per new assignee
- Status transitions (column moves) publish `task.status_changed` events
- Labels are workspace-scoped resources that can be applied to tasks
- DDL for `tasks`, `task_assignees`, `labels`, `task_labels` tables
- `board.deleted` event consumer: soft-deletes tasks belonging to a deleted board

## Capabilities

### New Capabilities

- `task-management`: Task CRUD, assignment, status transitions, label management, event publishing

### Modified Capabilities

(none)

## Impact

- **Code:** `services/task/` — new routes, database pool, DB init, shared JWT middleware integration
- **Database:** `task.tasks`, `task.task_assignees`, `task.labels`, `task.task_labels` tables added to `docker/postgres/init.sql`
- **Gateway:** nginx already routes `/api/tasks/` to task service; workspace-scoped routes (`/api/boards/{boardId}/tasks`) need routing through task service
- **Cross-service:** Task Service must verify board membership (via Board Service → Workspace Service chain) before returning data
- **Events:** Consumes `board.deleted` from Board Service; publishes `task.assigned`, `task.status_changed`
- **Dependencies:** Requires CAP-3 (boards exist, tasks live in board columns)
