# ADR-006: Use Azure API Management as the API Gateway

**Status:** Accepted
**Date:** 2026-07-25
**Related requirements:** NFR-1, C2
**Depends on:** ADR-001, ADR-002, ADR-005
**Amended by:** ADR-008 (pilot tier)

## Context

With six independently deployed services, the frontend needs a single stable entry point rather than knowing about (and directly calling) each service's address. We also want a consistent place to enforce TLS termination, JWT validation, and rate limiting (NFR-1) without duplicating that logic in every service.

## Decision

Use **Azure API Management (APIM)** as the gateway in front of all backend services. APIM routes by path prefix to each Container App, validates JWTs at the edge using the Identity Service's JWKS endpoint, applies per-route rate limits, and centralizes request logging into Azure Monitor.

## Consequences

**Positive**
- Single public entry point for the frontend, decoupling it from internal service topology and letting services move/scale independently (ties into ADR-001/ADR-002).
- Centralized, consistent enforcement of authentication and rate limiting, reducing duplicated logic per service (NFR-1).
- Native Azure integration (managed identity to reach Container Apps, Azure Monitor logging) keeps the infra footprint within the Azure-native constraint (C2).
- Each service still independently re-validates JWTs (per ADR-005) so the gateway is defense-in-depth, not a single point of authorization failure.

**Negative / trade-offs**
- Adds a managed resource with its own configuration surface (policies, products, APIs) that must be defined as part of infra-as-code.
- Slight added latency per request versus calling services directly (acceptable given NFR-3's targets, which include gateway overhead).

## Pilot Profile Amendment (ADR-008)

The decision above is unchanged: APIM remains the gateway. For the pilot it is deployed on the **consumption tier** rather than a provisioned tier.

The consumption tier retains what this ADR actually requires — path-prefix routing to each Container App, JWT validation at the edge against the Identity Service's JWKS endpoint, per-route rate limiting, and Azure Monitor logging. It bills per request instead of per hour, so an idle gateway costs nothing.

Accepted limitations for the pilot: cold-start latency on the first request after an idle period, no virtual network integration, and a longer initial provisioning time. None of these affect the architectural role the gateway plays.

## Alternatives Considered

1. **Custom lightweight gateway service** (e.g., a small Node/Express or YARP reverse proxy we build ourselves) — full control, but reimplements functionality (rate limiting, JWT validation, routing) that APIM provides out of the box, adding unnecessary build surface to a test-harness project. Rejected.
2. **No gateway — frontend calls each service directly** — simplest, but leaks internal topology to the client, complicates CORS/auth per service, and prevents centralized rate limiting. Rejected; does not satisfy NFR-1's consistent-enforcement intent.
3. **Azure Front Door as the sole edge** — good for global routing/WAF/CDN, but lacks APIM's fine-grained API-level policies (per-route JWT validation, request transformation). Retained as an *optional* additional layer in front of APIM for WAF/CDN (see TDD §7), not a replacement for it.
