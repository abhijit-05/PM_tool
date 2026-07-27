## 1. Database Schema & DDL

- [x] 1.1 Add `tasks`, `task_assignees`, `labels`, `task_labels` table DDL to `docker/postgres/init.sql` under the `task` schema
- [x] 1.2 Add `pg` dependency to `services/task/package.json`

## 2. Task Service Infrastructure

- [x] 2.1 Create `services/task/src/db.ts` — pool factory with `search_path = task`
- [x] 2.2 Update `services/task/src/index.ts` — async start, JWT public key loading from PEM, health endpoint, route mounting
- [x] 2.3 Add PEM volume mount for task service in `docker-compose.yml`

## 3. Auth & Membership Middleware

- [x] 3.1 Create `services/task/src/middleware/auth.ts` — `requireAuth` wrapper using `createAuthMiddleware` from shared
- [x] 3.2 Create `services/task/src/middleware/membership.ts` — `requireBoardMembership` middleware that calls Board Service API to verify membership

## 4. Task CRUD Routes

- [x] 4.1 Create `services/task/src/routes/tasks.ts` — board-scoped routes: `POST /boards/:boardId/tasks`, `GET /boards/:boardId/tasks`
- [x] 4.2 Add task-scoped routes: `GET /tasks/:id`, `PATCH /tasks/:id`, `DELETE /tasks/:id`
- [x] 4.3 Implement task creation with column assignment (or default to first column)
- [x] 4.4 Implement task listing scoped to board membership
- [x] 4.5 Implement task retrieval by ID with board membership check
- [x] 4.6 Implement task update (title, description, due_date, priority)
- [x] 4.7 Implement task soft-delete

## 5. Status Transitions

- [x] 5.1 Add `PATCH /tasks/:id/move` route for column moves
- [x] 5.2 Implement column move with validation (same board)
- [x] 5.3 Implement `task.status_changed` event publishing

## 6. Assignment Routes

- [x] 6.1 Create `services/task/src/routes/assignments.ts` — routes: `POST /tasks/:taskId/assignees`, `DELETE /tasks/:taskId/assignees/:userId`, `GET /tasks/:taskId/assignees`
- [x] 6.2 Implement assignment creation with `task.assigned` event publishing
- [x] 6.3 Implement assignment removal

## 7. Label Routes

- [x] 7.1 Create `services/task/src/routes/labels.ts` — workspace-scoped routes: `POST /workspaces/:wsId/labels`
- [x] 7.2 Add task-label routes: `POST /tasks/:taskId/labels/:labelId`, `DELETE /tasks/:taskId/labels/:labelId`
- [x] 7.3 Implement label creation
- [x] 7.4 Implement task-label association and removal

## 8. Event Consumption

- [x] 8.1 Create `services/task/src/events/board-deleted.ts` — handler for `board.deleted` event to cascade soft-delete tasks
- [x] 8.2 Wire event handler in task service startup

## 9. Gateway Routing

- [x] 9.1 Add nginx location block for board-scoped task routes (`/api/boards/[^/]+/tasks`) routing to task service

## 10. Tests

- [x] 10.1 Create `services/task/src/__tests__/db.test.ts` — pool factory tests
- [x] 10.2 Create `services/task/src/__tests__/tasks.test.ts` — task CRUD unit tests
- [x] 10.3 Create `services/task/src/__tests__/assignments.test.ts` — assignment unit tests
- [x] 10.4 Create `services/task/src/__tests__/labels.test.ts` — label unit tests
- [x] 10.5 Create `services/task/src/__tests__/membership.test.ts` — membership middleware tests

## 11. Integration Verification

- [x] 11.1 Rebuild task service Docker image and verify container starts
- [x] 11.2 Verify DDL applied: all task tables exist in `task` schema
- [x] 11.3 End-to-end test: register → login → create workspace → create board → create task → assign → move → label → delete
