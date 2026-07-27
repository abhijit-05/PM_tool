## Context

CAP-0 established the workspace service skeleton with a health endpoint. CAP-1 established authenticated users with JWT tokens and an auth middleware in the shared package. This capability implements the full workspace and team management domain inside the Workspace Service.

The Workspace Service owns the `workspace` PostgreSQL schema. It consumes the auth middleware from `@taskflow/shared` to protect all endpoints. It publishes events via structured JSON logging (same pattern as CAP-1's identity service) until the outbox implementation is added.

ADR-001 governs service boundaries (workspace data stays in Workspace Service). ADR-003 governs database-per-service (workspace schema is isolated). NFR-5 requires multi-tenancy isolation — workspace data must never be accessible to non-members.

## Goals / Non-Goals

**Goals:**
- Implement workspace CRUD with creator as Owner
- Implement member management with role-based access (Owner, Admin, Member)
- Implement invitation flow (invite by email, accept/decline)
- Enforce role permissions (Owner/Admin can manage, Members cannot)
- Protect last Owner from demotion/removal
- List workspaces scoped to the authenticated user
- Soft-delete workspace with event publishing
- Define database tables and connection module
- All unit tests pass

**Non-Goals:**
- Workspace settings beyond name (billing, SSO — deferred)
- Real email sending for invitations (stub/log in dev)
- Azure deployment changes

## Decisions

### Decision 1: Role hierarchy — Owner > Admin > Member

**Choice:** Three roles with clear permission boundaries:
- Owner: full control, can delete workspace, manage all members and roles
- Admin: can manage members and boards, but cannot delete workspace or change Owner role
- Member: can create/edit boards and tasks, cannot manage members

**Why:** Matches the decomposition requirements (FR-2.4). Simple enough for v1 while supporting real team workflows.

### Decision 2: Invitation flow — token-based email invitations

**Choice:** Invitations are stored in the `invitations` table with a unique token, email, role, and expiry. The accept/decline endpoints use the token (not authentication) so the invitee can accept even if they haven't registered yet (they'll be prompted to register first in the frontend).

**Why:** Token-based flow works for both registered and unregistered invitees. Decoupled from the user's session.

### Decision 3: Last Owner protection — reject demotion/removal

**Choice:** Before changing a member's role or removing them, check if they are the last Owner. If so, reject the request.

**Why:** Prevents accidental lockout where no one has Owner permissions. Required by FR-2.4.

### Decision 4: Soft-delete for workspace

**Choice:** `deleted_at` timestamp column. Soft-deleted workspaces are excluded from default queries but can be recovered within a retention period. A `workspace.deleted` event is published for downstream services to cascade.

**Why:** Matches NFR-10 (soft-delete-then-purge policy). Prevents accidental permanent data loss.

### Decision 5: Cross-service membership check

**Choice:** The Workspace Service exposes a `GET /internal/workspaces/{id}/members/{userId}` endpoint for other services to verify membership. This is an internal endpoint (not routed through the gateway's public API). For v1, services call this endpoint synchronously. A cached projection via events is a future optimization.

**Why:** Simple, correct, and consistent. The performance cost is acceptable for the pilot deployment profile (ADR-008).

## Risks / Trade-offs

- **[Risk] Cross-service membership lookup latency** → Mitigated by in-process caching with a short TTL. Acceptable for pilot scale.
- **[Risk] Invitation token expiry** → Default 7 days. Tokens are single-use and hashed before storage.
- **[Trade-off] No real email delivery** → Invitation emails are logged in dev mode. Real SMTP is a later concern.
