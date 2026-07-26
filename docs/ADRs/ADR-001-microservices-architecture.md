# ADR-001: Adopt a Microservices Architecture over a Monolith

**Status:** Accepted
**Date:** 2026-07-25
**Related requirements:** C1, C3, NFR-4

## Context

TaskFlow needs to be built as a distinct frontend + backend, deployable to Azure, and explicitly serves as a test harness for an autonomous coding agent — meaning the architecture should exercise realistic service boundaries, inter-service communication, and independent deployability rather than a single deployable unit.

A monolithic backend would be faster to build initially and simpler to operate, but would not exercise the scenarios (service boundaries, async messaging, independent scaling, per-service data ownership) that this project is meant to test, and would not satisfy constraint C1.

## Decision

Build the backend as a set of independently deployable microservices, one per bounded context: Identity, Workspace, Board, Task, Notification, Search. Each owns its own data store and is deployed as its own container/service.

## Consequences

**Positive**
- Matches the explicit constraint (C1) and test goal of exercising a realistic microservice system.
- Each service can be developed, tested, deployed, and scaled independently (NFR-4).
- Clear bounded contexts reduce coupling and make the Feature Decomposition (Section 5 of TDD) map cleanly to deployable units.

**Negative / trade-offs**
- More operational overhead than a monolith: multiple deployment pipelines, service discovery, distributed tracing, eventual consistency between services.
- Cross-service transactions are not possible; the system must tolerate eventual consistency (e.g., a task referencing a board that was just deleted) — handled via async events and defensive checks.
- Local development requires running multiple services (mitigated via Docker Compose, NFR-8).

## Alternatives Considered

1. **Modular monolith** — single deployable with strong internal module boundaries. Rejected: does not satisfy C1 and doesn't exercise multi-service deployment, which is a goal of this exercise.
2. **Full microservices with per-entity granularity** (e.g., separate services for comments, labels, activity log) — rejected as over-fragmented for a medium-scope MVP; grouped into Task Service instead to keep the number of services manageable (6 services total).
