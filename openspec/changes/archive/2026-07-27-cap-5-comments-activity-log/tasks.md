## 1. Database Schema & DDL

- [x] 1.1 Add `comments` and `activity_log` table DDL to `docker/postgres/init.sql` under the `task` schema

## 2. Comment Routes

- [x] 2.1 Create `services/task/src/routes/comments.ts` — routes: `POST /tasks/:taskId/comments`, `PATCH /comments/:commentId`, `DELETE /comments/:commentId`, `GET /tasks/:taskId/comments`
- [x] 2.2 Implement comment creation with @mention parsing and `task.commented` event publishing
- [x] 2.3 Implement comment edit (author-only, set edited_at)
- [x] 2.4 Implement comment soft-delete (author-only)
- [x] 2.5 Implement comment listing (chronological order)

## 3. Activity Log

- [x] 3.1 Create `services/task/src/routes/activity.ts` — route: `GET /tasks/:taskId/activity`
- [x] 3.2 Create `services/task/src/activity.ts` — helper function to append activity log entries
- [x] 3.3 Add activity log hook to task creation in `routes/tasks.ts`
- [x] 3.4 Add activity log hook to status transitions in `routes/tasks.ts`
- [x] 3.5 Add activity log hook to assignment changes in `routes/assignments.ts`
- [x] 3.6 Add activity log hook to comment creation in `routes/comments.ts`

## 4. Route Mounting

- [x] 4.1 Mount comment and activity routes in `services/task/src/index.ts`

## 5. Tests

- [x] 5.1 Create `services/task/src/__tests__/comments.test.ts` — comment CRUD tests
- [x] 5.2 Create `services/task/src/__tests__/activity.test.ts` — activity log tests

## 6. Integration Verification

- [x] 6.1 Verify DDL applied: `comments` and `activity_log` tables exist
- [x] 6.2 End-to-end test: create task → add comment → verify activity log → edit comment → delete comment
