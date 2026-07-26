# TaskFlow — Feature Decomposition (OpenSpec Input)

**Version:** 1.0
**Derived from:** `01-requirements.md`, `02-technical-design.md`, `adr/ADR-001..006`
**Purpose:** This document decomposes TaskFlow into build-ordered capabilities. It is written to be handed to an autonomous coding agent working with **OpenSpec** (spec-driven development). Each capability below is scoped to become one OpenSpec **change**: a folder under `openspec/changes/<change-id>/` containing `proposal.md`, `specs/<capability>/spec.md` (with ADDED Requirements + Scenarios), `design.md` (only where it deviates from the TDD), and `tasks.md`. After implementation, each change is archived into the main `openspec/specs/` source of truth.

## How to use this file

1. Build capabilities **in the order listed** — each declares its dependencies, and later capabilities assume earlier ones are implemented and archived.
2. For each capability, run `/opsx:propose` (or the agent's equivalent) using the capability's **Summary**, **Requirements**, and **API Surface** as the seed content for `proposal.md` and `specs/*/spec.md`.
3. Requirements are written in ADDED-Requirement form so they can be pasted near-verbatim into an OpenSpec spec delta.
4. Every capability lists exactly which FR/NFR IDs (from `01-requirements.md`) and which ADRs it must satisfy — treat these as non-negotiable acceptance constraints, distinct from implementation details the agent may choose freely.

## Dependency Graph

```
CAP-0 Project Scaffolding & Local Dev Environment
    │
    ▼
CAP-1 Auth & User Management
    │
    ▼
CAP-2 Workspace & Team Management
    │
    ▼
CAP-3 Board & Project Management
    │
    ▼
CAP-4 Task Management
    │
    ├──► CAP-5 Comments & Activity Log
    │
    ├──► CAP-6 Notifications  (also depends on CAP-1, CAP-2, CAP-5 as event sources)
    │
    └──► CAP-7 Search & Filtering  (also depends on CAP-3)
```

Build order: **CAP-0 → CAP-1 → CAP-2 → CAP-3 → CAP-4 → CAP-5 → CAP-6 → CAP-7**. CAP-6 and CAP-7 could theoretically be built in parallel once CAP-5 and CAP-3/4 respectively are done, but sequential order is recommended for a single agent to keep event contracts stable.

---

## CAP-0 — Project Scaffolding & Local Dev Environment

**Depends on:** none (foundation capability)
**Owning service:** repository-wide
**Satisfies:** NFR-7, NFR-8
**Governed by:** ADR-001 (service boundaries), ADR-002 (compute platform), ADR-003 (database-per-service), ADR-007 (TypeScript on Node.js), ADR-008 (pilot deployment profile)

### Summary
Establishes the buildable, runnable, testable substrate every later capability assumes: repository layout, per-service skeletons, a local environment that starts with one command, and a test harness that runs. No domain logic. This capability exists so that CAP-1 implements authentication rather than simultaneously inventing the project.

### Requirements (ADDED)

- **Requirement: Repository structure**
  - The repository SHALL contain one directory per backend service named in TDD §2, plus a frontend directory, plus a location for infrastructure definitions.
  - Scenario: Service directories exist
    - **WHEN** the repository is inspected after this capability completes
    - **THEN** directories exist for identity, workspace, board, task, notification and search services, and for the React frontend
    - **AND** each backend service directory contains its own dependency manifest, so services remain independently buildable per ADR-001

- **Requirement: Build, test and start commands**
  - The repository SHALL expose a single documented command for each of build, test and start, executable from the repository root.
  - Scenario: Commands are discoverable and succeed
    - **WHEN** the documented build command is run on a clean checkout
    - **THEN** it completes without error
  - Scenario: Test command runs green on an empty project
    - **WHEN** the documented test command is run
    - **THEN** it executes the test harness and reports success with at least one passing smoke test
    - **AND** a failing test causes a non-zero exit code, so automation can distinguish pass from fail

- **Requirement: Local development environment**
  - The repository SHALL provide a Docker Compose definition that starts every service and its backing dependencies locally, per NFR-8.
  - Scenario: Environment starts from one command
    - **WHEN** the documented start command is run
    - **THEN** all service containers and a PostgreSQL instance reach a healthy state
    - **AND** each service is reachable on its documented local port
  - Scenario: Per-service database isolation
    - **WHEN** the local environment is running
    - **THEN** each backend service has its own database or schema and holds credentials only for its own, per ADR-003

- **Requirement: Service skeleton baseline**
  - Every backend service SHALL expose a health endpoint and initialise structured logging and OpenTelemetry tracing at startup, per NFR-7.
  - Scenario: Health endpoint responds
    - **WHEN** a running service receives a request on its health path
    - **THEN** it returns a success status without requiring authentication
  - Scenario: Trace context propagates
    - **WHEN** a request carrying a `traceparent` header reaches a service
    - **THEN** the same correlation identifier appears in that service's log output

- **Requirement: API Gateway routing skeleton**
  - The local environment SHALL route the path prefixes defined in TDD §3 to their owning services, per ADR-006.
  - Scenario: Prefix routing
    - **WHEN** a request is made to a documented path prefix such as `/api/identity` or `/api/tasks`
    - **THEN** it reaches the owning service
    - **AND** an unknown prefix returns a not-found response rather than reaching an arbitrary service

- **Requirement: Configuration without embedded secrets**
  - Services SHALL read configuration from the environment, and the repository SHALL contain no secret values, per TDD §5.
  - Scenario: Documented configuration
    - **WHEN** the repository is inspected
    - **THEN** an example environment file documents every required variable by name with no real values
    - **AND** the real environment file is excluded from version control

### API Surface (indicative)
Health endpoints only, one per service. No domain endpoints.

### Data owned
None. Schema ownership is established per service, but no domain tables are created — those belong to the capability that owns the data.

### Events published
None. Messaging topology is provisioned in the local environment but no domain events are defined here.

### Out of scope for this capability
Any domain logic or endpoint. Token issuance and authentication middleware behaviour (CAP-1). Azure infrastructure-as-code, CI/CD pipelines, and cloud deployment — deployment is a later concern and the TDD treats Docker Compose as the local equivalent. Production observability configuration beyond in-service bootstrap.

### Notes for the agent
The language and runtime are fixed by ADR-007: TypeScript on Node.js, one package and container image per service, with cross-cutting concerns in internal shared packages and no shared domain logic.

Async messaging needs no external broker. ADR-004 is amended by ADR-008 to use a transactional outbox in PostgreSQL with a poller, so the local environment requires no messaging infrastructure. Scaffold the publisher and subscriber **interfaces** in this capability so later capabilities depend on those rather than on any transport client; the outbox implementation itself belongs to the first capability that publishes an event.

Infrastructure definitions must support a full teardown, not only a deploy — ADR-008 treats idle infrastructure as a defect.

---

## CAP-1 — Auth & User Management

**Depends on:** CAP-0 (needs the buildable project substrate)
**Owning service:** Identity Service
**Satisfies:** FR-1.1–FR-1.7, NFR-1, NFR-8
**Governed by:** ADR-005 (self-issued JWT)

### Summary
Users can register, verify email, log in/out, reset password, and manage their profile. Issues the JWT access + refresh tokens every other capability depends on for authentication.

### Requirements (ADDED)

- **Requirement: User registration**
  - A visitor SHALL be able to register with a unique email and password.
  - The system SHALL send a verification email containing a single-use token.
  - Scenario: Successful registration
    - **WHEN** a visitor submits a valid, unused email and a password meeting complexity rules
    - **THEN** a user record is created in an unverified state and a verification email is sent
  - Scenario: Duplicate email
    - **WHEN** a visitor submits an email already registered
    - **THEN** the request is rejected with a clear, non-enumerating error (do not reveal whether the email exists, to avoid account enumeration)

- **Requirement: Email verification**
  - Scenario: Valid token
    - **WHEN** a user visits the verification link with a valid, unexpired token
    - **THEN** their account becomes verified and the token is invalidated
  - Scenario: Login before verification
    - **WHEN** an unverified user attempts to log in
    - **THEN** login is rejected with an actionable message (resend verification)

- **Requirement: Login and session issuance**
  - Scenario: Valid credentials
    - **WHEN** a verified user submits correct email/password
    - **THEN** the system issues a short-lived JWT access token and a rotating refresh token
  - Scenario: Invalid credentials
    - **WHEN** credentials are incorrect
    - **THEN** the system returns 401 without indicating whether the email or password was wrong

- **Requirement: Logout / token revocation**
  - Scenario: Logout
    - **WHEN** an authenticated user logs out
    - **THEN** their refresh token is revoked and can no longer be exchanged for a new access token

- **Requirement: Password reset**
  - Scenario: Reset request
    - **WHEN** a user requests a reset for a registered email
    - **THEN** a single-use, time-limited reset token is emailed
  - Scenario: Reset completion
    - **WHEN** the user submits a valid reset token and new password
    - **THEN** the password is updated and all existing refresh tokens for that user are revoked

- **Requirement: Profile management**
  - Scenario: Update profile
    - **WHEN** an authenticated user updates display name or avatar
    - **THEN** the change is persisted and reflected on next fetch
  - Scenario: Email change requires re-verification
    - **WHEN** a user changes their email
    - **THEN** the account is marked unverified again until the new email is verified

### API Surface (indicative)
`POST /api/identity/register`, `POST /api/identity/verify`, `POST /api/identity/login`, `POST /api/identity/logout`, `POST /api/identity/refresh`, `POST /api/identity/password-reset/request`, `POST /api/identity/password-reset/confirm`, `GET/PATCH /api/identity/me`

### Data owned
`users`, `refresh_tokens` (see TDD §4)

### Events published
`user.registered`, `user.verified`

### Out of scope for this capability
Social login, MFA, Azure AD B2C integration (deferred per ADR-005).

---

## CAP-2 — Workspace & Team Management

**Depends on:** CAP-1 (needs authenticated users)
**Owning service:** Workspace Service
**Satisfies:** FR-2.1–FR-2.6, NFR-5
**Governed by:** ADR-001, ADR-003

### Summary
Authenticated users create workspaces, invite/manage members with roles, and switch between workspaces they belong to. This is the tenancy boundary every later capability enforces authorization against.

### Requirements (ADDED)

- **Requirement: Workspace creation**
  - Scenario: Create workspace
    - **WHEN** an authenticated user creates a workspace with a name
    - **THEN** the workspace is created and the creator is added as a member with role Owner

- **Requirement: Invitations**
  - Scenario: Invite member
    - **WHEN** an Owner or Admin invites an email address with a role
    - **THEN** an invitation record is created and an email with an accept link is sent
  - Scenario: Accept invitation
    - **WHEN** the invited user (registered, per CAP-1) accepts
    - **THEN** a membership record is created with the invited role, and the invitation is marked accepted
  - Scenario: Decline invitation
    - **WHEN** the invited user declines
    - **THEN** the invitation is marked declined and no membership is created

- **Requirement: Role management**
  - Scenario: Change role
    - **WHEN** an Owner/Admin changes another member's role
    - **THEN** the change takes effect immediately for subsequent requests (roles are not cached in long-lived tokens, per ADR-005)
  - Scenario: Protect last Owner
    - **WHEN** an attempt is made to remove or demote the last remaining Owner of a workspace
    - **THEN** the request is rejected

- **Requirement: Workspace membership listing and switching**
  - Scenario: List my workspaces
    - **WHEN** an authenticated user requests their workspaces
    - **THEN** only workspaces they are a member of are returned

- **Requirement: Workspace deletion**
  - Scenario: Owner deletes workspace
    - **WHEN** an Owner deletes a workspace after confirmation
    - **THEN** the workspace is soft-deleted and a `workspace.deleted` event is published so dependent services can cascade

### API Surface (indicative)
`POST /api/workspaces`, `GET /api/workspaces` (mine), `GET /api/workspaces/{id}`, `PATCH /api/workspaces/{id}`, `DELETE /api/workspaces/{id}`, `POST /api/workspaces/{id}/invitations`, `POST /api/invitations/{token}/accept`, `POST /api/invitations/{token}/decline`, `PATCH /api/workspaces/{id}/members/{userId}`, `DELETE /api/workspaces/{id}/members/{userId}`

### Data owned
`workspaces`, `memberships`, `invitations`

### Events published
`workspace.member_added`, `workspace.invite_sent`, `workspace.deleted`

### Events consumed
`user.registered` (optional: to pre-link pending invitations sent before the invitee had an account)

### Cross-service contract
Every downstream service that enforces workspace-scoped access (Board, Task, Notification, Search) must be able to check "is user X a member of workspace Y, with what role" — either via a direct lookup call to Workspace Service or a locally cached projection kept current via `workspace.member_added`/removal events. This contract must be finalized in this capability's `design.md` before CAP-3 begins.

---

## CAP-3 — Board & Project Management

**Depends on:** CAP-2 (boards live inside a workspace; requires membership checks)
**Owning service:** Board Service
**Satisfies:** FR-3.1–FR-3.5, NFR-5

### Summary
Workspace members create boards with status columns, the containers that hold tasks.

### Requirements (ADDED)

- **Requirement: Board creation with default columns**
  - Scenario: Create board
    - **WHEN** a workspace member creates a board with a name
    - **THEN** the board is created with a default column set (Backlog, In Progress, Done)

- **Requirement: Column management**
  - Scenario: Reorder/add/remove columns
    - **WHEN** a member with access to the board changes column order, adds, renames, or removes a column
    - **THEN** the board's column configuration is updated, and removing a column with tasks in it requires those tasks to be reassigned first (reject removal otherwise)

- **Requirement: Board listing scoped to workspace membership**
  - Scenario: List boards
    - **WHEN** a member requests boards for a workspace
    - **THEN** only boards in workspaces they belong to are returned (never boards from other workspaces)

- **Requirement: Archive and delete**
  - Scenario: Archive board
    - **WHEN** a member archives a board
    - **THEN** it is hidden from default board lists but remains accessible directly
  - Scenario: Delete board
    - **WHEN** a member deletes a board after confirmation
    - **THEN** it is soft-deleted and a `board.deleted` event is published

### API Surface (indicative)
`POST /api/workspaces/{wsId}/boards`, `GET /api/workspaces/{wsId}/boards`, `GET /api/boards/{id}`, `PATCH /api/boards/{id}`, `DELETE /api/boards/{id}`, `POST /api/boards/{id}/columns`, `PATCH /api/boards/{id}/columns/{colId}`, `DELETE /api/boards/{id}/columns/{colId}`

### Data owned
`boards`, `columns`

### Events published
`board.created`, `board.deleted`

### Events consumed
`workspace.deleted` (cascade: soft-delete all boards in a deleted workspace)

---

## CAP-4 — Task Management

**Depends on:** CAP-3 (tasks live on a board/column)
**Owning service:** Task Service
**Satisfies:** FR-4.1–FR-4.7, NFR-5

### Summary
Core work-tracking unit: create, assign, move, edit, delete tasks; labels.

### Requirements (ADDED)

- **Requirement: Task creation**
  - Scenario: Create task
    - **WHEN** a member creates a task on a board with at least a title
    - **THEN** the task is created in the specified (or first) column with created/updated timestamps set

- **Requirement: Status transitions**
  - Scenario: Move task between columns
    - **WHEN** a member moves a task to a different column on the same board
    - **THEN** the task's column is updated and a `task.status_changed` event is published

- **Requirement: Editing**
  - Scenario: Edit fields
    - **WHEN** a member updates title, description, due date, priority, or labels
    - **THEN** changes are persisted and `updated_at` is refreshed

- **Requirement: Assignment**
  - Scenario: Assign member(s)
    - **WHEN** a member assigns one or more workspace members to a task
    - **THEN** the assignment is recorded and a `task.assigned` event is published per new assignee

- **Requirement: Labels**
  - Scenario: Apply label
    - **WHEN** a member applies an existing or new workspace label to a task
    - **THEN** the label association is recorded

- **Requirement: Deletion**
  - Scenario: Soft delete
    - **WHEN** a member deletes a task
    - **THEN** it is soft-deleted (retained for activity history, NFR-10) and excluded from default views

### API Surface (indicative)
`POST /api/boards/{boardId}/tasks`, `GET /api/boards/{boardId}/tasks`, `GET /api/tasks/{id}`, `PATCH /api/tasks/{id}`, `DELETE /api/tasks/{id}`, `POST /api/tasks/{id}/assignees`, `DELETE /api/tasks/{id}/assignees/{userId}`, `POST /api/workspaces/{wsId}/labels`, `POST /api/tasks/{id}/labels/{labelId}`

### Data owned
`tasks`, `task_assignees`, `labels`, `task_labels`

### Events published
`task.assigned`, `task.status_changed`, `task.due_soon` (emitted by a scheduled check, not a direct API call)

### Events consumed
`board.deleted` (cascade: soft-delete tasks belonging to a deleted board)

---

## CAP-5 — Comments & Activity Log

**Depends on:** CAP-4 (comments/activity attach to tasks)
**Owning service:** Task Service (same service, additive schema/endpoints)
**Satisfies:** FR-5.1–FR-5.4

### Summary
Discussion thread per task plus an immutable activity feed capturing key task events.

### Requirements (ADDED)

- **Requirement: Commenting**
  - Scenario: Add comment
    - **WHEN** a member with board access adds a comment to a task
    - **THEN** the comment is stored with author and timestamp, and a `task.commented` event is published
  - Scenario: Edit/delete own comment
    - **WHEN** the comment's author edits or deletes it
    - **THEN** the change is applied; other members cannot edit/delete someone else's comment

- **Requirement: Mentions**
  - Scenario: @mention in comment
    - **WHEN** a comment body contains `@username` for a valid workspace member
    - **THEN** the mention is parsed and included in the `task.commented` event payload so Notification Service can notify that user

- **Requirement: Activity log**
  - Scenario: Automatic activity entries
    - **WHEN** a task is created, its status changes, it is (re)assigned, commented on, or its due date changes
    - **THEN** an immutable activity_log entry is appended, visible on the task detail view
  - Scenario: Immutability
    - **WHEN** any client attempts to modify or delete an activity_log entry
    - **THEN** the request is rejected — activity entries are append-only (NFR-6)

### API Surface (indicative)
`POST /api/tasks/{id}/comments`, `PATCH /api/comments/{id}`, `DELETE /api/comments/{id}`, `GET /api/tasks/{id}/activity`

### Data owned
`comments`, `activity_log` (within Task Service's schema)

### Events published
`task.commented` (includes parsed `@mentions`)

---

## CAP-6 — Notifications

**Depends on:** CAP-1 (user identities), CAP-2 (invitations), CAP-4 & CAP-5 (task/comment events)
**Owning service:** Notification Service
**Satisfies:** FR-6.1–FR-6.4

### Summary
Consumes domain events from other services to produce in-app notifications and (per user preference) emails, asynchronously.

### Requirements (ADDED)

- **Requirement: Event-driven notification creation**
  - Scenario: Assignment notification
    - **WHEN** a `task.assigned` event is received
    - **THEN** an in-app notification is created for the assignee within a bounded processing delay, and an email is sent if the user's preference allows it
  - Scenario: Mention notification
    - **WHEN** a `task.commented` event includes a mention
    - **THEN** the mentioned user receives a notification
  - Scenario: Due-date notification
    - **WHEN** a `task.due_soon` event is received
    - **THEN** the assignee(s) are notified
  - Scenario: Invitation notification
    - **WHEN** a `workspace.invite_sent` event is received
    - **THEN** the invited user (if registered) is notified in-app, in addition to the email Workspace Service already sends directly

- **Requirement: Non-blocking delivery**
  - Scenario: Triggering action does not wait
    - **WHEN** any of the above events occurs
    - **THEN** the originating API call (e.g., assigning a task) completes without waiting on notification/email delivery (FR-6.4) — enforced structurally by the fact that Notification Service only ever consumes events, never a synchronous call from another service

- **Requirement: Read state**
  - Scenario: Mark read
    - **WHEN** a user views or explicitly marks a notification read
    - **THEN** its read state is updated
  - Scenario: List notifications
    - **WHEN** a user requests their notifications
    - **THEN** only their own notifications are returned, newest first

- **Requirement: Preferences**
  - Scenario: Opt out of email per event type
    - **WHEN** a user disables email for a given event type
    - **THEN** future notifications of that type are still created in-app but no email is sent

### API Surface (indicative)
`GET /api/notifications`, `PATCH /api/notifications/{id}/read`, `GET/PATCH /api/notifications/preferences`

### Data owned
`notifications`, `notification_prefs`

### Events consumed
`task.assigned`, `task.commented`, `task.due_soon`, `workspace.invite_sent`

### Notes for the agent
This capability has no synchronous callers other than the frontend reading notifications — all writes originate from consuming Service Bus events. Dead-letter handling and consumer idempotency (avoid duplicate notifications on redelivery) must be addressed in `design.md`.

---

## CAP-7 — Search & Filtering

**Depends on:** CAP-3 (boards), CAP-4 (tasks)
**Owning service:** Search Service
**Satisfies:** FR-7.1–FR-7.3, NFR-5

### Summary
Workspace-scoped text search and structured filtering over tasks, backed by a read-optimized index kept current via events.

### Requirements (ADDED)

- **Requirement: Index maintenance**
  - Scenario: Task created/updated
    - **WHEN** a task-related event is consumed (created via `task.status_changed`/creation events, or edits)
    - **THEN** the search index for that task is created/updated so subsequent searches reflect it within a bounded delay

- **Requirement: Text search**
  - Scenario: Search by keyword
    - **WHEN** a member searches text within a workspace they belong to
    - **THEN** matching tasks (title/description) from that workspace only are returned, ranked by relevance

- **Requirement: Structured filters**
  - Scenario: Filter combination
    - **WHEN** a member filters by any combination of assignee, label, priority, status, and due-date range, optionally scoped to one board
    - **THEN** only matching tasks from workspaces the member belongs to are returned

- **Requirement: Authorization enforcement**
  - Scenario: Cross-workspace isolation
    - **WHEN** a search/filter request is made
    - **THEN** results are always constrained server-side to the requester's workspace memberships, never relying on client-supplied workspace filters alone (NFR-5)

### API Surface (indicative)
`GET /api/search?workspaceId=&q=&assignee=&label=&priority=&status=&dueBefore=&dueAfter=&boardId=`

### Data owned
Read-optimized index/materialized view (PostgreSQL full-text, per ADR-003) — not a system of record; rebuildable from other services' events.

### Events consumed
`task.status_changed`, plus task creation/edit and `board.deleted`/`task` deletion events (to remove from the index)

### Notes for the agent
Because this store is derived, it does not need cross-service transactional guarantees — but it does need a re-index/backfill mechanism in `design.md` in case events are missed, so the index can be rebuilt from the Task/Board services' data.

---

## Summary Table

| ID | Capability | Depends on | Service | FRs |
|---|---|---|---|---|
| CAP-0 | Project Scaffolding & Local Dev Environment | — | repository-wide | NFR-7, NFR-8 |
| CAP-1 | Auth & User Management | CAP-0 | Identity | FR-1 |
| CAP-2 | Workspace & Team Management | CAP-1 | Workspace | FR-2 |
| CAP-3 | Board & Project Management | CAP-2 | Board | FR-3 |
| CAP-4 | Task Management | CAP-3 | Task | FR-4 |
| CAP-5 | Comments & Activity Log | CAP-4 | Task | FR-5 |
| CAP-6 | Notifications | CAP-1, CAP-2, CAP-4, CAP-5 | Notification | FR-6 |
| CAP-7 | Search & Filtering | CAP-3, CAP-4 | Search | FR-7 |

Each row above is intended to be proposed, specced, planned, and archived as one OpenSpec change before the next begins, so that `openspec/specs/` accumulates the growing source of truth in the same order the system is actually built and testable end-to-end.
