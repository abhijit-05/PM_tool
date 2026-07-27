## 1. Database Schema & DDL

- [x] 1.1 Add `search_index` table DDL to the `search` schema in `docker/postgres/init.sql`

## 2. Search Service — Database Layer

- [x] 2.1 Create `services/search/src/db.ts` — PostgreSQL connection pool for search schema
- [x] 2.2 Create `services/search/src/search-index.ts` — CRUD operations: `upsertIndex`, `removeFromIndex`, `searchTasks`, `reindexWorkspace`

## 3. Search Service — API Routes

- [x] 3.1 Create `services/search/src/routes/search.ts` — `GET /` endpoint with query params: q, workspaceId, assignee, label, priority, status, dueBefore, dueAfter, boardId
- [x] 3.2 Create `services/search/src/middleware/auth.ts` — JWT auth middleware (same pattern as other services)
- [x] 3.3 Mount routes in `services/search/src/index.ts`

## 4. Search Service — Event Consumers

- [x] 4.1 Create `services/search/src/consumers/task-event.ts` — handles task created/updated/deleted events, upserts/removes from index
- [x] 4.2 Create `services/search/src/consumers/board-event.ts` — handles board deleted events, removes all tasks from that board from index

## 5. Search Service — Reindex/Backfill

- [x] 5.1 Create `services/search/src/routes/reindex.ts` — `POST /reindex` endpoint that rebuilds index from source data for a workspace

## 6. Infrastructure

- [x] 6.1 Verify docker-compose.yml already has `search` service container with health check
- [x] 6.2 Verify nginx config already routes `/api/search` to the search service

## 7. Tests

- [x] 7.1 Create `services/search/src/__tests__/search.test.ts` — search endpoint tests with filters
- [x] 7.2 Create `services/search/src/__tests__/search-index.test.ts` — index upsert/remove/search tests

## 8. Integration Verification

- [x] 8.1 Verify DDL applied: `search_index` table exists in search schema
- [x] 8.2 End-to-end test: insert task into index → search by keyword → filter by priority → verify results
