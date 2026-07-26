## Why

CAP-0 established the project skeleton, but every other capability requires authenticated users and verifiable JWT tokens. Without Auth & User Management, there is no way to register, log in, issue tokens, or protect endpoints. This is the foundational domain capability that CAP-2 through CAP-7 all depend on.

## What Changes

- Add user registration with email verification (duplicate-email rejection must not reveal whether an email is already registered)
- Add login/logout with JWT access + rotating refresh token issuance and revocation
- Add email-verified-gated login (unverified users are rejected with an actionable message)
- Add password reset flow: request → single-use time-limited token → confirm new password → revoke all refresh tokens
- Add profile management: update display name, avatar; email change requires re-verification
- Define the `users` and `refresh_tokens` tables in the `identity` schema
- Define JWT signing, validation, and JWKS endpoint in the shared package
- Add password hashing (salted bcrypt) to the shared package
- Define the auth middleware for downstream services in the shared package
- Publish `user.registered` and `user.verified` events
- Add integration and unit tests for all auth flows

## Capabilities

### New Capabilities
- `auth-user-management`: User registration, email verification, login/logout, token management, password reset, profile management. Owned by Identity Service.

### Modified Capabilities
- `project-scaffolding`: No spec-level requirement changes. The shared package will be extended with JWT and password-hashing modules; existing tests continue to pass.

## Impact

- **Services:** Identity Service (full implementation), shared package (new JWT, password-hashing, auth middleware modules)
- **Database:** `identity` schema gets `users` and `refresh_tokens` tables (DDL in migration files)
- **API:** 9 new endpoints under `/api/identity/` — `POST /register`, `POST /verify`, `POST /login`, `POST /logout`, `POST /refresh`, `POST /password-reset/request`, `POST /password-reset/confirm`, `GET /me`, `PATCH /me`
- **Events:** `user.registered` and `user.verified` published to the shared event bus
- **Gateway:** No routing changes needed — `/api/identity/` already routes to Identity Service
- **Tests:** New unit tests for auth logic, integration tests against a real PostgreSQL schema
- **Security:** Passwords hashed with bcrypt; JWT signing key configured via environment variable; refresh tokens stored as opaque hashes
