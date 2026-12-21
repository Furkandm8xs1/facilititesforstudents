# API Authentication & Authorization Module

This directory enforces authentication and role-based access control (RBAC) for
every HTTP request entering the NestJS API. For full end-to-end sequence
diagrams and the portal RBAC matrix, see
[`docs/auth/`](../../../../docs/auth/README.md).

## Request pipeline

`JwtAuthGuard` and `RolesGuard` are registered globally via `APP_GUARD` in
[`auth.module.ts`](./auth.module.ts), making every endpoint **protected by
default**:

```text
HTTP Request
  -> JwtAuthGuard
       - @Public()? -> allow immediately
       - Extract Authorization: Bearer <JWT>
       - ZitadelJwtService.verify(token) via remote JWKS (RS256, iss, aud, exp)
       - Attach AuthUser { subject, preferredUsername, roles } to request.user
  -> RolesGuard
       - @Public()? -> allow immediately
       - Check @RequireRoles(...) (all required) and @RequireAnyRole(...) (at least one)
  -> Controller handler
```

## File map

| File                                                           | Responsibility                                                                                |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [`auth.module.ts`](./auth.module.ts)                           | Registers `ZitadelJwtService` as `TokenVerifier` and binds global `JwtAuthGuard`/`RolesGuard` |
| [`token-verifier.ts`](./token-verifier.ts)                     | Abstract `TokenVerifier` contract consumed by `JwtAuthGuard`                                  |
| [`zitadel-jwt.service.ts`](./zitadel-jwt.service.ts)           | Verifies RS256 JWTs against Zitadel JWKS (`/oauth/v2/keys`) and extracts project roles        |
| [`jwt-auth.guard.ts`](./jwt-auth.guard.ts)                     | Enforces Bearer authentication unless `@Public()` is set                                      |
| [`roles.guard.ts`](./roles.guard.ts)                           | Enforces `@RequireRoles` and `@RequireAnyRole` against `request.user.roles`                   |
| [`roles.decorator.ts`](./roles.decorator.ts)                   | Defines `@RequireRoles(...roles)` and `@RequireAnyRole(...roles)` metadata decorators         |
| [`public.decorator.ts`](./public.decorator.ts)                 | Marks an endpoint or controller as unauthenticated (`IS_PUBLIC_KEY`)                          |
| [`app-role.ts`](./app-role.ts)                                 | Canonical `APP_ROLES` tuple and `AppRole` union type                                          |
| [`auth-user.ts`](./auth-user.ts)                               | `AuthUser` shape attached to `request.user`                                                   |
| [`authenticated-request.ts`](./authenticated-request.ts)       | Typed Express request interfaces (`IncomingAuthRequest`, `AuthenticatedRequest`)              |
| [`zitadel-jwt.service.spec.ts`](./zitadel-jwt.service.spec.ts) | Unit tests for Zitadel claim extraction and validation                                        |
| [`jwt-auth.guard.spec.ts`](./jwt-auth.guard.spec.ts)           | Unit tests for `@Public()`, Bearer parsing, and `401 Unauthorized` behavior                   |
| [`roles.guard.spec.ts`](./roles.guard.spec.ts)                 | Unit tests for `@RequireRoles`, `@RequireAnyRole`, and `403 Forbidden` behavior               |

## JWT verification (`ZitadelJwtService`)

Configured via environment variables:

- `ZITADEL_ISSUER` (required) — expected `iss` claim and default base URL
- `ZITADEL_AUDIENCE` (required) — expected `aud` claim (normally the Zitadel project ID)
- `ZITADEL_PROJECT_ID` (optional, defaults to `ZITADEL_AUDIENCE`) — used to read
  project-scoped role claims
- `ZITADEL_JWKS_URI` (optional, defaults to `${ZITADEL_ISSUER}/oauth/v2/keys`)

Verification uses `jose` (`createRemoteJWKSet` + `jwtVerify`) restricted to
`RS256`. Roles are extracted from the union of:

- `urn:zitadel:iam:org:project:roles`
- `urn:zitadel:iam:org:project:<ZITADEL_PROJECT_ID>:roles`

## Decorators

```ts
// Bypass both JwtAuthGuard and RolesGuard (use only for health/public endpoints)
@Public()
@Get('health')
getHealth() {}

// Caller must have ALL listed roles
@RequireRoles('platform_admin')
@Controller('admin/users')
export class AdminUsersController {}

// Caller must have AT LEAST ONE of the listed roles
@RequireAnyRole('canteen_manager', 'canteen_operator')
@Controller('canteen/manage')
export class CanteenManagementController {}
```

## Running auth unit tests

```bash
npm run test --workspace @hizmet/api -- auth
```
