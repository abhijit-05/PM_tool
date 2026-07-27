## 1. Database schema

- [x] 1.1 Add DDL for workspace schema: `workspaces`, `memberships`, `invitations` tables
- [x] 1.2 Update `docker/postgres/init.sql` with workspace tables
- [x] 1.3 Add database connection module to workspace service (`services/workspace/src/db.ts`)

## 2. Workspace CRUD routes

- [x] 2.1 Create `services/workspace/src/routes/workspaces.ts` with POST / (create), GET / (list mine), GET /:id, PATCH /:id, DELETE /:id
- [x] 2.2 Implement workspace creation: create workspace, add creator as Owner, publish member_added event
- [x] 2.3 Implement list my workspaces: query memberships + workspace names
- [x] 2.4 Implement get workspace by ID: check membership, return workspace details
- [x] 2.5 Implement update workspace: check Owner/Admin role, update name
- [x] 2.6 Implement soft-delete workspace: check Owner role, set deleted_at, publish workspace.deleted event
- [x] 2.7 Write unit tests for workspace CRUD

## 3. Member management routes

- [x] 3.1 Create `services/workspace/src/routes/members.ts` with PATCH /:wsId/members/:userId, DELETE /:wsId/members/:userId
- [x] 3.2 Implement role change: check Owner/Admin permissions, protect last Owner, apply change
- [x] 3.3 Implement member removal: check Owner/Admin permissions, protect last Owner, delete membership
- [x] 3.4 Write unit tests for member management

## 4. Invitation routes

- [x] 4.1 Create `services/workspace/src/routes/invitations.ts` with POST /:wsId/invitations, POST /invitations/:token/accept, POST /invitations/:token/decline
- [x] 4.2 Implement invite: check Owner/Admin role, create invitation with token, publish invite_sent event
- [x] 4.3 Implement accept: validate token/expiry, create membership, mark invitation accepted
- [x] 4.4 Implement decline: mark invitation declined
- [x] 4.5 Write unit tests for invitations

## 5. Route wiring and startup

- [x] 5.1 Wire all routes into workspace service Express app with auth middleware
- [x] 5.2 Add database pool initialization and graceful shutdown
- [x] 5.3 Update workspace service package.json with dependencies
- [x] 5.4 Create `services/workspace/src/index.ts` with startup logic

## 6. Verification

- [x] 6.1 Run `npm run build` — all workspaces compile with zero errors
- [x] 6.2 Run `npm test` — all existing and new tests pass
- [x] 6.3 Docker Compose rebuild — workspace service starts healthy
- [x] 6.4 Manual verification: create workspace, invite member, manage roles
