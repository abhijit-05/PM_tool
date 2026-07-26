# ADR-003: Database-per-Service on Azure Database for PostgreSQL

**Status:** Accepted
**Date:** 2026-07-25
**Related requirements:** NFR-5, NFR-6
**Depends on:** ADR-001

## Context

Each microservice needs a datastore. Options include a single shared database accessed by all services, database-per-service, or a mix of relational and NoSQL stores chosen per service's access patterns.

## Decision

Each service owns an exclusive logical database (schema) on **Azure Database for PostgreSQL – Flexible Server**. No service is permitted to query another service's schema directly; all cross-service data access goes through that service's API or through denormalized data delivered via async events (e.g., Search Service's index).

PostgreSQL is used uniformly (rather than picking a different store per service) because: the data is relational (users, memberships, tasks, comments all have clear foreign-key relationships within their own service), the team/agent only needs to operate one database engine, and PostgreSQL's full-text search covers the Search Service's v1 needs without adding a separate search engine dependency.

## Consequences

**Positive**
- Enforces true service autonomy — a service's schema can change without coordinating with other services, satisfying the spirit of ADR-001.
- Prevents accidental tight coupling via shared tables, which is the most common way "microservices" architectures quietly become distributed monoliths.
- One engine to operate/monitor/back up, simplifying the Azure footprint for a test-harness project.
- PostgreSQL full-text search (`tsvector`) is sufficient for NFR-3-scale search needs (FR-7) without introducing Azure Cognitive Search as an extra moving part.

**Negative / trade-offs**
- No cross-service joins or transactions — the system must tolerate eventual consistency (e.g., Search Service's index lags task updates by the time it takes to process an event).
- Running one Postgres Flexible Server instance per service (rather than one shared server) increases the number of managed resources; mitigated by using one Flexible Server with a database-per-service in dev/staging, and separate servers only where prod isolation is required.

## Alternatives Considered

1. **Single shared database, one schema, tables per domain** — simplest to build, but re-creates a monolith at the data layer and defeats the purpose of ADR-001. Rejected.
2. **Polyglot persistence** (e.g., Mongo for Task Service, Cosmos DB for Notification Service) — offers flexibility but adds operational surface area (multiple engines to run/monitor) without a clear requirement driving it, since all entities here are naturally relational. Rejected for v1; can be revisited per-service if a specific access pattern demands it.
3. **Azure Cognitive Search for the Search Service** — stronger search relevance/features, but unnecessary given FR-7's scope (text + structured filters within a workspace). Rejected for v1; PostgreSQL FTS is the pragmatic choice, revisit if search requirements grow.
