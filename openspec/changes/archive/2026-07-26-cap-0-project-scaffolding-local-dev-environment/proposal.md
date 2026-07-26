## Why

TaskFlow has no buildable project structure yet. Every later capability (Auth, Workspace, Board, Task) assumes a working development environment with service skeletons, a test harness, and a local runtime. Without this foundation, no domain logic can be implemented, tested, or validated. This capability must come first because it establishes the substrate all subsequent capabilities build on.

## What Changes

- Establishes a monorepo layout with six independently-buildable backend service directories (identity, workspace, board, task, notification, search) plus a React frontend directory, per ADR-001 and ADR-007.
- Creates per-service package manifests (TypeScript/Node.js), Dockerfiles, and skeleton entry points with health endpoints, structured logging, and OpenTelemetry tracing bootstrap (NFR-7).
- Provides a Docker Compose definition that starts every service and a PostgreSQL instance locally, with per-service database schemas per ADR-003 (NFR-8).
- Adds an API Gateway routing skeleton (e.g. nginx or a lightweight gateway) that routes path prefixes (`/api/identity`, `/api/workspaces`, `/api/boards`, `/api/tasks`, `/api/notifications`, `/api/search`) to owning services, per ADR-006.
- Defines build, test, and start commands executable from the repository root, with at least one passing smoke test and a failing test that produces a non-zero exit code.
- Establishes a `.env.example` documenting all required environment variables with no real values; the real `.env` is gitignored.
- Scaffolds transport-agnostic event publisher and subscriber interfaces so later capabilities depend on abstractions rather than any specific messaging transport (per ADR-004, ADR-008).

## Capabilities

### New Capabilities

- `project-scaffolding`: The buildable, runnable, testable project substrate — repository layout, per-service skeletons, Docker Compose local environment, health endpoints, structured logging, OpenTelemetry tracing, API Gateway routing, build/test/start commands, and configuration management. No domain logic.

### Modified Capabilities

None. This is the first capability; no existing specs exist.

## Impact

- **Code**: New directories and files across the entire repository root. No existing code is modified (greenfield).
- **APIs**: Health endpoints only (one per service). No domain endpoints.
- **Dependencies**: TypeScript/Node.js toolchain, Docker, Docker Compose, PostgreSQL driver, OpenTelemetry SDK packages.
- **Infrastructure**: Docker Compose configuration for local development. No cloud resources provisioned (that belongs to later capabilities or deployment).
- **Testing**: Establishes the test framework and runner. First smoke test validates that the build/test pipeline works end-to-end.
