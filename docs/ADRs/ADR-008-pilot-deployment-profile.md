# ADR-008: Cost-Constrained Pilot Deployment Profile

**Status:** Accepted
**Date:** 2026-07-26
**Related requirements:** C2, NFR-2, NFR-3, NFR-4, NFR-8
**Depends on:** ADR-001, ADR-002, ADR-003, ADR-004, ADR-006
**Amends:** ADR-002, ADR-004, ADR-006

## Context

TaskFlow exists to evaluate an autonomous coding agent building and deploying a system end to end. It does not serve real users and carries no availability obligation.

The deployment budget for this pilot is fixed and small. The decisive property is not total traffic cost but **idle cost**: several of the managed services named in the TDD bill per hour of existence regardless of whether any request is served. A topology whose baseline is dominated by always-on components will consume the entire budget while sitting unused, before the agent's work has been evaluated at all.

The TDD's topology is the correct production target and should remain on record as such. What is needed is an explicit, separately recorded profile that the pilot deploys instead — so that the difference between "what we would build for production" and "what we are actually running" is visible rather than implied.

## Decision

Define a **pilot deployment profile**, recorded here, which all v1 deployments use. The application architecture is unchanged: six independently deployable services, per-service data ownership, async event-driven side effects, a single gateway entry point. Only the hosting profile changes.

### Principles

1. **No component billed per hour while idle.** Prefer free tiers, then consumption-based billing tied to actual requests.
2. **Scale to zero wherever the platform supports it.** Cold starts are an accepted cost.
3. **One database server, per-service schemas.** Already permitted by ADR-003 and by TDD §7 for test-harness scale.
4. **No component whose only purpose is optimisation.** Caching layers are deferred, not replaced.
5. **Stop or tear down between evaluation sessions.** Idle infrastructure is treated as a defect, not a convenience.
6. **Amend, do not delete.** The production topology stays in the TDD; every pilot deviation is recorded in this ADR.

### Profile

| Component | Pilot profile |
|---|---|
| Frontend | Azure Static Web Apps, free tier |
| Backend services | Azure Container Apps, consumption plan, minimum replicas zero |
| Gateway | Azure API Management, consumption tier |
| Database | One Azure Database for PostgreSQL Flexible Server, burstable tier, one schema per service, **stopped when not in use** |
| Async messaging | Transactional outbox in PostgreSQL with a poller — see the ADR-004 amendment |
| Cache | None. In-process caching only |
| Secrets | Container Apps secrets; Key Vault introduced only if a scenario requires it |
| Observability | Application Insights within its free allocation, with sampling enabled |
| Edge / WAF | None. Azure Front Door excluded entirely |
| Infrastructure as code | Retained, and must support a full teardown, not only a deploy |

### Non-functional requirements explicitly relaxed for the pilot

These are **not met** by the pilot profile, deliberately. They remain requirements for production.

| NFR | Production intent | Pilot reality |
|---|---|---|
| NFR-2 Availability | Multiple replicas, zone-redundant database HA | Single replica, no redundancy, cold starts after idle, database intentionally stopped between sessions |
| NFR-3 Performance | Cached hot reads, latency targets | No cache layer; first request after idle pays cold-start latency. Targets not guaranteed |
| NFR-4 Scalability | Independent autoscaling per service | Scale-out configured but never load-tested |

## Consequences

**Positive**
- Idle cost approaches zero, so the budget is consumed by evaluation activity rather than by uptime.
- The application architecture is untouched: service boundaries, data ownership and event-driven decoupling all remain exactly as designed, so what the agent builds is still the intended system.
- Teardown is a first-class requirement of the infrastructure definitions, which is good practice independently of cost.
- The gap between pilot and production is written down in one place, so nobody mistakes the pilot topology for the target.

**Negative / trade-offs**
- Cold starts are user-visible on every path after an idle period, across the gateway and every service.
- A stopped database means the environment is not continuously available; someone must start it before a session.
- Dropping the cache layer means NFR-3 cannot be validated during the pilot at all — it is deferred, not satisfied.
- Replacing the messaging transport (ADR-004 amendment) means the pilot exercises the outbox implementation rather than the production transport, so the Service Bus integration remains unproven until it is introduced.
- Each amendment is a divergence that must be reversed deliberately when moving to production; the reversal work is real and must not be forgotten.

## Alternatives Considered

1. **Deploy the TDD topology as written** — the correct production answer. Rejected for the pilot: its baseline is dominated by always-on managed components that accrue cost while unused, which would exhaust the budget before the evaluation completed.
2. **Deploy nothing; run only locally under Docker Compose** — free, and adequate for exercising the application. Rejected because deployment is explicitly part of what the pilot evaluates; never deploying leaves the riskiest stage untested.
3. **Consolidate the six services into a single container app** — the cheapest possible hosting. Rejected because it contradicts ADR-001 and would remove the independent-deployability property the pilot is meant to evaluate. Cost savings here come from abandoning the architecture, which is the wrong trade.
4. **Retain the cache on its smallest tier** — modest cost, keeps NFR-3 testable. Rejected: it bills continuously for an optimisation the pilot does not need, violating principle 1 for no evaluation benefit.
5. **Retain a production-grade gateway tier** — better latency and no cold start. Rejected on the same grounds; the consumption tier preserves the gateway's architectural role, which is what ADR-006 actually requires.
