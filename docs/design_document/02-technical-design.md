# TaskFlow — Technical Design Document (TDD)

**Version:** 1.0
**Status:** Draft
**Inputs:** `01-requirements.md`
**Outputs consumed by:** ADRs (detail on individual decisions), `05-feature-decomposition.md`

---

## 1. Architecture Overview

TaskFlow is a microservice application composed of a single-page React frontend and independently deployable backend services, communicating through an API Gateway (synchronous) and a message bus (asynchronous), deployed on Azure Container Apps.

```
                           ┌─────────────────────────┐
                           │  Frontend (React SPA)    │
                           │  Azure Static Web Apps    │
                           └────────────┬─────────────┘
                                        │ HTTPS/REST
                           ┌────────────▼─────────────┐
                           │   API Gateway              │
                           │  Azure API Management      │
                           └──┬───┬───┬───┬───┬───┬───┘
             ┌────────────────┘   │   │   │   │   └───────────────┐
             │                    │   │   │   │                   │
     ┌───────▼──────┐   ┌────────▼───┐│┌──▼─────────┐   ┌────────▼───────┐
     │ Identity Svc  │   │ Workspace  │││ Board Svc   │   │ Task Svc        │
     │ (auth, users) │   │ Svc (teams)│││ (boards/cols)│   │ (tasks/comments)│
     └───────┬───────┘   └─────┬──────┘│└─────┬───────┘   └───────┬────────┘
             │                 │       │      │                   │
             │           ┌─────▼───────▼──────▼───┐        ┌──────▼───────┐
             │           │   Azure Service Bus      │◄──────┤ Notification  │
             │           │   (domain events)        │──────►│ Service       │
             │           └──────────────────────────┘        └──────────────┘
             │
     ┌───────▼───────┐                                       ┌──────────────┐
     │ Azure AD B2C /  │                                      │ Search Svc     │
     │ token issuance  │                                      │ (Postgres FTS) │
     └────────────────┘                                       └──────────────┘

  Each backend service owns its own Azure Database for PostgreSQL (Flexible Server) schema/instance.
  Shared: Azure Cache for Redis (sessions/rate-limit), Azure Blob Storage (avatars/attachments),
  Azure Key Vault (secrets), Azure Monitor + App Insights (observability).
```

## 2. Services

| Service | Responsibility | Owns data | Sync API | Async events |
|---|---|---|---|---|
| **Identity Service** | Registration, login, tokens, password reset, profile | users, credentials, refresh tokens | REST | Publishes `user.registered`, `user.verified` |
| **Workspace Service** | Workspaces, membership, roles, invitations | workspaces, memberships, invitations | REST | Publishes `workspace.member_added`, `workspace.invite_sent`; consumes `user.registered` |
| **Board Service** | Boards, columns | boards, columns | REST | Publishes `board.created`, `board.deleted` |
| **Task Service** | Tasks, comments, activity log, labels | tasks, comments, activity_log, labels | REST | Publishes `task.assigned`, `task.commented`, `task.status_changed`, `task.due_soon`; consumes `board.deleted` |
| **Notification Service** | In-app + email notifications, user preferences | notifications, notification_prefs | REST (read/mark-read) | Consumes `task.assigned`, `task.commented`, `task.due_soon`, `workspace.invite_sent`; sends email via provider |
| **Search Service** | Cross-entity search/filter within a workspace | read-optimized index (Postgres full-text, or materialized view) | REST | Consumes `task.*`, `board.*` to keep index current |

Services communicate synchronously only through the API Gateway or direct service-to-service REST calls for read lookups that must be strongly consistent (e.g. Board Service validating a workspace ID with Workspace Service). All cross-service side effects (notifications, search indexing) are event-driven to keep services loosely coupled — see ADR-004.

## 3. API Gateway

Azure API Management fronts all services: single public HTTPS entry point, per-route rate limiting, JWT validation at the edge (rejecting invalid tokens before they reach services), request/response logging, and routing by path prefix (`/api/identity`, `/api/workspaces`, `/api/boards`, `/api/tasks`, `/api/notifications`, `/api/search`). See ADR-006.

## 4. Data Model (per service, key entities)

**Identity Service**
- `users(id, email, password_hash, display_name, avatar_url, email_verified, created_at)`
- `refresh_tokens(id, user_id, token_hash, expires_at, revoked_at)`

**Workspace Service**
- `workspaces(id, name, owner_user_id, created_at, deleted_at)`
- `memberships(id, workspace_id, user_id, role, created_at)`
- `invitations(id, workspace_id, email, invited_by, role, status, token, expires_at)`

**Board Service**
- `boards(id, workspace_id, name, description, created_by, archived_at, deleted_at)`
- `columns(id, board_id, name, position)`

**Task Service**
- `tasks(id, board_id, column_id, title, description, priority, due_date, created_by, created_at, updated_at, deleted_at)`
- `task_assignees(task_id, user_id)`
- `labels(id, workspace_id, name, color)`
- `task_labels(task_id, label_id)`
- `comments(id, task_id, author_id, body, created_at, edited_at, deleted_at)`
- `activity_log(id, task_id, actor_id, event_type, payload_json, created_at)`

**Notification Service**
- `notifications(id, user_id, type, payload_json, read_at, created_at)`
- `notification_prefs(user_id, event_type, email_enabled)`

Each service owns its schema exclusively; no service reads another's database directly (see ADR-003).

## 5. Cross-Cutting Concerns

- **AuthN/AuthZ:** Identity Service issues short-lived JWT access tokens + rotating refresh tokens. Every downstream service independently validates the JWT signature (shared JWKS endpoint) and enforces workspace-membership checks against its own membership cache/lookup before returning data — defense in depth beyond the gateway check (NFR-1, NFR-5).
- **Async messaging:** Azure Service Bus topics/subscriptions per event family; consumers use competing-consumer pattern with dead-lettering for poison messages.
- **Observability:** OpenTelemetry SDK in every service, exporting to Azure Monitor / Application Insights; correlation via `traceparent` header propagated from the gateway.
- **Config & secrets:** Azure Key Vault, referenced via managed identity — no secrets in source or container images.
- **CI/CD:** Each service has its own pipeline (GitHub Actions) — build, test, container image push to Azure Container Registry, deploy to Azure Container Apps via `az containerapp update`, with environment promotion (dev → staging → prod).
- **Infra as code:** Bicep (or Terraform) templates per environment, checked into the repo, so the agent's deployment step is reproducible.

## 6. Frontend

React SPA (Vite), calling the API Gateway only (never services directly). State: server data via React Query; local/UI state via component state. Auth tokens held in memory + refresh via httpOnly cookie or secure storage, per ADR-005. Hosted on Azure Static Web Apps, which also gives free global CDN + easy CI integration.

Primary views: Login/Register, Workspace switcher, Board list, Board detail (Kanban columns + drag/drop), Task detail panel (comments, activity, assignees), Notifications panel, Global search.

## 7. Deployment Topology (Azure)

- **Compute:** Azure Container Apps environment per non-prod/prod stage; each microservice = one Container App, independently scaled (KEDA-based autoscale rules, e.g. on HTTP concurrency or Service Bus queue length).
- **Data:** Azure Database for PostgreSQL – Flexible Server (one logical database per service, or one server with per-service schemas for the test-harness scale).
- **Cache:** Azure Cache for Redis (rate limiting, session lookups).
- **Messaging:** Azure Service Bus (topics: `workspace-events`, `task-events`).
- **Storage:** Azure Blob Storage (avatars; future attachments).
- **Edge:** Azure API Management (gateway) + Azure Static Web Apps (frontend) + Azure Front Door (optional, TLS/WAF) in front of both.
- **Identity:** Self-issued JWT (Identity Service) for v1, to keep the agent-buildable surface self-contained; ADR-005 records why Azure AD B2C was considered and deferred.
- **Secrets:** Azure Key Vault + managed identities for all service-to-resource auth.

## 8. Non-Functional Mapping

| NFR | Design response |
|---|---|
| NFR-2 Availability | Multiple replicas per Container App, health probes, PostgreSQL Flexible Server zone-redundant HA (prod) |
| NFR-3 Performance | Redis caching of hot reads (workspace membership), pagination on all list endpoints |
| NFR-4 Scalability | Stateless services + KEDA autoscaling per service independently |
| NFR-7 Observability | OpenTelemetry + App Insights, correlated trace IDs end-to-end |
| NFR-8 Portability | Docker Compose for local dev; Bicep for Azure; same container images in both |

## 9. Open Questions Deferred to ADRs

- Compute platform choice (Container Apps vs AKS) → ADR-002
- Database-per-service vs shared database → ADR-003
- Sync vs async communication pattern → ADR-004
- Identity/auth approach → ADR-005
- Gateway technology → ADR-006
