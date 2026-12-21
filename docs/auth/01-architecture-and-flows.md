# Authentication Architecture & System Sequence Diagrams

This chapter describes component boundaries, token placement, and the exact
runtime sequences between the browser, Next.js (Auth.js), Zitadel, the NestJS
API, and PostgreSQL.

## System overview and trust boundaries

```mermaid
flowchart LR
    subgraph Browser["Browser (Untrusted Client)"]
        UI["Portal UI<br/>Encrypted HTTP-only Cookie only"]
    end

    subgraph AppNet["Private Docker Network (hizmet_default)"]
        WEB["Next.js Web (:3000)<br/>Auth.js (next-auth v5)"]
        API["NestJS API (:3001)<br/>JwtAuthGuard + RolesGuard"]
        ZIT["Zitadel (:8080)<br/>OIDC Provider & Admin v2 API"]
        PG[("PostgreSQL (:5432)<br/>hizmet DB + zitadel DB")]
    end

    UI <-->|"HTTPS / HTTP<br/>Session Cookie"| WEB
    UI <-->|"OIDC Redirect<br/>Login / Password Change"| ZIT
    WEB <-->|"Token Exchange, Refresh,<br/>Revoke (/oauth/v2/*)"| ZIT
    WEB -->|"Authorization: Bearer JWT"| API
    API -->|"JWKS (/oauth/v2/keys)<br/>Admin API (PAT)"| ZIT
    API -->|"hizmet DB"| PG
    ZIT -->|"zitadel DB"| PG
```

### Where each secret and token lives

| Artifact               | Stored / Used in                   | Visible to Browser? | Purpose                                                |
| ---------------------- | ---------------------------------- | ------------------- | ------------------------------------------------------ |
| Auth.js session cookie | Browser (HTTP-only, encrypted JWE) | Opaque cookie only  | Carries encrypted `accessToken`, `refreshToken`, roles |
| OIDC `access_token`    | Inside encrypted Auth.js JWT       | **No**              | Sent as `Authorization: Bearer` from Next.js to API    |
| OIDC `refresh_token`   | Inside encrypted Auth.js JWT       | **No**              | Refreshes expired access tokens; revoked on sign-out   |
| `AUTH_SECRET`          | `web` container env                | **No**              | Encrypts/signs the Auth.js session cookie              |
| `AUTH_ZITADEL_SECRET`  | `web` container env                | **No**              | Authenticates the web OIDC client at Zitadel           |
| `ZITADEL_ADMIN_TOKEN`  | `api` container env                | **No**              | Machine user PAT for creating users and managing roles |
| `ZITADEL_MASTERKEY`    | `zitadel` container env            | **No**              | Encrypts Zitadel internal secrets in PostgreSQL        |

---

## 1. Initial sign-in (OIDC Authorization Code + PKCE)

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Next.js / Auth.js (:3000)
    participant Z as Zitadel (:8080)

    B->>W: GET / (protected route, no session)
    W-->>B: 307 Redirect to /login (proxy.ts + authorized callback)
    B->>W: Submit login form (Server Action: signIn('zitadel', { prompt: 'login' }))
    W-->>B: 302 Redirect to Zitadel /oauth/v2/authorize (scopes + PKCE challenge)
    B->>Z: Authenticate with phone number + password
    Note over B,Z: First login forces password change if changeRequired=true
    Z-->>B: 302 Redirect to /api/auth/callback/zitadel?code=...&state=...
    B->>W: GET /api/auth/callback/zitadel?code=...&state=...
    W->>Z: POST /oauth/v2/token (code + PKCE verifier + client credentials)
    Z-->>W: access_token (JWT), refresh_token, id_token, expires_in
    W->>W: jwt callback extracts sub & filtered project roles
    W-->>B: Set encrypted HTTP-only session cookie + 302 Redirect to /
```

### Requested OIDC scopes

Defined in [`apps/web/src/auth.ts`](../../apps/web/src/auth.ts):

- `openid` and `profile` — standard identity claims (`sub`, `preferred_username`, name)
- `offline_access` — issues a refresh token so 8-hour portal sessions renew seamlessly
- `urn:zitadel:iam:org:project:roles` — embeds granted project roles in the JWT
- `urn:zitadel:iam:org:project:id:<ZITADEL_PROJECT_ID>:aud` — includes the project ID in the token `aud` claim so the API audience check succeeds

---

## 2. Authenticated API request & guard pipeline

Next.js server components and server actions read the session with `auth()`,
extract `session.apiAccessToken`, and call the NestJS API over the private
Docker network (`http://api:3001/api/v1`).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Next.js Server
    participant JG as NestJS JwtAuthGuard
    participant ZJ as ZitadelJwtService
    participant Z as Zitadel JWKS
    participant RG as NestJS RolesGuard
    participant C as Controller / Service
    participant PG as PostgreSQL

    B->>W: Request protected page or Server Action
    W->>W: auth() decrypts cookie & checks token expiry
    W->>JG: HTTP request + Authorization: Bearer <access_token>
    JG->>JG: Check @Public() metadata (not public)
    JG->>ZJ: verify(accessToken)
    opt JWKS cache cold or key rotated
        ZJ->>Z: GET /oauth/v2/keys
        Z-->>ZJ: Public RSA keys (JWKS)
    end
    ZJ->>ZJ: Verify RS256 signature, iss, aud, exp; map claims -> AuthUser
    ZJ-->>JG: AuthUser { subject, preferredUsername, roles }
    JG->>RG: Attach request.user, continue to RolesGuard
    RG->>RG: Check @RequireRoles (AND) and @RequireAnyRole (OR)
    alt Missing required role
        RG-->>W: 403 Forbidden
    else Authorized
        RG->>C: Invoke handler
        C->>PG: Resolve core.user_profile by auth_subject = request.user.subject
        PG-->>C: Domain result
        C-->>W: 200 / 201 JSON response
    end
    W-->>B: Rendered HTML / action result
```

---

## 3. Access-token refresh

Every `auth()` call triggers the Auth.js `jwt` callback. If the stored access
token is still valid for more than **30 seconds** and decodes with a valid `sub`
claim, it is reused without network traffic. Otherwise Auth.js refreshes it:

```mermaid
sequenceDiagram
    autonumber
    participant W as Auth.js jwt() callback
    participant Z as Zitadel (:8080)

    W->>W: Date.now() >= expiresAt * 1000 - 30_000
    W->>Z: POST /oauth/v2/token (grant_type=refresh_token)
    alt Refresh succeeds
        Z-->>W: New access_token, expires_in, optional new refresh_token
        W->>W: Re-extract roles, clear authError, update encrypted cookie
    else Refresh fails or refresh_token missing
        Z-->>W: 400 / 401 error
        W->>W: Set session.authError = 'RefreshTokenError'
    end
```

---

## 4. Two-layer sign-out

Signing out clears both the local portal session and the Zitadel refresh token
so the previous session cannot silently re-authenticate:

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Next.js / Auth.js
    participant Z as Zitadel (:8080)

    B->>W: Trigger signOut()
    W->>Z: POST /oauth/v2/revoke (token=refresh_token, token_type_hint=refresh_token)
    Note over W,Z: If revoke fails, error is logged and local logout still proceeds
    W-->>B: Clear Auth.js session cookie + redirect to /login
    Note over B,Z: Next sign-in always sends prompt=login so account switching works
```

---

## 5. Admin user provisioning (two-store compensation)

Zitadel and PostgreSQL cannot share a single database transaction.
[`UserProvisioningService`](../../apps/api/src/modules/core/admin/user-provisioning.service.ts)
creates the identity first, inserts the application profile second, and runs a
compensating delete if the PostgreSQL step fails:

```mermaid
sequenceDiagram
    autonumber
    participant A as Platform Admin (Web)
    participant API as AdminUsersController
    participant P as UserProvisioningService
    participant Z as Zitadel Admin API
    participant PG as PostgreSQL (hizmet DB)

    A->>API: POST /api/v1/admin/users (phone, name, temp password, roles)
    Note over API: JwtAuthGuard + @RequireRoles('platform_admin')
    API->>P: create(rawInput)
    P->>Z: POST /v2/users/human (changeRequired=true) + grant ['portal_user', ...roles]
    Z-->>P: authSubject (Zitadel user ID)
    P->>PG: INSERT INTO core.user_profile (auth_subject, phone_e164, ...)
    Note over PG: Trigger create_wallet_account_after_user inserts wallet.account
    alt PostgreSQL insert succeeds
        PG-->>P: UserProfile
        P-->>API: { profile, roles, mustChangePassword: true }
        API-->>A: 201 Created
    else PostgreSQL insert fails (e.g. duplicate phone)
        PG-->>P: Error
        P->>Z: DELETE user (compensating cleanup)
        P-->>API: 409 Conflict or 500 Internal Server Error
        API-->>A: Error response
    end
```

---

## JWT claim mapping

Both [`apps/web/src/auth.ts`](../../apps/web/src/auth.ts) and
[`apps/api/src/auth/zitadel-jwt.service.ts`](../../apps/api/src/auth/zitadel-jwt.service.ts)
read roles from the union of two Zitadel claim formats:

- `urn:zitadel:iam:org:project:roles`
- `urn:zitadel:iam:org:project:<ZITADEL_PROJECT_ID>:roles`

Zitadel encodes each role claim as an object map whose **keys** are the role
names and whose values are organization grant maps:

```json
{
  "sub": "404906782985617999",
  "iss": "http://zitadel.localhost:8080",
  "aud": ["404906782985617411", "404906782884888579"],
  "preferred_username": "+905551112233",
  "urn:zitadel:iam:org:project:roles": {
    "portal_user": { "404906782123456789": "zitadel.localhost" },
    "canteen_manager": { "404906782123456789": "zitadel.localhost" }
  }
}
```

The API maps this payload into `AuthUser`:

```ts
interface AuthUser {
  subject: string; // JWT `sub` -> matched against core.user_profile.auth_subject
  preferredUsername?: string;
  roles: string[];
}
```

---

## Architecture Decision Records (short ADRs)

### ADR-001: Zitadel instead of Keycloak

- **Context:** The portal runs on a self-hosted dormitory server alongside
  PostgreSQL, Next.js, NestJS, and monitoring containers. Keycloak (JVM-based)
  consumed significantly more RAM (~700 MB idle) and required complex realm JSON
  synchronization.
- **Decision:** Migrate OIDC identity management to **Zitadel 4** (single Go
  binary, native PostgreSQL backend, built-in REST v2 Admin API, ~250 MB RAM).
- **Consequences:**
  - `core.user_profile.keycloak_subject` (`uuid`) was widened to `text` and
    renamed to `auth_subject` (migrations `012` and `013`) so Zitadel numeric
    snowflake IDs work cleanly.
  - Admin operations use a machine-user Personal Access Token
    (`ZITADEL_ADMIN_TOKEN`) via the `IdentityAdminProvider` abstraction.

### ADR-002: Encrypted Auth.js JWT sessions + independent API JWKS verification

- **Context:** Next.js handles UI sessions while NestJS owns business rules and
  PostgreSQL transactions.
- **Decision:** Store OIDC tokens inside Auth.js's encrypted HTTP-only JWT
  cookie (no session database table) and pass `access_token` as a Bearer header
  to NestJS, which verifies RS256 signatures directly against Zitadel's JWKS
  endpoint (`/oauth/v2/keys`).
- **Consequences:**
  - Zero shared session store between web and API.
  - Even if a future client calls the API directly, the API enforces identical
    cryptographic and role checks without relying on Next.js.
