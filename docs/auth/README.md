# Authentication & Authorization Guide

This directory documents how identity, single sign-on (SSO), session handling,
and role-based access control (RBAC) work across the Dormitory Services Portal.

Authentication is split cleanly across three layers:

- **Zitadel** owns user credentials, password policies, OIDC login/token
  issuance, and role grants (stored in the `zitadel` PostgreSQL database).
- **Next.js + Auth.js (`next-auth` v5)** manages the browser's encrypted
  HTTP-only JWT session cookie, refreshes access tokens on the server, and
  attaches Bearer tokens to internal API calls.
- **NestJS API** independently verifies every incoming Bearer JWT against
  Zitadel's JWKS endpoint and enforces role rules via global guards.

All application authentication code is written in **TypeScript** (`.ts`).

## Documents

| File                                                             | Focus                                                                                              |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [`01-architecture-and-flows.md`](./01-architecture-and-flows.md) | Trust boundaries, System Sequence Diagrams (login, API call, refresh, logout, provisioning), ADRs  |
| [`02-rbac-and-security.md`](./02-rbac-and-security.md)           | Application roles, endpoint RBAC matrix, web route protection, and security invariants             |
| [`03-zitadel-setup.md`](./03-zitadel-setup.md)                   | Step-by-step Zitadel setup, environment variables, connecting extra OIDC services, troubleshooting |

## Canonical source files

| File                                                                                                             | Responsibility                                                                        |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [`apps/web/src/auth.ts`](../../apps/web/src/auth.ts)                                                             | Auth.js Zitadel OIDC provider, JWT/session callbacks, token refresh, and token revoke |
| [`apps/web/src/proxy.ts`](../../apps/web/src/proxy.ts)                                                           | Global route matcher applying Auth.js route protection                                |
| [`apps/web/src/types/next-auth.d.ts`](../../apps/web/src/types/next-auth.d.ts)                                   | TypeScript module augmentation for `Session` and `JWT`                                |
| [`apps/web/src/app/api/auth/[...nextauth]/route.ts`](../../apps/web/src/app/api/auth/%5B...nextauth%5D/route.ts) | Next.js Auth.js `GET`/`POST` route handlers                                           |
| [`apps/api/src/auth/auth.module.ts`](../../apps/api/src/auth/auth.module.ts)                                     | Registers `ZitadelJwtService`, global `JwtAuthGuard`, and global `RolesGuard`         |
| [`apps/api/src/auth/zitadel-jwt.service.ts`](../../apps/api/src/auth/zitadel-jwt.service.ts)                     | Verifies RS256 JWTs via remote JWKS and maps Zitadel claims into `AuthUser`           |
| [`apps/api/src/auth/app-role.ts`](../../apps/api/src/auth/app-role.ts)                                           | Canonical `APP_ROLES` allowlist and `AppRole` union type                              |
| [`apps/api/src/modules/core/admin/`](../../apps/api/src/modules/core/README.md)                                  | `ZitadelAdminService`, `UserProvisioningService`, and `UserAdministrationService`     |

## Core security invariants

1. **Default-deny API:** `JwtAuthGuard` and `RolesGuard` are registered globally
   via `APP_GUARD`. Every route requires a valid Bearer JWT unless explicitly
   marked with `@Public()`.
2. **Independent API verification:** The web app decodes JWTs only to shape UI
   navigation. The API never trusts client-supplied roles and always verifies
   signature, issuer, audience, and expiry cryptographically.
3. **Tokens stay server-side:** Raw access tokens, refresh tokens, and
   `ZITADEL_ADMIN_TOKEN` are never passed to browser code, local storage, or
   client component props.
4. **Database identity link:** Every provisioned user has a `core.user_profile`
   row linked to Zitadel by `auth_subject` (`text`, `UNIQUE`) and an
   auto-created `wallet.account` row.

## Related code-level references

- Web session lifecycle notes: [`apps/web/src/AUTHENTICATION.md`](../../apps/web/src/AUTHENTICATION.md)
- API auth module reference: [`apps/api/src/auth/README.md`](../../apps/api/src/auth/README.md)
- Core user provisioning reference: [`apps/api/src/modules/core/README.md`](../../apps/api/src/modules/core/README.md)
