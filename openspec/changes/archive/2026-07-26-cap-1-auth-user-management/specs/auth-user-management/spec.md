# auth-user-management Specification

## Purpose
Implements user registration, email verification, login/logout, JWT token management, password reset, and profile management. Owned by the Identity Service. Satisfies FR-1.1–FR-1.7, NFR-1, NFR-8.

## ADDED Requirements

### Requirement: User registration
A visitor SHALL be able to register with a unique email and password. The system SHALL send a verification email containing a single-use token. Passwords SHALL be hashed with salted bcrypt before storage.

#### Scenario: Successful registration
- **WHEN** a visitor submits a valid, unused email and a password meeting complexity rules (minimum 8 characters, at least one uppercase, one lowercase, one digit)
- **THEN** a user record is created in an unverified state with the password stored as a bcrypt hash
- **AND** a verification email containing a single-use, time-limited token is sent (or logged in dev mode)
- **AND** a `user.registered` event is published

#### Scenario: Duplicate email
- **WHEN** a visitor submits an email already registered
- **THEN** the request is rejected with a generic error message that does not reveal whether the email exists

#### Scenario: Weak password
- **WHEN** a visitor submits a password that does not meet complexity rules
- **THEN** the request is rejected with a clear message listing the requirements

### Requirement: Email verification
The system SHALL support email verification via single-use, time-limited tokens.

#### Scenario: Valid token
- **WHEN** a user visits the verification link with a valid, unexpired, unused token
- **THEN** their account becomes verified
- **AND** the token is marked as used and cannot be reused

#### Scenario: Expired or used token
- **WHEN** a user visits the verification link with an expired or already-used token
- **THEN** the request is rejected with an actionable error message

#### Scenario: Login before verification
- **WHEN** an unverified user attempts to log in
- **THEN** login is rejected with an actionable message indicating they should verify their email first

### Requirement: Login and session issuance
The system SHALL issue short-lived JWT access tokens and rotating opaque refresh tokens upon successful login.

#### Scenario: Valid credentials
- **WHEN** a verified user submits correct email and password
- **THEN** the system issues a JWT access token (RS256 signed, 15-minute expiry) containing `sub`, `email`, `iat`, `exp` claims
- **AND** an opaque refresh token is generated, hashed, and stored in the `refresh_tokens` table with a 30-day expiry
- **AND** both tokens are returned in the response

#### Scenario: Invalid credentials
- **WHEN** credentials are incorrect (wrong email or wrong password)
- **THEN** the system returns 401 with a generic "invalid email or password" message that does not indicate which field was wrong

#### Scenario: Unverified account
- **WHEN** an unverified user submits correct credentials
- **THEN** the system returns 401 with a message instructing them to verify their email

### Requirement: Token refresh
The system SHALL support refreshing access tokens using a valid refresh token, with rotation.

#### Scenario: Valid refresh token
- **WHEN** a client submits a valid, unexpired, non-revoked refresh token
- **THEN** the old refresh token is revoked
- **AND** a new access token and a new refresh token are issued
- **AND** the new refresh token is stored in the `refresh_tokens` table

#### Scenario: Revoked refresh token
- **WHEN** a client submits a refresh token that has been revoked
- **THEN** the system returns 401 and all refresh tokens for that user are revoked (token reuse detection)

#### Scenario: Expired refresh token
- **WHEN** a client submits an expired refresh token
- **THEN** the system returns 401

### Requirement: Logout and token revocation
The system SHALL support logout by revoking the caller's refresh token.

#### Scenario: Logout
- **WHEN** an authenticated user logs out with a valid refresh token
- **THEN** that refresh token is marked as revoked and can no longer be exchanged for a new access token

### Requirement: Password reset
The system SHALL support password reset via email.

#### Scenario: Reset request
- **WHEN** a user requests a password reset for a registered email
- **THEN** a single-use, time-limited reset token is generated, hashed, and stored
- **AND** a reset email containing the token is sent (or logged in dev mode)
- **AND** the response does not reveal whether the email exists (uniform response)

#### Scenario: Reset completion
- **WHEN** a user submits a valid reset token and a new password meeting complexity rules
- **THEN** the password is updated (bcrypt hashed)
- **AND** all existing refresh tokens for that user are revoked
- **AND** the reset token is marked as used

#### Scenario: Invalid or expired reset token
- **WHEN** a user submits an invalid or expired reset token
- **THEN** the request is rejected with an actionable error message

### Requirement: Profile management
Authenticated users SHALL be able to view and update their profile.

#### Scenario: Get profile
- **WHEN** an authenticated user requests their profile via `GET /me`
- **THEN** the system returns their current profile (email, display name, avatar URL, email verification status)

#### Scenario: Update display name or avatar
- **WHEN** an authenticated user updates their display name or avatar URL
- **THEN** the change is persisted and reflected on next fetch

#### Scenario: Email change requires re-verification
- **WHEN** a user changes their email address
- **THEN** the account is marked as unverified
- **AND** a verification email is sent to the new address
- **AND** the old email remains verified until the new email is verified (or a grace period expires)

### Requirement: JWT validation for downstream services
The Identity Service SHALL expose a JWKS endpoint that downstream services use to validate access tokens without contacting the Identity Service on every request.

#### Scenario: JWKS endpoint serves public keys
- **WHEN** a service requests the JWKS endpoint (`/.well-known/jwks.json`)
- **THEN** the current RSA public key(s) are returned in standard JWKS format

#### Scenario: Access token validation
- **WHEN** a downstream service receives a request with a valid, non-expired JWT access token
- **THEN** the token is validated against the JWKS public key and the request is authorized

#### Scenario: Invalid or expired access token
- **WHEN** a downstream service receives a request with an invalid or expired JWT
- **THEN** the request is rejected with 401

### Requirement: Auth middleware for downstream services
The shared package SHALL provide a reusable auth middleware that extracts and validates the JWT from the `Authorization: Bearer <token>` header and attaches the decoded user context to the request.

#### Scenario: Middleware validates token
- **WHEN** a service applies the auth middleware to a route and receives a request with a valid JWT
- **THEN** the decoded user payload (sub, email) is attached to the request context

#### Scenario: Middleware rejects unauthenticated request
- **WHEN** a service applies the auth middleware and receives a request without a valid JWT
- **THEN** the middleware responds with 401 before the route handler executes
