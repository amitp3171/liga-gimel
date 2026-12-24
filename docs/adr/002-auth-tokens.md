# 002. Authentication: short-lived JWTs and rotating refresh tokens

- Status: Accepted
- Date: 2026-12-24

## Context

Users log in from phones and stay logged in for weeks. Logging in must not mean a long-lived credential that JavaScript can read, because one XSS bug would then hand it to an attacker. The API also needs a cheap way to authenticate every request, and a way to end a session (logout, or a stolen token). CLAUDE.md fixes the building blocks: a JWT access token, a rotating refresh token in an httpOnly cookie, and argon2 for passwords.

## Decision

1. **Access token:** a JWT signed with HS256, valid for 15 minutes (`JWT_ACCESS_TTL_SECONDS`), carrying only `sub` (the user ID). It is returned in the response body, and the web app keeps it in memory, never in localStorage. Signing and verifying both pin HS256, so a token cannot choose its own algorithm (`alg: none` or a different key type is rejected).
2. **Refresh token:** 32 random bytes, sent only as the `lg_refresh` cookie with `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, and `Secure` in production. It is valid for 30 days (`REFRESH_TOKEN_TTL_DAYS`), and each rotation starts a new 30 days.
3. **Storage:** a `RefreshToken` table (a tenth table beside the nine in the plan) stores only the SHA-256 hash of each token, with `familyId` (one login session), `expiresAt`, `usedAt` and `revokedAt`. SHA-256 is enough because the token is random, unlike a password.
4. **Rotation with reuse detection:** `POST /api/auth/refresh` claims the presented token with a conditional update (`usedAt IS NULL AND revokedAt IS NULL`) and issues a new token in the same family, in one transaction. If the token was already used, someone copied it, so the whole family is revoked. The revocation is committed before the 401 is returned. Of two concurrent refreshes with the same token, the second waits on the row lock, matches no row and counts as reuse.
5. **Secure by default:** a global guard requires a valid access token on every route. Routes opt out with `@Public()` (auth routes, `/api`, `/health`).
6. **Passwords:** argon2id with the library defaults. Login answers an unknown email and a wrong password with the same 401 and roughly the same time: for an unknown email it still verifies against a dummy hash. Registration with a taken email returns 409, which reveals that the email has an account. This is accepted for a private league among friends, where a clear message matters more.
7. **One origin:** all API routes except `/health` live under `/api`. In development Vite proxies `/api` to the API; in production Caddy will. The browser sees one origin, so the cookie needs no CORS setup and `SameSite=Strict` holds.

## Alternatives considered

- **Access token in localStorage, no refresh token:** simplest, but any XSS can steal a long-lived token, and there is no way to revoke it.
- **Server-side sessions only (session ID cookie, session row checked on every request):** easy revocation, but a database or Redis read on every request, and the Socket.IO gateway (Milestone 2) would need the same lookup. JWTs keep request authentication stateless; refresh tokens keep revocation.
- **Refresh tokens in Redis:** faster, but CLAUDE.md makes Postgres the source of truth, and losing Redis would log everyone out.
- **The refresh token as a JWT too:** it would still need a stored record for rotation and revocation, so the signature adds nothing.
- **A grace period for concurrent refreshes** (accept a just-used token for a few seconds): avoids logging out a user whose two tabs refresh at the same moment, but weakens reuse detection. The web app instead makes sure only one refresh is in flight at a time.
- **`cookie-parser`:** one route reads one cookie. A tested 20-line helper avoids two packages plus `@types/express`.
- **`@nestjs/jwt` 12:** ESM-only, like NestJS 12 (ADR-001), so the CommonJS API cannot load it. Version 11.0.2 is used.

## Consequences

- An access token cannot be revoked; it stays valid for up to 15 minutes after logout or account deletion. Routes that load the user (like `/api/users/me`) return 401 for a deleted account.
- Two tabs refreshing at exactly the same moment log the user out. The web app must keep a single in-flight refresh.
- Used and expired `RefreshToken` rows accumulate. A periodic cleanup job is needed later (Milestone 2 worker).
- Every new route is protected unless marked `@Public()`, so forgetting the guard fails closed.
- The CI workflow and every `.env` must define `JWT_ACCESS_SECRET` (32+ characters). Rotating it logs everyone out within 15 minutes, as access tokens expire, but refresh tokens keep working.
