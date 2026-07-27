## Why

TaskFlow now has boards, tasks, and labels across multiple workspaces, but there is no way to search or filter tasks. Users must manually browse boards to find relevant work. This capability adds a Search Service with workspace-scoped text search and structured filtering, backed by a PostgreSQL full-text search index kept current via the event outbox.

## What Changes

- **New**: Search Service with `GET /api/search` endpoint supporting keyword search and structured filters (assignee, label, priority, status, due-date range, board scope).
- **New**: PostgreSQL full-text search index on task title and description, scoped per workspace.
- **New**: Event consumers to keep the search index in sync with task/board changes.
- **New**: Reindex/backfill mechanism to rebuild the index from Task/Board service data.
- **New**: DDL for `search_index` table in the search schema.
- **Modified**: nginx routes `/api/search` to the Search Service.

## Capabilities

### New Capabilities

- `search-filtering`: Workspace-scoped text search and structured filtering over tasks, with event-driven index maintenance and server-side authorization enforcement.

### Modified Capabilities

_(none — purely additive)_

## Impact

- **Code**: New `services/search/` service with routes, index management, and event handlers.
- **API**: New `GET /api/search` endpoint under `/api/search`.
- **Infrastructure**: Docker Compose adds a `search` service container. nginx routes `/api/search` to it.
- **Database**: New `search` schema with `search_index` table.
- **Events**: Search Service subscribes to `task.status_changed`, task creation/edit events, and `board.deleted`/task deletion events via the outbox.
