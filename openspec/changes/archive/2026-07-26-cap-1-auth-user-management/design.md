## Context

CAP-0 established the project skeleton with 6 service stubs, a shared package, Docker Compose, and an nginx gateway. The Identity Service currently exposes only a health endpoint. Every downstream capability (CAP-2 through CAP-7) requires authenticated users and verifiable JWT tokens. This capability implements the full auth surface inside the Identity Service.

The Identity Service owns the `identity` PostgreSQL schema (created in `docker/postgres/init.sql`). The shared package (`@taskflow/shared`) already provides config loading, structured logging, OpenTelemetry bootstrap, and event publisher/subscriber interfaces. The shared package will be extended with JWT, password-hashing, and auth-middleware modules that all services will use.

ADR-005 governs this capability: self-issued JWT via a dedicated Identity Service, with short-lived access tokens, rotating opaque refresh tokens, and a JWKS endpoint for downstream validation. Password hashing uses salted bcrypt. No social login, MFA, or Azure AD B2C integration — those are deferred.

## Goals / Non-Goals

**Goals:**
- Implement user registration with email verification and duplicate-email protection
- Implement login/logout with JWT access + rotating refresh token issuance and revocation
- Implement password reset flow (request → confirm → revoke tokens)
- Implement profile management (display name, avatar, email change with re-verification)
- Define the `users` and `refresh_tokens` tables in the `identity` schema
- Add JWT signing/validation and JWKS endpoint to the shared package
- Add bcrypt password hashing to the shared package
- Add auth middleware for downstream services to the shared package
- Publish `user.registered` and `user.verified` events
- All unit and integration tests pass

**Non-Goals:**
- Social login, MFA, Azure AD B2C integration (deferred per ADR-005)
- Azure deployment / CI/CD pipeline changes
- Frontend auth screens (separate UI concern)
- Email sending implementation (stub/mock in dev; real SMTP is a later concern)

## Decisions

### Decision 1: JWT structure — short-lived access token (15 min) + opaque rotating refresh token

**Choice:** Access token is a signed JWT (RS256) containing `sub`, `email`, `iat`, `exp`. Refresh token is an opaque random string, stored as a bcrypt hash in the `refresh_tokens` table, with a 30-day expiry.

**Why:** RS256 allows any service to validate the access token using only the public key (no shared secret), satisfying the defense-in-depth requirement in ADR-005. Opaque refresh tokens prevent token-replay attacks and allow server-side revocation.

**Alternatives considered:**
- Symmetric HMAC tokens — rejected because every service would need the signing secret, increasing blast radius if one service is compromised.
- Long-lived access tokens — rejected because they can't be revoked without a server-side check, defeating the purpose of stateless validation.

### Decision 2: Password hashing — bcrypt with cost factor 12

**Choice:** Use bcrypt via the `bcryptjs` library (pure JS, no native dependency needed for Docker builds). Cost factor 12 (configurable via env).

**Why:** bcrypt is the industry standard for password hashing with built-in salting. `bcryptjs` avoids native compilation issues in Alpine containers.

**Alternatives considered:**
- argon2 — stronger against GPU attacks, but requires native compilation which complicates Docker builds. Can be adopted later if needed.
- scrypt — acceptable, but bcrypt is more widely reviewed and has better library support in Node.js.

### Decision 3: Email verification and password reset tokens — stored in dedicated tables

**Choice:** `email_verification_tokens(user_id, token_hash, expires_at, used_at)` and `password_reset_tokens(email, token_hash, expires_at, used_at)`. Tokens are single-use, time-limited, and hashed before storage.

**Why:** Storing hashed tokens prevents database compromise from yielding usable tokens. Single-use prevents replay. Time-limiting reduces exposure window.

**Alternatives considered:**
- JWT-based verification/reset tokens — rejected because they can't be revoked or marked used without a server-side check, and storing a blacklist defeats the purpose.

### Decision 4: Account enumeration protection — uniform error responses

**Choice:** Registration and password reset always return the same success message regardless of whether the email exists. Login returns a generic "invalid email or password" message.

**Why:** Prevents attackers from enumerating valid email addresses. Required by the decomposition requirements.

### Decision 5: Auth middleware — JWT validation in the shared package

**Choice:** Add a `createAuthMiddleware()` function to `@taskflow/shared` that extracts and validates the JWT from the `Authorization: Bearer <token>` header, attaches the decoded payload to the request context, and returns 401 on failure. Each service imports and applies this middleware to its protected routes.

**Why:** Centralizes token validation logic so every service validates consistently. The middleware uses the JWKS endpoint (served by Identity Service) to fetch and cache the public key.

### Decision 6: Events — publish via existing shared EventPublisher interface

**Choice:** Use the `EventPublisher` interface from `@taskflow/shared`. The Identity Service publishes `user.registered` and `user.verified` events. The outbox implementation (ADR-004/ADR-008) is deferred to the first capability that needs reliable async delivery — for now, events are published in-process and logged.

**Why:** Keeps this capability focused on auth logic. The event interfaces are already defined in the shared package. The outbox poller is a cross-cutting infrastructure concern that can be added when CAP-2 starts consuming events.

## Risks / Trade-offs

- **[Risk] JWT signing key management in production** → Mitigated by using asymmetric keys (RS256). The private key is configured via environment variable and never stored in source. JWKS endpoint exposes only the public key.

- **[Risk] Refresh token table growth** → Mitigated by the 30-day expiry and automatic cleanup on password change. A background cleanup job is not in scope for this capability but should be added in production hardening.

- **[Risk] Email sending not implemented** → Verification and password-reset tokens are generated and logged but not actually emailed. This is acceptable for local dev and testing. A real email provider integration is a later concern.

- **[Trade-off] No rate limiting on auth endpoints** → Rate limiting is the gateway's responsibility (ADR-006) and is not implemented at the service level in this capability. Acceptable for the pilot deployment profile.

## Migration Plan

1. Add DDL migrations for `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens` tables to the `identity` schema
2. Implement the auth modules in the shared package
3. Implement Identity Service endpoints
4. Write unit tests for auth logic and integration tests against the PostgreSQL schema
5. Verify `npm run build` and `npm test` pass
6. Docker Compose rebuild and manual verification of auth endpoints via gateway

No rollback strategy needed — this is additive to an existing stub service with no production consumers yet.
