# TaskFlow — Requirements Document

**Document type:** Business & Functional Requirements
**Project:** TaskFlow — Team Task & Project Management Platform
**Version:** 1.0
**Status:** Draft for agent test harness
**Audience:** Product, Engineering, Autonomous Coding Agent

---

## 1. Purpose

TaskFlow is a Kanban-style team task and project management application. It is being specified as a **reference project used to evaluate an autonomous coding agent** — this document is the initial brief the agent will be given to independently produce the downstream design and build a working, deployable system.

This document defines *what* the system must do and the constraints it must satisfy. It intentionally avoids implementation detail, which is left to subsequent design work.

## 2. Background & Problem Statement

Small-to-mid-size teams need a lightweight, shared way to organize work into boards and tasks, split into workspaces per team, with visibility into status, ownership, and activity. TaskFlow provides that as a multi-tenant SaaS-style application with a web frontend and a microservice backend.

## 3. Goals

- G1: Let a user sign up, authenticate, and manage their profile.
- G2: Let users create workspaces (teams) and invite/manage members with roles.
- G3: Let workspace members create boards (projects) and organize tasks in status columns.
- G4: Let members create, assign, update, and track tasks through their lifecycle.
- G5: Let members discuss work via comments and see a history of activity.
- G6: Notify members of relevant events (assignment, mentions, due dates) in-app and by email.
- G7: Let members find work quickly via search and filters across their workspace.
- G8: Deploy as an independently-scalable set of services on Azure, suitable for CI/CD.

## 4. Non-Goals (Out of Scope for v1)

- Native mobile apps (web responsive UI only).
- Billing/subscription management.
- Third-party integrations (Slack, GitHub, etc.).
- Time tracking / reporting & analytics dashboards.
- Offline mode / local-first sync.

## 5. Stakeholders & Users

| Role | Description |
|---|---|
| Workspace Owner | Creates a workspace, manages billing-free settings, manages members and roles |
| Workspace Admin | Manages members, boards, and settings within a workspace |
| Member | Creates/edits boards, tasks, comments within workspaces they belong to |
| Guest (view-only) — stretch | Can view boards they're shared on, cannot edit *(optional, not required for v1)* |
| Autonomous Coding Agent | Consumes this document to design and implement the system |

## 6. Functional Requirements

Requirements are grouped by feature area. Each is tagged with a stable ID (FR-x.y) for traceability in later design and planning work.

### FR-1 — Authentication & User Management
- FR-1.1: A visitor can register with email + password. Email must be unique and verified before login (via emailed verification link/token).
- FR-1.2: A registered user can log in and receive a session (token-based).
- FR-1.3: A user can log out, invalidating their session/refresh token.
- FR-1.4: A user can view and edit their profile (name, avatar, email — email change requires re-verification).
- FR-1.5: A user can request a password reset via email.
- FR-1.6: Passwords must be stored using a salted, one-way hash; never logged or returned by any API.
- FR-1.7: Authenticated requests to any other service must present a verifiable token; unauthenticated requests to protected resources are rejected with 401.

### FR-2 — Workspace & Team Management
- FR-2.1: An authenticated user can create a workspace, becoming its Owner.
- FR-2.2: A workspace Owner/Admin can invite a user by email; invited user receives an email with an accept link.
- FR-2.3: An invited user can accept or decline an invitation.
- FR-2.4: A workspace Owner/Admin can assign a role (Owner, Admin, Member) to a workspace member, and remove members (except the last remaining Owner).
- FR-2.5: A user can belong to multiple workspaces and switch between them.
- FR-2.6: A workspace Owner can rename or delete the workspace (delete requires confirmation and cascades to its boards/tasks).

### FR-3 — Board & Project Management
- FR-3.1: A workspace member can create a board within a workspace, with a name and optional description.
- FR-3.2: A board has an ordered set of status columns; a default set (e.g. Backlog, In Progress, Done) is created automatically and is editable.
- FR-3.3: A member can rename, reorder, add, or remove columns on a board they have access to.
- FR-3.4: A member can archive or delete a board (delete requires confirmation).
- FR-3.5: A member can list all boards in a workspace they belong to.

### FR-4 — Task Management
- FR-4.1: A member can create a task on a board, with title (required), description, assignee(s), due date, priority, and initial column.
- FR-4.2: A member can move a task between columns (status change) via drag-and-drop or an explicit action.
- FR-4.3: A member can edit task fields (title, description, assignee, due date, priority, labels).
- FR-4.4: A member can delete a task (soft-delete recommended so activity history is retained).
- FR-4.5: Tasks can be assigned to one or more workspace members.
- FR-4.6: Tasks support labels/tags for categorization.
- FR-4.7: The system must track and expose the task's created/updated timestamps and current column/status.

### FR-5 — Comments & Activity
- FR-5.1: A member can add a comment to a task.
- FR-5.2: A member can edit or delete their own comment.
- FR-5.3: The system records an activity log entry for key task events (created, status changed, assigned, commented, due date changed) visible on the task.
- FR-5.4: A comment can @mention another workspace member.

### FR-6 — Notifications
- FR-6.1: A member is notified (in-app) when: they are assigned a task, they are @mentioned in a comment, a task they're assigned nears/passes its due date, they're invited to a workspace.
- FR-6.2: A member can view a list of their notifications and mark them read/unread.
- FR-6.3: A member can opt in/out of email notifications per event type.
- FR-6.4: Email notifications must be sent asynchronously and must not block the action that triggered them.

### FR-7 — Search & Filtering
- FR-7.1: A member can search tasks by title/description text within a workspace they belong to.
- FR-7.2: A member can filter tasks by assignee, label, priority, status/column, and due date range, within a board or across a workspace.
- FR-7.3: Search and filters must only return results from workspaces the requesting user is a member of.

## 7. Non-Functional Requirements

| Category | Requirement |
|---|---|
| NFR-1 Security | All inter-service and client-service traffic over TLS. AuthN via signed tokens; AuthZ enforced per-workspace (a user must never access data from a workspace they don't belong to). |
| NFR-2 Availability | Target 99.5% monthly availability for the API and frontend in production. |
| NFR-3 Performance | P95 API response time < 400ms for read endpoints, < 800ms for write endpoints, under nominal load. |
| NFR-4 Scalability | Each backend service must scale independently (horizontally) based on load. |
| NFR-5 Multi-tenancy isolation | Data belonging to one workspace must never be readable by members of another workspace. |
| NFR-6 Auditability | Activity log entries are immutable once written. |
| NFR-7 Observability | All services emit structured logs, metrics, and distributed traces correlated by a request/trace ID. |
| NFR-8 Portability | The system must be deployable to Azure using infrastructure-as-code; local development must be possible via containers without cloud dependencies for inner-loop dev. |
| NFR-9 Accessibility | Frontend meets WCAG 2.1 AA for the core task/board flows. |
| NFR-10 Data retention | Deleted workspaces/boards/tasks follow a soft-delete-then-purge policy (purge after 30 days) rather than immediate hard delete. |

## 8. Assumptions

- A1: Email delivery is via a transactional email provider (e.g. SendGrid or Azure Communication Services); the specific provider is a design decision.
- A2: Initial launch targets a single Azure region; multi-region is out of scope for v1.
- A3: The autonomous coding agent has access to provision Azure resources (or an equivalent local/emulated environment) as part of the test.

## 9. Constraints

- C1: Must be built as independently deployable microservices, not a monolith.
- C2: Must target Microsoft Azure as the deployment platform.
- C3: Must have a distinct frontend application and backend services (not server-rendered monolith).

## 10. Acceptance Criteria (Definition of Done for v1)

The v1 system is considered complete when a user can, end-to-end, through the deployed frontend:
1. Register, verify email, and log in.
2. Create a workspace and invite a teammate.
3. Create a board with columns.
4. Create tasks, assign them, move them across columns.
5. Comment on a task and see an activity log update.
6. Receive an in-app and email notification for an assignment.
7. Search/filter tasks within their workspace.
— all while data remains correctly isolated between workspaces, and all services are deployed and running on Azure.

## 11. Traceability

This document's FR/NFR IDs are stable identifiers intended to be referenced by any subsequent design or planning work derived from this document.
