# Core User Module

The core module connects a Zitadel identity to the portal's PostgreSQL user
profile. Zitadel owns credentials and role grants; PostgreSQL owns application
data.

## Endpoints

| Method  | Path                                | Role             | Purpose                                                    |
| ------- | ----------------------------------- | ---------------- | ---------------------------------------------------------- |
| `GET`   | `/api/v1/me`                        | Authenticated    | Return token identity plus the matching PostgreSQL profile |
| `GET`   | `/api/v1/admin/users`               | `platform_admin` | List eligible Zitadel users with their application roles   |
| `POST`  | `/api/v1/admin/users`               | `platform_admin` | Create a user, temporary password, roles, and profile      |
| `PATCH` | `/api/v1/admin/users/:userId/roles` | `platform_admin` | Replace one user's assignable application roles            |

## User creation flow

1. [`admin-users.controller.ts`](./admin/admin-users.controller.ts) requires
   `platform_admin` and forwards the unknown body.
2. [`create-user.input.ts`](./admin/create-user.input.ts) validates names,
   E.164 phone number, 10-128 character temporary password, and assignable
   roles.
3. [`user-provisioning.service.ts`](./admin/user-provisioning.service.ts)
   always prepends `portal_user` to the requested roles.
4. [`zitadel-admin.service.ts`](./admin/zitadel-admin.service.ts) authenticates
   to Zitadel with `ZITADEL_ADMIN_TOKEN` (machine user PAT).
5. Zitadel creates a human user (`POST /v2/users/human`) whose username is the
   phone number and whose temporary password has `changeRequired: true`.
6. Application roles are assigned via a Zitadel project user grant.
7. [`user-profile.repository.ts`](./user-profile.repository.ts) inserts the
   corresponding `core.user_profile` row with `auth_subject`.
8. The PostgreSQL trigger defined by the wallet migration automatically creates
   the user's shared wallet account.
9. The response reports that the password must be changed on first login.

## Compensation behavior

Zitadel and PostgreSQL cannot share one transaction. The provisioning service
therefore applies compensation:

- If Zitadel user creation or grant assignment fails, no PostgreSQL profile is
  written.
- If PostgreSQL profile creation fails, the newly created Zitadel user is
  deleted.
- If that cleanup also fails, the API returns a `500 Internal Server Error` so
  an administrator can repair the partial record.

## Role administration

The user list comes directly from Zitadel and excludes accounts that have not
yet changed their initial temporary password. A PostgreSQL profile is not
required for visibility or role assignment, so a missing profile-to-subject link
cannot hide an authenticated user. Role updates use the Zitadel user ID,
preserve `portal_user` and any unmanaged project roles, replace only the
portal's assignable roles, and reject attempts by an administrator to remove
their own `platform_admin` role.

## Data ownership

`core.user_profile` stores:

- the immutable `auth_subject` link (Zitadel user ID);
- unique E.164 phone number;
- first and last name;
- lifecycle state: `ACTIVE`, `SUSPENDED`, or `DEPARTED`;
- creation and update timestamps.

Business repositories resolve the authenticated `auth_subject` to an active
profile instead of accepting profile IDs from the browser.
