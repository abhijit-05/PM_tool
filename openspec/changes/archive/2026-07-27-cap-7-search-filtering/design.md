## Context

TaskFlow now has a complete backend with identity, workspaces, boards, tasks, comments, activity logs, and notifications. The last missing piece is search and filtering. Users need to find tasks across boards within a workspace without manually browsing each board. The Search Service consumes domain events via the outbox pattern (established in CAP-6) to maintain a denormalized search index.

## Goals / Non-Goals

**Goals:**
- Provide `GET /api/search` with keyword text search across task title/description.
- Support structured filters: assignee, label, priority, status, due-date range, board scope.
- Enforce workspace-scoped authorization server-side (NFR-5).
- Maintain the search index via event consumers (task created/updated/deleted, board deleted).
- Provide a reindex/backfill endpoint to rebuild from source data.

**Non-Goals:**
- Elasticsearch or external search engine (PostgreSQL full-text per ADR-003).
- Client-side search or autocomplete.
- Cross-workspace search.
- Search ranking beyond basic relevance (ts_rank).
- Faceted search or aggregations.

## Decisions

### D1: PostgreSQL full-text search with tsvector

**Decision:** Use `tsvector` columns and `ts_rank` for text search within PostgreSQL.

**Rationale:** ADR-003 mandates database-per-service. The search index lives in the search service's own PostgreSQL schema as a denormalized table with a `tsvector` column. No external search infrastructure needed for pilot scale.

**Alternatives considered:**
- Elasticsearch: Rejected — adds operational overhead disproportionate to pilot scale.
- LIKE queries: Rejected — poor performance on large datasets, no ranking.

### D2: Denormalized search index table

**Decision:** A single `search_index` table stores denormalized task data (task ID, workspace ID, board ID, title, description, priority, status, due_date, assignee IDs, label IDs, tsvector).

**Rationale:** Avoids cross-service joins at query time. The index is rebuilt from events and can be reconstructed from source data if lost.

### D3: Poller-based event consumption

**Decision:** Reuse the `startOutboxPoller` from CAP-6 to consume events from the task and board service outbox tables.

**Rationale:** Consistent with the established outbox pattern. The search service polls the outbox, processes events, and marks them published.

### D4: Server-side workspace enforcement

**Decision:** The search endpoint verifies the requester's workspace membership via the Workspace Service API (same pattern as Board/Task services).

**Rationale:** NFR-5 requires server-side workspace isolation. Never rely on client-supplied workspace filters alone.

## Risks / Trade-offs

- **[Index staleness]** The search index lags behind writes by the poll interval. → Mitigation: 5-second poll interval for pilot; acceptable eventual consistency.
- **[Cross-service DB access]** Search Service reads from Task/Board outbox tables. → Mitigation: Read-only access to outbox tables only.
- **[Backfill complexity]** Reindexing from source data requires calling Task/Board APIs. → Mitigation: Provide a simple backfill endpoint that queries each service's API and rebuilds the index.
- **[Denormalization drift]** If events are missed and not backfilled, the index may be incomplete. → Mitigation: Backfill endpoint + monitoring of outbox lag.
