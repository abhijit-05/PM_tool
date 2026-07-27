## Context

CAP-3 established boards and columns. CAP-4 builds on them by introducing tasks — the core work-tracking units that live inside columns on a board.

**Current state:**
- Task Service: `services/task/src/index.ts` — health endpoint only
- Task schema tables: defined in TDD §4 but DDL not yet applied to `init.sql` (the `task` schema exists but tables do not)
- nginx: `/api/tasks/` location block routes to task service (CAP-0); board-scoped routes (`/api/boards/{boardId}/tasks`) need routing through task service

**Constraints:**
- ADR-001: Task Service is an independent microservice; no direct cross-service DB joins
- ADR-003: Task Service owns its own `task` schema; must not query board or workspace schemas directly
- Cross-service membership checks: Task Service must verify board membership before returning data — via Board Service API (which chains to Workspace Service)
- Event consumption: Task Service consumes `board.deleted` to cascade soft-delete tasks

## Goals / Non-Goals

**Goals:**
- Task CRUD scoped to board membership (create, list by board, get, update, soft-delete)
- Task assignment management (add/remove assignees)
- Status transitions (column moves) with event publishing
- Label CRUD (workspace-scoped) and task-label association
- `board.deleted` event consumer for cascade soft-delete
- JWT public key loading from disk
- DDL for tasks, task_assignees, labels, task_labels tables

**Non-Goals:**
- Comments and activity log (CAP-5)
- `task.due_soon` scheduled check (deferred — requires a scheduler/cron mechanism)
- Task drag-and-drop ordering within a column
- File attachments on tasks
- Task templates or bulk operations

## Decisions

### 1. Board membership verification strategy

**Decision:** Task Service calls Board Service's `GET /boards/:id` endpoint (which internally verifies workspace membership) to determine if the user has access.

**Why:** ADR-003 prohibits direct cross-service DB queries. Board Service already validates workspace membership when serving board data, so Task Service can rely on Board Service's access control. This creates a chain: Task Service → Board Service → Workspace Service.

**Alternative considered:** Direct membership lookup to Workspace Service — rejected because it bypasses Board Service's ownership check and would require Task Service to know workspace IDs, which are not directly stored on tasks.

### 2. Label ownership

**Decision:** Labels are workspace-scoped (owned by a workspace, not a board). A label created in a workspace can be applied to any task in any board within that workspace.

**Why:** The decomposition specifies `POST /api/workspaces/{wsId}/labels` as the label creation endpoint, and labels have `workspace_id` in the data model. This allows consistent labeling across boards.

### 3. Event consumption pattern

**Decision:** Task Service subscribes to `board.deleted` events via structured JSON logging (matching the event publishing pattern from CAP-1/CAP-2). The consumer reads the event and soft-deletes all tasks belonging to the deleted board.

**Why:** The pilot deployment uses PostgreSQL outbox with poller (ADR-004 amendment), but the actual outbox implementation is deferred. For now, events are published as structured JSON logs and consumed by polling or log-based mechanisms.

## Risks / Trade-offs

- **[Risk] Membership check chain latency** → Each task request requires a call to Board Service, which calls Workspace Service. Acceptable at pilot scale; can be optimized with caching later.
- **[Risk] Event ordering** → If `board.deleted` event is processed before all task operations on that board complete, operations may fail. Mitigated by soft-delete (tasks remain queryable during transition).
- **[Trade-off] No task ordering within columns** → Tasks are listed by creation date, not manual order. Acceptable for v1.
