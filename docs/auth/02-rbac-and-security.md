# RBAC Matrix & Security Model

This chapter lists every application role, how each API endpoint and web route
is protected, and the security rules every contributor must preserve.

## Application roles (`APP_ROLES`)

Defined in [`apps/api/src/auth/app-role.ts`](../../apps/api/src/auth/app-role.ts)
and mirrored as the UI allowlist in [`apps/web/src/auth.ts`](../../apps/web/src/auth.ts):

| Role                 | Scope / Responsibility                                                             |
| -------------------- | ---------------------------------------------------------------------------------- |
| `portal_user`        | Base resident/member role; automatically assigned to every provisioned user        |
| `platform_admin`     | Creates users in Zitadel + PostgreSQL and manages assignable service roles         |
| `wallet_cashier`     | Searches wallet accounts, records whole-TRY cash deposits, reverses deposits       |
| `canteen_manager`    | Full canteen management: creates/updates products, prices, stock, and orders       |
| `canteen_operator`   | Canteen operations: toggles ordering, transitions orders, stock, visibility        |
| `laundry_manager`    | Full laundry management plus tariff pricing updates                                |
| `laundry_operator`   | Laundry operations: customer lookup, load creation, transfers, completion, refunds |
| `tea_cafe_attendant` | Tea & cafe brew management role (provisionable in Zitadel)                         |
| `kitchen_manager`    | Reserved role for future kitchen service management                                |
| `kitchen_operator`   | Reserved role for future kitchen operations                                        |

`portal_user` is always preserved during role updates; admins manage the other
nine roles via the admin UI.

---

## API authorization matrix

Global guard order registered in
[`apps/api/src/auth/auth.module.ts`](../../apps/api/src/auth/auth.module.ts):

1. `JwtAuthGuard` — skips `@Public()`; otherwise requires a valid RS256 Bearer JWT.
2. `RolesGuard` — skips `@Public()`; enforces `@RequireRoles(...)` (**all**
   listed roles required) and `@RequireAnyRole(...)` (**at least one** required).

| Controller / Route prefix | Endpoints                                                                            | Access rule                                                     |
| ------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `/api/v1/health`          | `GET /`                                                                              | `@Public()` (no token required)                                 |
| `/api/v1/me`              | `GET /`                                                                              | Authenticated (any valid Zitadel user)                          |
| `/api/v1/wallet`          | `GET /`, `GET /ledger`                                                               | Authenticated (own wallet only)                                 |
| `/api/v1/wallet/cashier`  | `GET /accounts`, `GET /accounts/:id`, `POST /deposits`, `POST /deposits/:id/reverse` | `@RequireRoles('wallet_cashier')`                               |
| `/api/v1/canteen`         | Customer catalog, place order, list/cancel own orders                                | Authenticated                                                   |
| `/api/v1/canteen/manage`  | Catalog, orders, ordering toggle, order status, stock, visibility, archive           | `@RequireAnyRole('canteen_manager', 'canteen_operator')`        |
| `/api/v1/canteen/manage`  | `POST /products`, `PATCH /products/:productId/details`                               | `@RequireRoles('canteen_manager')` (in addition to class guard) |
| `/api/v1/laundry`         | Customer laundry view and own load history                                           | Authenticated                                                   |
| `/api/v1/laundry/manage`  | Management view, customer search, create/transfer/complete/refund loads              | `@RequireAnyRole('laundry_operator', 'laundry_manager')`        |
| `/api/v1/laundry/manage`  | `PATCH /tariffs`                                                                     | `@RequireRoles('laundry_manager')` (in addition to class guard) |
| `/api/v1/tea-cafe`        | View active brews                                                                    | Authenticated                                                   |
| `/api/v1/tea-cafe/manage` | `GET /brews`, `POST /brews`, `DELETE /brews/:brewId`                                 | Authenticated _(no role decorator currently applied)_           |
| `/api/v1/admin/users`     | `GET /`, `POST /`, `PATCH /:userId/roles`                                            | `@RequireRoles('platform_admin')`                               |

> [!NOTE]
> `RolesGuard` evaluates **both** `@RequireRoles` and `@RequireAnyRole` if both
> are present across class and method metadata. On method-level overrides (such
> as `POST /canteen/manage/products` or `PATCH /laundry/manage/tariffs`), the
> user must satisfy the stricter manager role.

---

## Web route protection

1. **Middleware layer ([`apps/web/src/proxy.ts`](../../apps/web/src/proxy.ts)):**
   Runs Auth.js on every path except `api/auth`, `_next/static`, `_next/image`,
   `favicon.ico`, and `icon.png`. Unauthenticated requests to any path other
   than `/login` are redirected to `/login`.
2. **Page & Server Action layer:**
   Every protected Server Component and Server Action still calls `await auth()`
   directly and checks `session.user.roles` before rendering management UI or
   calling API endpoints.
3. **Final enforcement:**
   Even if a UI check were bypassed, the NestJS API enforces JWT signature
   validation and role decorators independently on every request.

---

## Security rules for contributors

- **Never mark business endpoints `@Public()`.** Only health checks or
  explicitly unauthenticated routes should bypass `JwtAuthGuard`.
- **Never expose tokens to client components.** Do not serialize
  `session.apiAccessToken` or `token.refreshToken` into props, HTML attributes,
  `localStorage`, or client logs.
- **Never trust roles from request bodies or form data.** Read roles only from
  `request.user.roles` (API) or `session.user.roles` (Web server code).
- **Prevent admin self-lockout.**
  [`UserAdministrationService`](../../apps/api/src/modules/core/admin/user-administration.service.ts)
  rejects any attempt by a `platform_admin` to remove their own
  `platform_admin` role (`identityUserId === actorSubject`).
- **Keep `APP_ROLES` and Zitadel roles synchronized.** Adding a new role
  requires updating:
  1. Zitadel project roles (`Projects → hizmet → Roles`)
  2. [`apps/api/src/auth/app-role.ts`](../../apps/api/src/auth/app-role.ts)
  3. [`apps/web/src/auth.ts`](../../apps/web/src/auth.ts) (`applicationRoles`)
  4. [`apps/api/src/modules/core/admin/create-user.input.ts`](../../apps/api/src/modules/core/admin/create-user.input.ts) (if admin-assignable)
