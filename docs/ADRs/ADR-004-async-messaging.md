# ADR-004: Use Azure Service Bus for Asynchronous Inter-Service Events

**Status:** Accepted
**Date:** 2026-07-25
**Related requirements:** FR-6, NFR-4
**Depends on:** ADR-001, ADR-003

## Context

Several cross-service side effects should not block the request that triggers them: assigning a task should notify a user without the assignment API waiting on email delivery (FR-6.4); Search Service's index needs to stay in sync with Task/Board changes without those services knowing Search exists. We need a consistent pattern for these cross-service, non-blocking interactions.

## Decision

Use **Azure Service Bus** with topics/subscriptions as the async backbone. Producing services (Task, Board, Workspace) publish domain events (`task.assigned`, `task.status_changed`, `board.deleted`, etc.) to topics; consuming services (Notification, Search) subscribe independently. Each service defines its own event contracts (versioned, additive-only where possible).

## Consequences

**Positive**
- Decouples producers from consumers — Task Service does not need to know Notification or Search exist, satisfying loose coupling from ADR-001.
- Satisfies FR-6.4 (non-blocking notifications) directly.
- Supports competing-consumer scaling and dead-lettering, so a slow/broken consumer doesn't block producers or lose events.
- Enables KEDA autoscaling of consumers based on queue depth (ties into ADR-002).

**Negative / trade-offs**
- Introduces eventual consistency: a search result or notification may lag the triggering write by up to a few seconds.
- Adds an operational dependency (Service Bus namespace, topic/subscription management) and a new failure mode (dead-lettered messages) that must be monitored (NFR-7).
- Event schema changes require care (consumer/producer versioning discipline) — captured as a convention in the Feature Decomposition rather than tooled/enforced in v1.

## Alternatives Considered

1. **Synchronous REST calls for side effects** (e.g., Task Service calls Notification Service directly and waits) — simpler to reason about, but violates FR-6.4, couples services' availability together, and doesn't scale independently. Rejected.
2. **Azure Event Grid** — good fit for simple pub/sub, but weaker native support for ordered, competing-consumer processing with retries/dead-lettering than Service Bus, which better suits stateful workflows like notification delivery. Rejected.
3. **Outbox pattern with a shared Kafka cluster** — more powerful for very high-throughput event streaming, but disproportionate operational overhead for this project's scale. Rejected for v1.
