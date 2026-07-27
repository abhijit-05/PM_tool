## Context

CAP-2 established workspace membership — the tenancy boundary. CAP-3 builds on it by introducing the Board Service as the owner of boards and columns, the structural containers that hold tasks.

The Board Service already exists as a scaffolded Docker container with a health endpoint (CAP-0). This capability adds the domain logic: board CRUD, column management, workspace-scoped listing, archive/delete with event publishing.

**Current state:**
- Board Service: `services/board/src/index.ts` — health endpoint only, no routes, no DB pool, no auth middleware
- Board schema and tables: defined in TDD §4 but DDL not yet applied to `init.sql` (the `board` schema exists but the `boards` and `columns` tables do not)
- nginx: `/api/boards/` location block routes to board service (CAP-0); workspace-scoped routes (`/api/workspaces/{wsId}/boards`) need routing through board service too
- JWT public key loading pattern established in workspace service (CAP-2)

**Constraints:**
- ADR-001: Board Service is an independent microservice; no direct cross-service DB joins
- ADR-003: Board Service owns its own `board` schema; must not query workspace or identity schemas
- ADR-005: Self-issued JWT; Board Service validates tokens independently using the shared public key
- Cross-service membership checks: Board Service must verify workspace membership before returning data — either via Workspace Service API call or locally cached projection

## Goals / Non-Goals

**Goals:**
- Board CRUD scoped to workspace membership (list, create, get, update, archive, soft-delete)
- Column management per board (add, rename, reorder, remove with task-reassignment guard)
- Default columns created with each board (Backlog, In Progress, Done)
- Archive boards (hidden from default listing) and soft-delete with `board.deleted` event
- JWT public key loading from disk (matching CAP-2 pattern)
- DDL for `boards` and `columns` tables

**Non-Goals:**
- Task CRUD or assignment (CAP-4)
- Board permissions beyond membership (no per-board roles in this capability)
- Board templates or duplication
- Multi-board views or cross-workspace board listing
- Real-time collaboration or WebSocket events
- Drag-and-drop column reordering API (frontend concern; columns have a `position` field)

## Decisions

### 1. Membership check strategy: Workspace Service API call

**Decision:** Board Service calls Workspace Service's `GET /workspaces/:id/members/:userId` endpoint to verify membership before returning data.

**Why:** ADR-003 prohibits direct cross-service DB queries. Caching membership in-process is possible but adds staleness complexity; a direct API call is strongly consistent and simpler for v1. The membership check is called on every request (not cached), which is acceptable under pilot-scale traffic.

**Alternatives considered:**
1. Local membership cache via `workspace.member_added` events — rejected for v1: eventual consistency means a user could see a board after being removed from a workspace until the cache expires. Adds complexity not justified by pilot-scale traffic.
2. Embedding workspace membership in JWT claims — rejected: tokens are short-lived but membership changes are not tied to token refresh; a removed member's token remains valid until expiry.

### 2. Column deletion guard

**Decision:** Reject column deletion if any tasks reference the column (column has tasks → cannot delete).

**Why:** The decomposition specifies this constraint. Tasks must be reassigned to another column before the source column can be deleted. This is validated at the database level via foreign key constraint and at the API level with a clear error message.

### 3. Board archival vs soft-delete

**Decision:** Two separate operations: archive (hide from listing, still accessible) and soft-delete (set `deleted_at`, publish event, not accessible).

**Why:** The decomposition specifies both behaviors. Archival is a presentation concern (hide from default board lists); soft-delete is a data lifecycle concern (cascade dependent data, publish event). They serve different user intents.

### 4. Board route mounting for workspace-scoped URLs

**Decision:** Add a second nginx location block for `/api/workspaces/` that routes through board service for workspace-scoped board endpoints, OR mount board routes under workspace-scoped paths within the board service itself.

**Chosen approach:** Add a location block in nginx: `/api/workspaces/{wsId}/boards` routes to board service as `/workspaces/:wsId/boards`. The board service handles both workspace-scoped (`/workspaces/:wsId/boards`, `/workspaces/:wsId/boards/:boardId`) and board-scoped (`/boards/:id`, `/boards/:id/columns`) routes.

**Why:** The decomposition specifies `POST /api/workspaces/{wsId}/boards` and `GET /api/workspaces/{wsId}/boards` as the primary creation/listing endpoints, plus `GET /api/boards/{id}` for direct board access. This requires the board service to handle both URL patterns.

**nginx update needed:**
- Add `location /api/workspaces/` that splits: board-scoped sub-paths go to board service, other sub-paths go to workspace service. This is complex with nginx location matching.
- **Simpler alternative chosen:** Add a location block `location ~ ^/api/workspaces/[^/]+/boards` that proxies to board service. Keep existing `/api/workspaces/` block for workspace CRUD.

## Risks / Trade-offs

- **[Risk] Membership check latency** → Each board request requires a synchronous call to Workspace Service. Acceptable at pilot scale; mitigated by adding a TODO comment for future in-process caching.
- **[Risk] Column reordering race conditions** → Two members reordering columns simultaneously could produce inconsistent positions. Acceptable for v1; mitigated by optimistic locking (position is overwritten atomically per column update).
- **[Trade-off] No per-board permissions** → All workspace members can create/edit/archive boards. Simpler than per-board RBAC; acceptable for v1.
