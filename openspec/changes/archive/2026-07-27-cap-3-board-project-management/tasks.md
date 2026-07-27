## 1. Database Schema & DDL

- [x] 1.1 Add `boards` and `columns` table DDL to `docker/postgres/init.sql` under the `board` schema
- [x] 1.2 Add `pg` dependency to `services/board/package.json`

## 2. Board Service Infrastructure

- [x] 2.1 Create `services/board/src/db.ts` — pool factory with `search_path = board`
- [x] 2.2 Update `services/board/src/index.ts` — async start, JWT public key loading from PEM, health endpoint, route mounting
- [x] 2.3 Add PEM volume mount for board service in `docker-compose.yml`

## 3. Auth & Membership Middleware

- [x] 3.1 Create `services/board/src/middleware/auth.ts` — `requireAuth` wrapper using `createAuthMiddleware` from shared
- [x] 3.2 Create `services/board/src/middleware/membership.ts` — `requireMembership` middleware that calls Workspace Service API to verify membership and returns role

## 4. Board CRUD Routes

- [x] 4.1 Create `services/board/src/routes/boards.ts` — workspace-scoped routes: `POST /workspaces/:wsId/boards`, `GET /workspaces/:wsId/boards`
- [x] 4.2 Add board-scoped routes: `GET /boards/:id`, `PATCH /boards/:id`, `DELETE /boards/:id`
- [x] 4.3 Implement board creation with default columns (Backlog, In Progress, Done)
- [x] 4.4 Implement board listing scoped to workspace membership (exclude archived boards)
- [x] 4.5 Implement board retrieval by ID with membership check
- [x] 4.6 Implement board update (name) with Owner/Admin role check
- [x] 4.7 Implement board archive with Owner/Admin role check
- [x] 4.8 Implement board soft-delete with Owner role check and `board.deleted` event publishing

## 5. Column Management Routes

- [x] 5.1 Create `services/board/src/routes/columns.ts` — routes: `POST /boards/:boardId/columns`, `PATCH /boards/:boardId/columns/:colId`, `DELETE /boards/:boardId/columns/:colId`
- [x] 5.2 Implement column add (append at highest position)
- [x] 5.3 Implement column rename
- [x] 5.4 Implement column reorder (atomic position update)
- [x] 5.5 Implement column delete with task-reassignment guard (reject if column has tasks)

## 6. Gateway Routing

- [x] 6.1 Add nginx location block for workspace-scoped board routes (`/api/workspaces/[^/]+/boards`) routing to board service

## 7. Tests

- [x] 7.1 Create `services/board/src/__tests__/db.test.ts` — pool factory tests
- [x] 7.2 Create `services/board/src/__tests__/boards.test.ts` — board CRUD unit tests (mock pool, verify SQL, auth, membership)
- [x] 7.3 Create `services/board/src/__tests__/columns.test.ts` — column management unit tests
- [x] 7.4 Create `services/board/src/__tests__/membership.test.ts` — membership middleware tests

## 8. Integration Verification

- [x] 8.1 Rebuild board service Docker image and verify container starts
- [x] 8.2 Verify DDL applied: `boards` and `columns` tables exist in `board` schema
- [x] 8.3 End-to-end test: register → login → create workspace → create board → verify default columns → add/rename/remove column → archive → delete
