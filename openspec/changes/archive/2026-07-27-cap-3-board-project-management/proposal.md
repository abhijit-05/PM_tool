## Why

Workspace members need a way to organize tasks into project boards with configurable status columns — the Kanban containers that hold tasks. Without boards, there is no structure within which tasks can be created, assigned, or moved through a workflow (CAP-4 depends on this).

## What Changes

- Board Service gains CRUD endpoints for boards and columns, scoped to workspace membership
- Boards are created with a default column set (Backlog, In Progress, Done)
- Column order, naming, and structure can be managed per board
- Column deletion is protected if tasks still reference it
- Board archival hides boards from default listing; soft-delete publishes `board.deleted` event
- JWT public key loading added to Board Service (matching CAP-2 pattern)
- `board` schema DDL applied: `boards` and `columns` tables
- nginx routing for `/api/boards/` already configured (CAP-0); workspace-scoped routes (`/api/workspaces/{wsId}/boards`) need nginx update to also route through board service

## Capabilities

### New Capabilities

- `board-project-management`: Board CRUD, column management, workspace-scoped board listing, archive/delete with event publishing

### Modified Capabilities

(none — no existing spec-level behavior changes)

## Impact

- **Code:** `services/board/` — new routes, database pool, DB init, shared JWT middleware integration
- **Database:** `board.boards` and `board.columns` tables added to `docker/postgres/init.sql`
- **Gateway:** nginx needs an additional location block for `/api/workspaces/{wsId}/boards` routing through board service (since the decomposition specifies workspace-scoped board creation/listing URLs)
- **Shared:** Board Service imports `@taskflow/shared` auth middleware, password, JWT utilities (already a dependency)
- **Cross-service:** Board Service must verify workspace membership via Workspace Service API call (or cached projection) before returning data — the membership check contract was finalized in CAP-2's design
- **Dependencies:** Requires CAP-2 (authenticated users, workspace membership checks)
