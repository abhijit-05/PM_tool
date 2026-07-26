## Context

TaskFlow is a greenfield microservice application. No code, build tooling, or development environment exists yet. The decomposition (CAP-0) requires establishing a buildable, runnable, testable substrate before any domain logic can be implemented.

The governing ADRs constrain the design:
- **ADR-001**: Six independently deployable microservices, each owning its data.
- **ADR-002**: Azure Container Apps as the compute platform; Docker Compose is the local equivalent.
- **ADR-003**: Database-per-service on PostgreSQL; one server with per-service schemas in dev.
- **ADR-007**: TypeScript on Node.js for all backend services; React for frontend.
- **ADR-008**: Pilot profile — consumption plan, scale-to-zero, PostgreSQL outbox, no cache tier. Infrastructure definitions must support full teardown.

The TDD specifies service names (identity, workspace, board, task, notification, search), path prefixes for gateway routing, cross-cutting concerns (config, logging, OTel, JWT validation, event contracts), and the pilot deployment profile.

## Goals / Non-Goals

**Goals:**
- Monorepo layout with six independently-buildable backend service directories and a React frontend directory.
- Per-service package manifests, Dockerfiles, and skeleton entry points.
- Health endpoint per service (unauthenticated, returns success).
- Structured logging and OpenTelemetry tracing bootstrap in every service skeleton.
- Docker Compose definition starting all services and PostgreSQL with per-service schemas.
- API Gateway routing skeleton for local development routing path prefixes to owning services.
- Build, test, and start commands from the repository root.
- At least one passing smoke test; a failing test must produce non-zero exit code.
- `.env.example` documenting every required variable; real `.env` gitignored.
- Transport-agnostic event publisher and subscriber interfaces.

**Non-Goals:**
- Any domain logic, endpoints, or data models (belongs to CAP-1 and later).
- Token issuance, authentication middleware, or JWT validation logic (CAP-1).
- Azure infrastructure-as-code, CI/CD pipelines, or cloud deployment (later concern).
- Production observability configuration beyond in-service bootstrap.
- Azure AD B2C integration or social login.
- Real messaging transport implementation (outbox poller belongs to first event-publishing capability).

## Decisions

### D1: Repository layout — monorepo with per-service packages

**Decision:** Single repository with top-level directories for each service. Each backend service lives in `services/<name>/` with its own `package.json`, `tsconfig.json`, `Dockerfile`, and tests. Frontend lives in `frontend/`. Shared internal packages live in `packages/shared/`.

**Rationale:** A monorepo is standard for this scale (6 services + frontend). It simplifies cross-service refactoring, shared type definitions, and the local development experience. Each service remains independently buildable and deployable per ADR-001 because it has its own manifest and container image.

**Alternatives considered:**
- Multi-repo (one per service): Rejected. Overhead for 6 small services; makes shared types and cross-service refactoring harder.
- Single package with workspace tooling (npm workspaces): Chosen. Provides dependency hoisting and script orchestration while keeping service independence.

### D2: TypeScript and Node.js toolchain

**Decision:** Each service uses TypeScript compiled to JavaScript. Build step: `tsc`. Test runner: `vitest`. Linter: `eslint`. Package manager: `npm`.

**Rationale:** ADR-007 mandates TypeScript on Node.js. Using the same toolchain across all services and the frontend keeps the agent's scaffolding consistent and reviewable.

**Alternatives considered:**
- `tsx` for direct TypeScript execution: Rejected for production builds; acceptable for development but `tsc` compilation ensures type safety in the build artifact.
- `jest` as test runner: Vite's `vitest` is lighter, faster, and integrates natively with the Vite-based frontend. Consistent tooling across frontend and backend.

### D3: Docker Compose for local development

**Decision:** A `docker-compose.yml` at the repository root starts all six backend services, the frontend dev server, and a single PostgreSQL instance. Each service gets its own database schema (not separate servers) per ADR-003's dev profile.

**Rationale:** ADR-008 requires the pilot to support full teardown. Docker Compose is the standard local development tool for containerized services and satisfies NFR-8 (portability). One PostgreSQL server with per-service schemas is explicitly permitted by ADR-003 for dev/staging scale.

**Schema isolation:** On container startup, an init script creates schemas named `identity`, `workspace`, `board`, `task`, `notification`, `search` in the PostgreSQL instance. Each service connects to its own schema via the `search_path` connection parameter.

### D4: Health endpoint implementation

**Decision:** Every backend service exposes `GET /health` returning `200 OK` with a JSON body `{"status":"ok","service":"<name>"}`. No authentication required.

**Rationale:** The decomposition requires a health endpoint per service for Docker Compose health checks and future Container Apps liveness probes. Keeping it unauthenticated and simple avoids coupling infrastructure checks to domain logic.

### D5: Structured logging and OpenTelemetry bootstrap

**Decision:** Each service initializes a shared logging module at startup that:
- Outputs structured JSON to stdout (not human-readable text).
- Includes service name, timestamp, log level, and a trace correlation ID.
- Propagates the `traceparent` header from incoming requests into log output.

OpenTelemetry SDK is initialized at process start with a tracer provider exporting to a configurable OTLP endpoint (defaults to `http://localhost:4318` for local Jaeger or App Insights emulator).

**Rationale:** NFR-7 requires observability. Initializing at startup ensures every request is traced from the first capability onward. The shared package approach (ADR-007's cross-cutting concern packages) avoids duplicating bootstrap code across services.

### D6: API Gateway routing for local development

**Decision:** Use a lightweight reverse proxy (nginx) in Docker Compose as the local API Gateway. Routes path prefixes to owning services:
- `/api/identity` → identity service
- `/api/workspaces` → workspace service
- `/api/boards` → board service
- `/api/tasks` → task service
- `/api/notifications` → notification service
- `/api/search` → search service
- Unknown prefixes return 404.

**Rationale:** The decomposition requires path-prefix routing per TDD §3. Azure API Management is the production gateway (ADR-006), but for local development an nginx container is simpler, faster to start, and requires no Azure credentials. The routing rules are identical; swapping to APIM in deployment is a configuration change, not a code change.

**Alternatives considered:**
- Each service on a separate port, no gateway: Rejected. The decomposition explicitly requires gateway routing.
- Traefik: Heavier than needed for local dev; nginx is sufficient.

### D7: Event publisher and subscriber interfaces

**Decision:** Define TypeScript interfaces in `packages/shared/src/events/` for `EventPublisher` and `EventSubscriber`. No concrete implementation in this capability — the interfaces are the contract. The first capability that publishes an event (CAP-1) implements the PostgreSQL transactional outbox per ADR-004/ADR-008.

```typescript
interface EventPublisher {
  publish<T>(topic: string, event: T): Promise<void>;
}

interface EventSubscriber {
  subscribe<T>(topic: string, handler: (event: T) => Promise<void>): Promise<void>;
}
```

**Rationale:** ADR-004 requires transport-agnostic interfaces. ADR-008 amends the transport to PostgreSQL outbox for the pilot. By defining only interfaces here, CAP-1 (or whichever capability first needs events) provides the implementation without this capability needing to know the transport.

### D8: Configuration management

**Decision:** Each service reads configuration from environment variables. A root `.env.example` documents every variable with placeholder values and comments. The actual `.env` file is gitignored. Docker Compose uses `env_file` to inject variables into each container.

**Rationale:** TDD §5 requires configuration from the environment with no secrets in source. `.env.example` serves as documentation; `.env` is the local runtime configuration. This pattern works for both Docker Compose (local) and Container Apps (pilot deployment).

### D9: Build and test commands

**Decision:** Root `package.json` defines scripts using npm workspaces:
- `npm run build` — builds all services and the frontend.
- `npm test` — runs all service and frontend tests.
- `npm run start` — starts Docker Compose.

Each service also has its own `npm run build`, `npm test` for independent operation.

**Rationale:** The decomposition requires documented commands from the repository root. npm workspaces provide the orchestration layer. Individual service commands preserve independent buildability per ADR-001.

## Risks / Trade-offs

- **[Risk] Shared packages create coupling points.** → Mitigation: Enforce that `packages/shared` contains only cross-cutting concerns (config, logging, OTel, event interfaces). Domain logic is never shared. Lint rule or review gate can enforce this.
- **[Risk] nginx gateway config drifts from production APIM.** → Mitigation: Document the routing rules in the design doc and in the nginx config comments. When deploying to Azure, the same path prefixes are configured in APIM. No domain logic changes.
- **[Trade-off] One PostgreSQL server with schemas vs. separate servers.** → Accepted. ADR-003 explicitly permits this for dev/staging. Production may use separate servers per ADR-003, but that is a deployment concern, not a scaffolding concern.
- **[Trade-off] vitest over jest.** → Accepted. Vitest is faster and integrates with the Vite frontend. If a team prefers jest, migration is straightforward since tests are minimal scaffolding tests.

## Migration Plan

Not applicable — greenfield. No existing code to migrate.

## Open Questions

None. All design decisions are resolved by the governing ADRs and the decomposition.
