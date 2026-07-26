# TaskFlow — Technical Design Document (TDD)

**Version:** 1.1
**Status:** Draft
**Inputs:** `01-requirements.md`
**Outputs consumed by:** ADRs (detail on individual decisions), `05-feature-decomposition.md`

> **Two topologies are described in this document.** §7 is the production target. §7a is the **pilot profile that v1 actually deploys**, recorded in ADR-008. Where they differ, §7a is what gets built. Read both before deploying anything.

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

## 1a. Implementation Stack

| Layer | Choice | Decision |
|---|---|---|
| Backend services | TypeScript on Node.js, one package and container image per service | ADR-007 |
| Frontend | React SPA with Vite, React Query for server state | §6 |
| Database | PostgreSQL, one schema per service | ADR-003 |
| Async transport | Service Bus topics (production) / PostgreSQL outbox with poller (pilot) | ADR-004 |
| Gateway | Azure API Management | ADR-006 |
| Compute | Azure Container Apps | ADR-002 |
| Observability | OpenTelemetry to Application Insights | §5 |
| CI | GitHub Actions, one pipeline per service | §5 |
| Infrastructure as code | Bicep | §7 |

Cross-cutting concerns — configuration loading, logging, OpenTelemetry bootstrap, JWT validation, event publishing and subscribing — live in internal shared packages consumed by each service. Domain logic is never shared between services; doing so would erode the boundaries ADR-001 establishes.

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

- **AuthN/AuthZ:** Identity Service issues short-lived JWT access tokens + rotating refresh tokens. Every downstream service independently validates the JWT signature (shared JWKS endpoint) and enforces workspace-membership checks against its own membership lookup before returning data — defense in depth beyond the gateway check (NFR-1, NFR-5). Membership lookups are cached **in-process**; there is no shared cache tier (ADR-008).
- **Async messaging:** Asynchronous, event-driven, at-least-once, with retry and a dead-letter destination, and consumers subscribing independently of producers (ADR-004). Production transport is Azure Service Bus topics/subscriptions per event family with competing consumers; the pilot uses a transactional outbox in PostgreSQL with a poller. Services publish and consume through transport-agnostic interfaces, so the transport is swappable without touching domain logic.
- **Observability:** OpenTelemetry SDK in every service, exporting to Azure Monitor / Application Insights; correlation via `traceparent` header propagated from the gateway.
- **Config & secrets:** Configuration is read from the environment; no secret values live in source or container images. Production uses Azure Key Vault referenced via managed identity. The pilot uses Container App secrets, introducing Key Vault only where a scenario requires it (ADR-008).
- **CI/CD:** Each service has its own pipeline (GitHub Actions) — build, test, container image push to Azure Container Registry, deploy to Azure Container Apps via `az containerapp update`, with environment promotion (dev → staging → prod).
- **Infra as code:** Bicep (or Terraform) templates per environment, checked into the repo, so the agent's deployment step is reproducible.

## 6. Frontend

React SPA (Vite), calling the API Gateway only (never services directly). State: server data via React Query; local/UI state via component state. Auth tokens held in memory + refresh via httpOnly cookie or secure storage, per ADR-005. Hosted on Azure Static Web Apps, which also gives free global CDN + easy CI integration.

Primary views: Login/Register, Workspace switcher, Board list, Board detail (Kanban columns + drag/drop), Task detail panel (comments, activity, assignees), Notifications panel, Global search.

## 7. Deployment Topology (Azure)

- **Compute:** Azure Container Apps environment per non-prod/prod stage; each microservice = one Container App, independently scaled (KEDA-based autoscale rules, e.g. on HTTP concurrency or Service Bus queue length).
- **Data:** Azure Database for PostgreSQL – Flexible Server (one logical database per service, or one server with per-service schemas for the test-harness scale).
- **Cache:** Azure Cache for Redis (rate limiting, session lookups). *Not deployed in the pilot — see §7a.*
- **Messaging:** Azure Service Bus (topics: `workspace-events`, `task-events`). *Not deployed in the pilot — see §7a.*
- **Storage:** Azure Blob Storage (avatars; future attachments).
- **Edge:** Azure API Management (gateway) + Azure Static Web Apps (frontend) + Azure Front Door (optional, TLS/WAF) in front of both.
- **Identity:** Self-issued JWT (Identity Service) for v1, to keep the agent-buildable surface self-contained; ADR-005 records why Azure AD B2C was considered and deferred.
- **Secrets:** Azure Key Vault + managed identities for all service-to-resource auth.

## 7a. Pilot Deployment Profile (what v1 actually deploys)

Recorded in full in **ADR-008**. The application architecture is unchanged — six independently deployable services, per-service data ownership, event-driven side effects, one gateway entry point. Only the hosting profile differs.

The governing principle: **no component that bills while idle.** The pilot's constraint is not traffic volume but the cost of existing, so anything charged per hour of uptime is excluded or scaled to zero.

| Component | Production (§7) | Pilot |
|---|---|---|
| Frontend | Static Web Apps + optional Front Door | Static Web Apps, free tier. No Front Door |
| Backend services | Container Apps, multiple replicas | Container Apps, consumption plan, **min replicas 0** |
| Gateway | API Management, provisioned tier | API Management, **consumption tier** |
| Database | PostgreSQL Flexible Server, zone-redundant HA | One Flexible Server, burstable, schema per service, **stopped when idle** |
| Async transport | Service Bus topics | **PostgreSQL outbox + poller** (ADR-004 amendment) |
| Cache | Azure Cache for Redis | **None.** In-process caching only |
| Secrets | Key Vault + managed identity | Container App secrets |
| Observability | App Insights | App Insights free allocation, sampling on |
| Teardown | n/a | Infrastructure definitions **must** support full teardown, not only deploy |

### Consequences the reader should expect

- Cold starts on the first request after idle, at the gateway and at every service.
- The environment is not continuously available: the database is deliberately stopped between sessions and must be started before use.
- Eventual consistency lags by a poll interval rather than milliseconds.
- NFR-2, NFR-3 and NFR-4 are **explicitly relaxed** and cannot be validated during the pilot. See ADR-008 for exactly what is and is not met.

Moving to §7 is deliberate reversal work: restore Redis, provision Service Bus and swap the transport implementation, raise the gateway and database tiers, and enable replicas and HA. That work is real and must be planned, not assumed.

## 8. Non-Functional Mapping

| NFR | Design response | Met in pilot? |
|---|---|---|
| NFR-2 Availability | Multiple replicas per Container App, health probes, PostgreSQL Flexible Server zone-redundant HA (prod) | **No** — single replica, no HA, database stopped between sessions |
| NFR-3 Performance | Redis caching of hot reads (workspace membership), pagination on all list endpoints | **Partially** — pagination yes; no cache tier, so latency targets are not guaranteed |
| NFR-4 Scalability | Stateless services + KEDA autoscaling per service independently | **Partially** — services are stateless and scale rules exist, but are never load-tested |
| NFR-7 Observability | OpenTelemetry + App Insights, correlated trace IDs end-to-end | Yes, within the free allocation with sampling |
| NFR-8 Portability | Docker Compose for local dev; Bicep for Azure; same container images in both | Yes |

The "met in pilot" column reflects the profile in §7a and ADR-008. An unmet NFR here is a deliberate, recorded relaxation for the pilot — not an outstanding defect, and not something to quietly design around.

## 9. Open Questions Deferred to ADRs

- Compute platform choice (Container Apps vs AKS) → ADR-002
- Database-per-service vs shared database → ADR-003
- Sync vs async communication pattern → ADR-004
- Identity/auth approach → ADR-005
- Gateway technology → ADR-006
- Backend language and runtime → ADR-007
- Hosting profile under a constrained pilot budget → ADR-008 (amends ADR-002, ADR-004, ADR-006)

Still open, and deliberately not decided here:

- Infrastructure-as-code tool. §1a records Bicep as the choice on Azure-native grounds; if that is contested it needs its own ADR rather than a change to this table.
