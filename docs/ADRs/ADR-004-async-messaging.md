# ADR-004: Use Azure Service Bus for Asynchronous Inter-Service Events

**Status:** Accepted
**Date:** 2026-07-25
**Related requirements:** FR-6, NFR-4
**Depends on:** ADR-001, ADR-003
**Amended by:** ADR-008 (pilot transport)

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

## Pilot Profile Amendment (ADR-008)

This is the most substantive of the pilot amendments, because it changes an implementation rather than only a tier.

**What is unchanged.** The architectural decision holds in full: cross-service side effects remain asynchronous and event-driven, producers remain unaware of consumers, consumers subscribe independently, delivery is at-least-once with retry and a dead-letter destination, and each service owns its own versioned event contracts.

**What changes.** For the pilot, the transport is a **transactional outbox in PostgreSQL with a poller**, not a Service Bus namespace. A producing service writes its domain event to an outbox table in the same database transaction as the state change. A poller reads unpublished rows and delivers them to each registered consumer, tracking per-consumer offsets so consumers remain independent. Failed deliveries are retried with backoff, and rows exceeding the retry limit move to a dead-letter table.

**Why.** Service Bus topics require a provisioned tier billed continuously, whether or not any event flows. The outbox reuses the PostgreSQL server the pilot already needs, so async messaging adds no new always-on infrastructure. It also gives the pilot a genuine correctness benefit: writing the event in the same transaction as the state change removes the dual-write problem that a direct publish-after-commit has.

**Implementation constraint.** Producers and consumers must depend on a publisher and subscriber interface, never on a transport-specific client. Swapping to Service Bus for production must then be a transport implementation change behind those interfaces, with no change to any service's domain logic. If transport details leak into services, this amendment has been implemented incorrectly.

**Accepted limitations.** Polling adds latency versus push delivery, so eventual consistency is measured in poll intervals rather than milliseconds. Throughput is bounded by the database rather than a broker. The Service Bus integration itself stays unproven until production, and the queue-depth autoscaling trigger noted in the Consequences above is unavailable — see the ADR-002 amendment.

## Alternatives Considered

1. **Synchronous REST calls for side effects** (e.g., Task Service calls Notification Service directly and waits) — simpler to reason about, but violates FR-6.4, couples services' availability together, and doesn't scale independently. Rejected.
2. **Azure Event Grid** — good fit for simple pub/sub, but weaker native support for ordered, competing-consumer processing with retries/dead-lettering than Service Bus, which better suits stateful workflows like notification delivery. Rejected.
3. **Outbox pattern with a shared Kafka cluster** — more powerful for very high-throughput event streaming, but disproportionate operational overhead for this project's scale. Rejected for v1.
