# ADR-005: Self-Issued JWT Authentication via a Dedicated Identity Service

**Status:** Accepted
**Date:** 2026-07-25
**Related requirements:** FR-1, NFR-1, NFR-5
**Depends on:** ADR-001

## Context

TaskFlow needs authentication (FR-1) and per-workspace authorization (NFR-5) enforced consistently across six services and the gateway. Options include building a custom Identity Service that issues JWTs, or delegating identity to a managed provider such as Azure AD B2C.

## Decision

Build a dedicated **Identity Service** that owns user accounts and issues short-lived JWT access tokens plus rotating opaque refresh tokens, validated by JWKS at the API Management gateway and independently re-validated by each downstream service (defense in depth). Workspace-level authorization (role checks) is enforced by the Workspace Service and consulted by other services via a lightweight membership lookup/cache, not encoded permanently in the JWT (to avoid stale-permission tokens after a role change).

## Consequences

**Positive**
- Keeps the entire auth surface inside the system being built and tested — appropriate for a self-contained agent test harness that shouldn't depend on external tenant/app registration setup to run end-to-end.
- Full control over the token/claims shape, refresh flow, and revocation, satisfying FR-1.3 and FR-1.7 without working around a third-party provider's constraints.
- Straightforward to run entirely locally (Docker Compose) for inner-loop development (NFR-8), since it has no external identity-provider dependency.

**Negative / trade-offs**
- The team (or agent) is responsible for correctly implementing password hashing, token rotation, and revocation — security-sensitive code that a managed IdP would otherwise provide out of the box.
- No built-in support for social login, MFA, or enterprise SSO in v1 — acceptable, as none are in the v1 requirements.

## Alternatives Considered

1. **Azure AD B2C** — production-grade, offloads password storage/MFA/social login entirely. Rejected for v1 specifically *because* this project is a self-contained agent test harness: it would require external tenant configuration outside the codebase, making the "build and deploy end-to-end" acceptance criteria (Requirements §10) harder to verify purely from the repo. Revisit for a production-hardening follow-up.
2. **Shared session cookie with a server-side session store (Redis)** — simpler token model, but doesn't fit a stateless multi-service architecture as cleanly as JWT (every service would need to hit Redis on every request rather than validating a signed token locally). Rejected.
