## Why

CAP-1 established authenticated users with JWT tokens. CAP-2 creates the tenancy boundary — workspaces, memberships, roles, and invitations — that every downstream capability (boards, tasks, notifications, search) enforces authorization against. Without workspaces, there is no way to scope data access per team.

## What Changes

- Add workspace CRUD (create, read, update, soft-delete) with the creator as Owner
- Add member management: invite by email, accept/decline invitations, assign roles (Owner, Admin, Member), remove members
- Add role enforcement: only Owner/Admin can invite/manage; protect last Owner from demotion
- Add workspace listing scoped to the authenticated user's memberships
- Add workspace soft-delete with `workspace.deleted` event for downstream cascade
- Define `workspaces`, `memberships`, `invitations` tables in the `workspace` schema
- Add database connection module for the workspace service
- Add auth middleware application to all workspace endpoints
- Publish `workspace.member_added`, `workspace.invite_sent`, `workspace.deleted` events
- Consume `user.registered` event (optional: to pre-link pending invitations)

## Capabilities

### New Capabilities
- `workspace-team-management`: Workspace CRUD, membership management, role enforcement, invitations. Owned by Workspace Service.

### Modified Capabilities
- `project-scaffolding`: No spec changes. Workspace service Dockerfile and health endpoint already exist from CAP-0.
- `auth-user-management`: No spec changes. Auth middleware is consumed, not modified.

## Impact

- **Services:** Workspace Service (full implementation), shared package (no changes needed — auth middleware already exists)
- **Database:** `workspace` schema gets `workspaces`, `memberships`, `invitations` tables
- **API:** 10 endpoints under `/api/workspaces/` — POST, GET (list mine), GET /{id}, PATCH /{id}, DELETE /{id}, POST /{id}/invitations, POST /invitations/{token}/accept, POST /invitations/{token}/decline, PATCH /{id}/members/{userId}, DELETE /{id}/members/{userId}
- **Events:** `workspace.member_added`, `workspace.invite_sent`, `workspace.deleted` published
- **Gateway:** No routing changes needed — `/api/workspaces/` already routes to Workspace Service
- **Tests:** Unit tests for workspace routes, role enforcement, invitation flow
