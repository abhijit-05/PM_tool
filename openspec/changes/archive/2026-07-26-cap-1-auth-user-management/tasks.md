## 1. Database schema

- [x] 1.1 Add DDL migration file for identity schema: `users`, `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens` tables
- [x] 1.2 Update `docker/postgres/init.sql` to run the migration on container start
- [x] 1.3 Add `pg` and `@types/pg` dependencies to identity service and shared package

## 2. Shared package — password hashing

- [x] 2.1 Add `bcryptjs` and `@types/bcryptjs` to shared package dependencies
- [x] 2.2 Create `packages/shared/src/password.ts` with `hashPassword(plain)` and `comparePassword(plain, hash)` functions
- [x] 2.3 Write unit tests for password hashing (hash, compare, wrong password)
- [x] 2.4 Export password functions from `packages/shared/src/index.ts`

## 3. Shared package — JWT utilities

- [x] 3.1 Add `jose` dependency to shared package (for RS256 JWT signing/verification)
- [x] 3.2 Create `packages/shared/src/jwt.ts` with functions: `generateKeyPair()`, `signAccessToken(payload, privateKey)`, `verifyAccessToken(token, publicKey)`, `generateRefreshToken()`, `hashToken(token)`
- [x] 3.3 Write unit tests for JWT signing, verification, refresh token generation, and token hashing
- [x] 3.4 Export JWT functions from `packages/shared/src/index.ts`

## 4. Shared package — auth middleware

- [x] 4.1 Create `packages/shared/src/auth-middleware.ts` with `createAuthMiddleware(jwksUri)` that extracts Bearer token, validates JWT, and attaches user to request context
- [x] 4.2 Write unit tests for auth middleware (valid token, missing token, invalid token, expired token)
- [x] 4.3 Export auth middleware from `packages/shared/src/index.ts`

## 5. Identity service — registration

- [x] 5.1 Add database connection module to identity service (`services/identity/src/db.ts`) using `pg` pool
- [x] 5.2 Create `services/identity/src/routes/register.ts` with `POST /register` endpoint
- [x] 5.3 Implement registration logic: validate email uniqueness (non-enumerating), validate password complexity, hash password, insert user, generate verification token, publish `user.registered` event
- [x] 5.4 Write unit tests for registration (success, duplicate email, weak password)

## 6. Identity service — email verification

- [x] 6.1 Create `services/identity/src/routes/verify.ts` with `POST /verify` endpoint
- [x] 6.2 Implement verification logic: validate token, check expiry/usage, mark user as verified, mark token as used, publish `user.verified` event
- [x] 6.3 Write unit tests for verification (valid token, expired token, used token)

## 7. Identity service — login

- [x] 7.1 Create `services/identity/src/routes/login.ts` with `POST /login` endpoint
- [x] 7.2 Implement login logic: find user by email, compare password, check email verification status, generate JWT access token, generate and store refresh token, return both tokens
- [x] 7.3 Write unit tests for login (valid credentials, invalid credentials, unverified email)

## 8. Identity service — token refresh

- [x] 8.1 Create `services/identity/src/routes/refresh.ts` with `POST /refresh` endpoint
- [x] 8.2 Implement refresh logic: validate refresh token, check expiry/revocation, revoke old token, issue new access + refresh tokens (rotation), detect token reuse and revoke all user tokens
- [x] 8.3 Write unit tests for refresh (valid token, expired token, revoked token, token reuse detection)

## 9. Identity service — logout

- [x] 9.1 Create `services/identity/src/routes/logout.ts` with `POST /logout` endpoint
- [x] 9.2 Implement logout logic: revoke the provided refresh token
- [x] 9.3 Write unit tests for logout

## 10. Identity service — password reset

- [x] 10.1 Create `services/identity/src/routes/password-reset.ts` with `POST /password-reset/request` and `POST /password-reset/confirm` endpoints
- [x] 10.2 Implement request logic: generate reset token, hash and store, return uniform response (non-enumerating)
- [x] 10.3 Implement confirm logic: validate token, check expiry/usage, hash new password, update user, revoke all refresh tokens
- [x] 10.4 Write unit tests for password reset (request success, confirm success, invalid/expired token)

## 11. Identity service — profile management

- [x] 11.1 Create `services/identity/src/routes/profile.ts` with `GET /me` and `PATCH /me` endpoints (protected by auth middleware)
- [x] 11.2 Implement profile get: return user profile from JWT subject
- [x] 11.3 Implement profile update: update display name, avatar, or email; email change marks account unverified and triggers re-verification
- [x] 11.4 Write unit tests for profile (get success, update name/avatar, email change triggers re-verification)

## 12. Identity service — JWKS endpoint

- [x] 12.1 Create `services/identity/src/routes/jwks.ts` with `GET /.well-known/jwks.json` endpoint
- [x] 12.2 Generate RSA key pair on startup and serve the public key in JWKS format
- [x] 12.3 Write unit tests for JWKS endpoint

## 13. Identity service — route wiring and startup

- [x] 13.1 Wire all route modules into the identity service Express app with appropriate middleware
- [x] 13.2 Add database pool initialization and graceful shutdown
- [x] 13.3 Update identity service `package.json` with new dependencies (`pg`, `bcryptjs`, `jose`)
- [x] 13.4 Update `.env.example` with `JWT_PRIVATE_KEY` and `JWT_KID` variables

## 14. Integration tests

- [x] 14.1 Write integration test for full registration → verification → login → access profile flow
- [x] 14.2 Write integration test for refresh token rotation and revocation
- [x] 14.3 Write integration test for password reset flow end-to-end

## 15. Verification

- [x] 15.1 Run `npm run build` — all workspaces compile with zero errors
- [x] 15.2 Run `npm test` — all existing and new tests pass
- [x] 15.3 Docker Compose rebuild — identity service starts healthy
- [x] 15.4 Manual verification: register a user via gateway, login, access profile
