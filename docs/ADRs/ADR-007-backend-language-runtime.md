# ADR-007: Use TypeScript on Node.js for Backend Services

**Status:** Accepted
**Date:** 2026-07-26
**Related requirements:** C1, C3, NFR-7, NFR-8
**Depends on:** ADR-001, ADR-002

## Context

The TDD specifies the frontend (React SPA with Vite), the database (PostgreSQL), the messaging backbone, the gateway, the compute platform, and the observability stack. It does not name a language or runtime for the six backend services. Every service skeleton, dependency manifest, test harness and container image depends on that choice, so it must be recorded before scaffolding begins.

The project's purpose is to evaluate an autonomous coding agent building a system end to end. That makes the number of distinct toolchains a first-order concern: each additional language adds its own package manager, test runner, linter, build step and container base image for the agent to scaffold correctly and for a reviewer to verify.

Scale-to-zero on Azure Container Apps (ADR-002) also makes container image size and cold-start time architecturally relevant rather than merely a preference.

## Decision

Use **TypeScript on Node.js** for all six backend services, with the same language and package tooling as the frontend.

Each service remains an independent package with its own manifest, dependencies, tests and container image, preserving the independent-deployability property required by ADR-001. Shared cross-cutting concerns — configuration loading, logging, OpenTelemetry bootstrap, JWT validation, event contracts — live in internal shared packages consumed by each service, not in a shared runtime process.

## Consequences

**Positive**
- One language across the entire stack: a single package manager, test runner and linter for the agent to establish and for reviewers to read (supports C3's test-harness intent).
- API and event contract types can be shared between frontend and backend as source, removing an entire class of drift between client and server.
- Small container images and fast cold starts, which directly benefits scale-to-zero under ADR-002.
- Mature first-party Azure SDKs for PostgreSQL clients, Blob Storage, Key Vault and Service Bus, plus first-class OpenTelemetry instrumentation (NFR-7).
- Docker base images are small and widely available, keeping local Compose startup fast (NFR-8).

**Negative / trade-offs**
- Single-threaded request handling per process. Acceptable here because the workload is I/O-bound CRUD and messaging; any CPU-bound work would need to be moved out of the request path.
- TypeScript types are erased at runtime, so every external boundary — HTTP request bodies, event payloads, environment configuration — requires explicit runtime validation rather than relying on the type system.
- Cold starts are slower than a compiled language, which is visible under scale-to-zero after an idle period.
- Sharing internal packages across services introduces a coupling point that must be kept to cross-cutting concerns only; domain logic must never be shared, or service boundaries erode.

## Alternatives Considered

1. **Python with FastAPI** — excellent developer experience, strong Azure SDK support, good OpenTelemetry integration. Rejected because it introduces a second language and toolchain alongside the TypeScript frontend, and offers no way to share contract types with the client.
2. **Go** — the best cold-start and image-size characteristics of the options, which suits scale-to-zero well. Rejected because it requires substantially more boilerplate per service, shares no types with the frontend, and adds a toolchain the agent must scaffold from scratch.
3. **.NET** — the strongest Azure integration of any option and a natural fit for an Azure-native constraint. Rejected on toolchain weight: larger images and slower cold starts work against scale-to-zero, and it adds a second ecosystem for no compensating benefit at this scale.
4. **Java with Spring Boot** — mature and well understood, but the heaviest startup profile of the candidates. Rejected as the poorest fit for scale-to-zero.
5. **Different languages per service** — theoretically permitted by ADR-001's independent-deployability property. Rejected outright: it multiplies toolchains for no benefit and would make the agent's output far harder to review.
