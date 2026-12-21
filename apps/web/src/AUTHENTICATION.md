# Web Authentication and Session Lifecycle

[`auth.ts`](./auth.ts) configures Auth.js (`next-auth` v5) with Zitadel OpenID
Connect. The web application uses an encrypted JWT session cookie rather than a
database-backed session table. For end-to-end sequence diagrams, see
[`docs/auth/01-architecture-and-flows.md`](../../../docs/auth/01-architecture-and-flows.md).

## Initial login

1. A protected route is requested without a session.
2. The `authorized` callback rejects the request unless the path is `/login`.
3. The login page invokes `signIn('zitadel', { redirectTo: '/' }, { prompt: 'login' })`.
4. Zitadel authenticates the user's phone-number username and password (and
   enforces a password change if the temporary password flag is set).
5. The OIDC callback supplies `access_token`, `refresh_token`, and expiry to the
   Auth.js `jwt` callback.
6. Project roles are extracted from `urn:zitadel:iam:org:project:roles` and
   `urn:zitadel:iam:org:project:<AUTH_ZITADEL_PROJECT_ID>:roles`.
7. Only roles in the explicit `applicationRoles` allowlist are kept.
8. The encrypted Auth.js JWT cookie stores token material and filtered roles
   (`maxAge`: 8 hours).

## Access-token refresh

On each session read, the `jwt` callback checks whether the access token remains
valid for at least another 30 seconds and decodes with a `sub` claim.

If refresh is needed:

1. Read the stored `refreshToken`.
2. POST `grant_type=refresh_token` to `${AUTH_ZITADEL_ISSUER}/oauth/v2/token`.
3. Replace `accessToken`, `expiresAt`, and optionally `refreshToken`.
4. Re-read roles from the new access token.
5. Set `authError = 'RefreshTokenError'` when refresh fails.

The `session` callback exposes:

- `session.user.id`: Zitadel subject (`sub`);
- `session.user.roles`: filtered application roles;
- `session.apiAccessToken`: Bearer token used only by server code;
- `session.authError`: refresh failure indicator displayed by the portal.

## Logout and account switching

Signing out clears both authentication layers:

1. Auth.js invalidates the encrypted application-session cookie.
2. The `signOut` event sends the stored `refreshToken` to
   `${AUTH_ZITADEL_ISSUER}/oauth/v2/revoke` (`token_type_hint=refresh_token`).
   If Zitadel cannot be reached, the error is logged and local sign-out still
   completes.

The login action also sends `prompt=login` to Zitadel so every fresh sign-in
shows the credential screen and supports switching accounts cleanly.

## Route protection

[`proxy.ts`](./proxy.ts) applies Auth.js to every application route except
`api/auth`, `_next/static`, `_next/image`, `favicon.ico`, and `icon.png`.
Individual Server Components and Server Actions still call `auth()` and perform
role checks directly.

## Type augmentation

[`types/next-auth.d.ts`](./types/next-auth.d.ts) extends Auth.js's TypeScript
types for the fields above. Update that file whenever the session or JWT shape
changes.

## Security rules

- Decoding the token in the web app is used only to shape UI capabilities.
- The API independently verifies signature, issuer, audience, and roles.
- Do not place the access or refresh token in client component props, HTML,
  `localStorage`, or browser-readable logs.
- Do not trust roles submitted in form data.
- Every server action must call `auth()` before performing a mutation.
