# project-scaffolding Specification

## Purpose
TBD - created by archiving change cap-0-project-scaffolding-local-dev-environment. Update Purpose after archive.
## Requirements
### Requirement: Repository structure
The repository SHALL contain one directory per backend service named in TDD §2, plus a frontend directory, plus a location for infrastructure definitions. Each backend service directory SHALL contain its own dependency manifest, so services remain independently buildable per ADR-001.

#### Scenario: Service directories exist
- **WHEN** the repository is inspected after this capability completes
- **THEN** directories exist for identity, workspace, board, task, notification and search services, and for the React frontend
- **AND** each backend service directory contains its own `package.json` (or equivalent dependency manifest)

#### Scenario: Shared cross-cutting package exists
- **WHEN** the repository is inspected
- **THEN** a shared internal package directory exists containing cross-cutting concerns (config loading, logging, OpenTelemetry bootstrap, event interfaces)
- **AND** no domain logic is present in the shared package

### Requirement: Build, test and start commands
The repository SHALL expose a single documented command for each of build, test and start, executable from the repository root.

#### Scenario: Build command succeeds on clean checkout
- **WHEN** the documented build command is run on a clean checkout
- **THEN** it compiles all services and the frontend without error

#### Scenario: Test command runs green on empty project
- **WHEN** the documented test command is run
- **THEN** it executes the test harness and reports success with at least one passing smoke test

#### Scenario: Failing test produces non-zero exit code
- **WHEN** a test is written to fail
- **THEN** the test command exits with a non-zero exit code, so automation can distinguish pass from fail

### Requirement: Local development environment
The repository SHALL provide a Docker Compose definition that starts every service and its backing dependencies locally, per NFR-8.

#### Scenario: Environment starts from one command
- **WHEN** the documented start command is run
- **THEN** all service containers and a PostgreSQL instance reach a healthy state

#### Scenario: Each service is reachable on its documented local port
- **WHEN** the local environment is running
- **THEN** each backend service is reachable on its assigned local port via the API gateway

#### Scenario: Per-service database isolation
- **WHEN** the local environment is running
- **THEN** each backend service has its own database schema (identity, workspace, board, task, notification, search) and holds credentials only for its own, per ADR-003

### Requirement: Service skeleton baseline
Every backend service SHALL expose a health endpoint and initialise structured logging and OpenTelemetry tracing at startup, per NFR-7.

#### Scenario: Health endpoint responds without authentication
- **WHEN** a running service receives a GET request on its `/health` path
- **THEN** it returns HTTP 200 with a JSON body containing `{"status":"ok","service":"<name>"}`
- **AND** no authentication is required

#### Scenario: Structured logging output
- **WHEN** a service processes a request
- **THEN** log output is structured JSON containing service name, timestamp, log level, and message

#### Scenario: Trace context propagates into logs
- **WHEN** a request carrying a `traceparent` header reaches a service
- **THEN** the same correlation identifier appears in that service's log output for that request

### Requirement: API Gateway routing skeleton
The local environment SHALL route the path prefixes defined in TDD §3 to their owning services, per ADR-006.

#### Scenario: Prefix routing to correct service
- **WHEN** a request is made to a documented path prefix such as `/api/identity` or `/api/tasks`
- **THEN** it reaches the owning service

#### Scenario: Unknown prefix returns not-found
- **WHEN** a request is made to an unrecognized path prefix
- **THEN** the gateway returns a 404 response rather than routing to an arbitrary service

### Requirement: Configuration without embedded secrets
Services SHALL read configuration from the environment, and the repository SHALL contain no secret values, per TDD §5.

#### Scenario: Documented configuration variables
- **WHEN** the repository is inspected
- **THEN** an `.env.example` file exists at the repository root documenting every required variable by name with no real values
- **AND** the real `.env` file is excluded from version control via `.gitignore`

#### Scenario: Services read from environment
- **WHEN** a service starts
- **THEN** it reads its configuration from environment variables and fails fast if required variables are missing

### Requirement: Event publisher and subscriber interfaces
The shared package SHALL define transport-agnostic interfaces for event publishing and subscribing, per ADR-004.

#### Scenario: Event interfaces exist
- **WHEN** the shared package is inspected
- **THEN** TypeScript interfaces for `EventPublisher` (with a `publish` method) and `EventSubscriber` (with a `subscribe` method) are defined
- **AND** no concrete transport implementation is included in this capability

#### Scenario: Services can import event interfaces
- **WHEN** a backend service imports from the shared package
- **THEN** it can reference the `EventPublisher` and `EventSubscriber` types without pulling in transport-specific dependencies

