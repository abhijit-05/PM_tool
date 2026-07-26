## 1. Repository Layout and Root Configuration

- [x] 1.1 Create root `package.json` with npm workspaces configuration for all services and the frontend
- [x] 1.2 Create root `tsconfig.json` as the base TypeScript configuration extended by all services
- [x] 1.3 Create root `.gitignore` covering `node_modules/`, `dist/`, `.env`, and other standard exclusions
- [x] 1.4 Create `.env.example` at the repository root documenting all required environment variables with placeholder values and comments

## 2. Shared Cross-Cutting Package

- [x] 2.1 Create `packages/shared/` with its own `package.json` and `tsconfig.json`
- [x] 2.2 Implement config loading module in shared package (reads environment variables, validates required vars, fails fast on missing)
- [x] 2.3 Implement structured JSON logging module in shared package (service name, timestamp, log level, message, trace correlation)
- [x] 2.4 Implement OpenTelemetry bootstrap module in shared package (tracer provider initialization, OTLP exporter, `traceparent` header propagation)
- [x] 2.5 Define `EventPublisher` and `EventSubscriber` TypeScript interfaces in shared package (transport-agnostic, no concrete implementation)
- [x] 2.6 Export all shared modules from the package entry point

## 3. Backend Service Skeletons

- [x] 3.1 Create `services/identity/` with `package.json`, `tsconfig.json`, `Dockerfile`, and `src/index.ts` entry point
- [x] 3.2 Create `services/workspace/` with `package.json`, `tsconfig.json`, `Dockerfile`, and `src/index.ts` entry point
- [x] 3.3 Create `services/board/` with `package.json`, `tsconfig.json`, `Dockerfile`, and `src/index.ts` entry point
- [x] 3.4 Create `services/task/` with `package.json`, `tsconfig.json`, `Dockerfile`, and `src/index.ts` entry point
- [x] 3.5 Create `services/notification/` with `package.json`, `tsconfig.json`, `Dockerfile`, and `src/index.ts` entry point
- [x] 3.6 Create `services/search/` with `package.json`, `tsconfig.json`, `Dockerfile`, and `src/index.ts` entry point
- [x] 3.7 Each service entry point initializes config, structured logging, and OpenTelemetry at startup
- [x] 3.8 Each service exposes a `GET /health` endpoint returning `{"status":"ok","service":"<name>"}` without authentication
- [x] 3.9 Each Dockerfile uses a multi-stage build: build stage with Node.js, production stage with minimal runtime image

## 4. Frontend Skeleton

- [x] 4.1 Create `frontend/` directory with a Vite + React + TypeScript project scaffold (using `npm create vite` or manual setup)
- [x] 4.2 Configure frontend to call the API gateway (not services directly) per TDD §6
- [x] 4.3 Add a placeholder home page that renders without error

## 5. Docker Compose Local Environment

- [x] 5.1 Create `docker-compose.yml` at the repository root defining all six backend services, the frontend, and a PostgreSQL instance
- [x] 5.2 Configure PostgreSQL with an init script that creates schemas: `identity`, `workspace`, `board`, `task`, `notification`, `search`
- [x] 5.3 Each backend service container gets its own `search_path` connection parameter pointing to its schema
- [x] 5.4 Each service container receives configuration via `env_file` pointing to `.env`
- [x] 5.5 Add health check configurations to each service container in Docker Compose
- [x] 5.6 Define named volumes for PostgreSQL data persistence across restarts

## 6. API Gateway Routing

- [x] 6.1 Create `gateway/` directory with an nginx configuration file
- [x] 6.2 Configure nginx to route `/api/identity` to the identity service, `/api/workspaces` to workspace, `/api/boards` to board, `/api/tasks` to task, `/api/notifications` to notification, `/api/search` to search
- [x] 6.3 Configure nginx to return 404 for unknown path prefixes
- [x] 6.4 Create a `Dockerfile` for the nginx gateway container
- [x] 6.5 Add the gateway service to `docker-compose.yml` as the single entry point on a documented local port

## 7. Build, Test, and Start Commands

- [x] 7.1 Add `build` script to root `package.json` that builds all services and the frontend via npm workspaces
- [x] 7.2 Add `test` script to root `package.json` that runs all service and frontend tests
- [x] 7.3 Add `start` script to root `package.json` that runs `docker compose up`
- [x] 7.4 Verify `npm run build` succeeds on a clean checkout
- [x] 7.5 Verify `npm test` runs and reports success with at least one passing smoke test

## 8. Smoke Tests

- [x] 8.1 Write a smoke test in the shared package that validates the config module loads without crashing
- [x] 8.2 Write a smoke test in at least one service that validates the health endpoint returns 200 with correct JSON body
- [x] 8.3 Write a failing test that demonstrates non-zero exit code on test failure (then remove or skip it)

## 9. Final Validation

- [x] 9.1 Run `npm run build` and confirm zero errors
- [x] 9.2 Run `npm test` and confirm all tests pass
- [x] 9.3 Start Docker Compose with `docker compose up` and confirm all containers reach healthy state
- [x] 9.4 Verify each service's health endpoint returns 200 via the gateway
- [x] 9.5 Verify unknown gateway prefix returns 404
- [x] 9.6 Confirm `.env` is gitignored and `.env.example` is committed
