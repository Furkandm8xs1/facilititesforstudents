# Zitadel Identity & SSO Setup Guide

The Dormitory Services Portal uses **Zitadel 4** (Go / OIDC) for centralized
authentication, password lifecycle management, and single sign-on (SSO). All
application services run together via [`compose.yaml`](../../compose.yaml)
(`postgres`, `zitadel`, `api`, `web`).

## 1. Initial bootstrap from scratch

1. Create the local `.env` file from the template:

   ```bash
   cp .env.example .env
   ```

   Set a **32-character** `ZITADEL_MASTERKEY` and a strong random `AUTH_SECRET`
   (for example via `openssl rand -base64 32`).

2. Start PostgreSQL and Zitadel first (`infra/postgres/init/001-create-databases.sql`
   automatically creates both the `hizmet` and `zitadel` databases):

   ```bash
   npm run infra:up
   ```

3. Open the Zitadel Console at `http://zitadel.localhost:8080/ui/console` and
   sign in with `ZITADEL_ADMIN_USERNAME` and `ZITADEL_ADMIN_PASSWORD` from
   `.env`.

## 2. Zitadel Console configuration

1. **Create the project (`Projects → Create New Project`):**
   - Name: `hizmet`
   - Enable **Assert Roles on Authentication** so Zitadel embeds project role
     claims into issued JWTs.
   - Copy the generated **Project ID** into `.env` for `ZITADEL_PROJECT_ID`,
     `ZITADEL_AUDIENCE`, and `AUTH_ZITADEL_PROJECT_ID`.

2. **Define application roles (`Projects → hizmet → Roles`):**
   - `portal_user`, `platform_admin`
   - `canteen_manager`, `canteen_operator`
   - `kitchen_manager`, `kitchen_operator`
   - `laundry_manager`, `laundry_operator`
   - `tea_cafe_attendant`, `wallet_cashier`

3. **Create the web OIDC application (`Projects → hizmet → Applications → New`):**
   - Type: **Web**, Authentication Method: **Basic** (or **PKCE**)
   - Redirect URI: `http://localhost:3000/api/auth/callback/zitadel`
   - Post Logout URI: `http://localhost:3000`
   - **Token Settings → Auth Token Type:** **JWT**
   - **Redirect Settings → Dev Mode:** enabled for local HTTP development
   - Save the generated **Client ID** and **Client Secret** into `.env` as
     `AUTH_ZITADEL_ID` and `AUTH_ZITADEL_SECRET`.

4. **Disable self-registration (`Default Settings → Login Behavior and Security`):**
   - Disable **Allow Registration** (`allowRegister: false`) so all portal users are provisioned through `/admin/users/new` with a synchronized PostgreSQL `core.user_profile` (international E.164 phone username, `student_code`, `student_id`, optional real email, and automatic `wallet.account`).

5. **Read the API machine admin token (`ZITADEL_ADMIN_TOKEN`):**
   - On first initialization, Zitadel creates the `portal-admin-service` machine
     user and writes its Personal Access Token (PAT) to `/machinekey/admin.pat`
     inside the `zitadel_bootstrap` volume.
   - Grant `portal-admin-service` organization owner/manager permissions in
     Zitadel Console so the API can create users and update project role grants.
   - Copy the PAT into `.env` as `ZITADEL_ADMIN_TOKEN`.

   ```bash
   docker compose exec zitadel cat /machinekey/admin.pat
   ```

## 3. Start the full stack

```bash
docker compose up -d --build
# or
npm run docker:up
```

Verify health:

```bash
docker compose ps
curl -s http://zitadel.localhost:8080/debug/healthz
curl -s http://localhost:3001/api/v1/health
```

## 4. Environment variables reference

| Variable                  | Used by      | Purpose                                                          |
| ------------------------- | ------------ | ---------------------------------------------------------------- |
| `ZITADEL_MASTERKEY`       | `zitadel`    | Exact 32-byte encryption key for Zitadel internal secrets        |
| `ZITADEL_EXTERNAL_DOMAIN` | `zitadel`    | Public hostname (`zitadel.localhost` for local dev)              |
| `ZITADEL_EXTERNAL_PORT`   | `zitadel`    | External port (`8080`)                                           |
| `ZITADEL_EXTERNAL_SECURE` | `zitadel`    | `false` for local HTTP, `true` behind HTTPS                      |
| `PUBLIC_ZITADEL_URL`      | `api`, `web` | Issuer URL (`http://zitadel.localhost:8080`)                     |
| `ZITADEL_PROJECT_ID`      | `api`, `web` | Project ID used for role claims and `aud` scope                  |
| `ZITADEL_AUDIENCE`        | `api`        | Expected JWT `aud` claim (defaults to `ZITADEL_PROJECT_ID`)      |
| `ZITADEL_JWKS_URI`        | `api`        | Optional override; defaults to `${ZITADEL_ISSUER}/oauth/v2/keys` |
| `ZITADEL_ADMIN_TOKEN`     | `api`        | Machine user PAT for `/v2/users/human` and grant APIs            |
| `AUTH_SECRET`             | `web`        | Auth.js cookie encryption secret                                 |
| `AUTH_ZITADEL_ID`         | `web`        | OIDC Client ID for the Next.js web app                           |
| `AUTH_ZITADEL_SECRET`     | `web`        | OIDC Client Secret for the Next.js web app                       |

## 5. Connecting additional third-party OIDC services

To connect another internal service (for example Grafana, Nextcloud, Frigate, or
a wiki) to the same SSO identity provider:

1. Add a new **Application (OIDC)** under the `hizmet` project in Zitadel.
2. Configure the external service with the Zitadel issuer
   (`http://zitadel.localhost:8080` or your production HTTPS origin), Client ID,
   and Client Secret.
3. Existing dormitory users can sign in immediately without separate accounts.

## 6. Common troubleshooting

| Symptom                                     | Likely cause & fix                                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `401 Unauthorized` on API calls             | Token `aud` missing project ID, or `ZITADEL_ISSUER` mismatch. Verify **Auth Token Type = JWT** and `ZITADEL_PROJECT_ID`.   |
| User logs in but has empty roles            | **Assert Roles on Authentication** is disabled on the Zitadel project, or the user has no project grant.                   |
| `502 Bad Gateway` on `/api/v1/admin/users`  | `ZITADEL_ADMIN_TOKEN` is missing, expired, or `portal-admin-service` lacks org admin permissions in Zitadel.               |
| Redirect loop / `Invalid redirect_uri`      | Web app Redirect URI in Zitadel does not match `${PUBLIC_WEB_URL}/api/auth/callback/zitadel`, or Dev Mode is off for HTTP. |
| Prometheus `zitadel` target is `DOWN` (404) | Ensure `ZITADEL_INSTRUMENTATION_METRIC_EXPORTER_TYPE: prometheus` is set in `compose.yaml` and recreate `zitadel`.         |
