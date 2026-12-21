import { decodeJwt } from 'jose';
import NextAuth, { type NextAuthConfig } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import Zitadel from 'next-auth/providers/zitadel';

const zitadelIssuer = (process.env.AUTH_ZITADEL_ISSUER ?? '')
  .trim()
  .replace(/\/+$/, '');
const zitadelClientId = (process.env.AUTH_ZITADEL_ID ?? '').trim();
const zitadelClientSecret = (process.env.AUTH_ZITADEL_SECRET ?? '').trim();
const zitadelProjectId = (process.env.AUTH_ZITADEL_PROJECT_ID ?? '').trim();

const applicationRoles = new Set([
  'portal_user',
  'platform_admin',
  'canteen_manager',
  'canteen_operator',
  'kitchen_manager',
  'kitchen_operator',
  'laundry_manager',
  'laundry_operator',
  'tea_cafe_attendant',
  'wallet_cashier',
]);

function filterApplicationRoles(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return [
    ...new Set(
      value.filter(
        (role): role is string =>
          typeof role === 'string' && applicationRoles.has(role),
      ),
    ),
  ];
}

function readZitadelRoleKeys(value: unknown): string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return [];
  }

  return Object.entries(value)
    .filter(
      ([roleKey, grantMap]) =>
        roleKey.trim().length > 0 &&
        typeof grantMap === 'object' &&
        grantMap !== null,
    )
    .map(([roleKey]) => roleKey);
}

export function rolesFromAccessToken(accessToken: string): string[] {
  try {
    const claims = decodeJwt(accessToken) as Record<string, unknown>;
    const zitadelRoles = readZitadelRoleKeys(
      claims['urn:zitadel:iam:org:project:roles'],
    );
    const zitadelProjectRoles = zitadelProjectId
      ? readZitadelRoleKeys(
          claims[`urn:zitadel:iam:org:project:${zitadelProjectId}:roles`],
        )
      : [];

    return filterApplicationRoles([...zitadelRoles, ...zitadelProjectRoles]);
  } catch {
    return [];
  }
}

function accessTokenHasSubject(accessToken: unknown): boolean {
  if (typeof accessToken !== 'string') {
    return false;
  }

  try {
    return typeof decodeJwt(accessToken).sub === 'string';
  } catch {
    return false;
  }
}

async function refreshAccessToken(token: JWT): Promise<JWT> {
  const refreshToken =
    typeof token.refreshToken === 'string' ? token.refreshToken : undefined;

  if (!refreshToken) {
    return { ...token, authError: 'RefreshTokenError' as const };
  }

  try {
    const body = new URLSearchParams({
      client_id: zitadelClientId,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });

    if (zitadelClientSecret) {
      body.set('client_secret', zitadelClientSecret);
    }

    const response = await fetch(`${zitadelIssuer}/oauth/v2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const refreshed = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
      refresh_token?: string;
    };

    if (!response.ok || !refreshed.access_token) {
      throw new Error('Zitadel erişim belirtecini yenilemedi.');
    }

    return {
      ...token,
      accessToken: refreshed.access_token,
      expiresAt: Math.floor(Date.now() / 1000) + (refreshed.expires_in ?? 300),
      refreshToken: refreshed.refresh_token ?? refreshToken,
      roles: rolesFromAccessToken(refreshed.access_token),
      authError: undefined,
    };
  } catch {
    return { ...token, authError: 'RefreshTokenError' as const };
  }
}

async function endZitadelSession(refreshToken: unknown): Promise<void> {
  if (typeof refreshToken !== 'string') {
    return;
  }

  const body = new URLSearchParams({
    client_id: zitadelClientId,
    token: refreshToken,
    token_type_hint: 'refresh_token',
  });

  if (zitadelClientSecret) {
    body.set('client_secret', zitadelClientSecret);
  }

  const response = await fetch(`${zitadelIssuer}/oauth/v2/revoke`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Zitadel oturumu iptal edilemedi: HTTP ${response.status}`);
  }
}

const zitadelScopes = [
  'openid',
  'profile',
  'offline_access',
  'urn:zitadel:iam:org:project:roles',
  ...(zitadelProjectId
    ? [`urn:zitadel:iam:org:project:id:${zitadelProjectId}:aud`]
    : []),
];

const config = {
  providers: [
    Zitadel({
      clientId: zitadelClientId,
      clientSecret: zitadelClientSecret,
      issuer: zitadelIssuer,
      authorization: { params: { scope: zitadelScopes.join(' ') } },
    }),
  ],
  pages: {
    signIn: '/login',
    error: '/login',
  },
  session: {
    strategy: 'jwt',
    maxAge: 8 * 60 * 60,
  },
  events: {
    async signOut(message) {
      const token = 'token' in message ? message.token : null;

      try {
        await endZitadelSession(token?.refreshToken);
      } catch (error) {
        console.error(
          'Zitadel SSO oturumu kapatılamadı; yerel oturum kapatılmaya devam ediyor.',
          error instanceof Error ? error.message : undefined,
        );
      }
    },
  },
  callbacks: {
    async jwt({ token, account }) {
      if (account?.access_token) {
        return {
          ...token,
          accessToken: account.access_token,
          refreshToken: account.refresh_token,
          expiresAt: account.expires_at ?? Math.floor(Date.now() / 1000) + 300,
          roles: rolesFromAccessToken(account.access_token),
          authError: undefined,
        };
      }

      const expiresAt =
        typeof token.expiresAt === 'number' ? token.expiresAt : undefined;

      if (
        expiresAt &&
        Date.now() < expiresAt * 1000 - 30_000 &&
        accessTokenHasSubject(token.accessToken)
      ) {
        return token;
      }

      return refreshAccessToken(token);
    },
    session({ session, token }) {
      session.user.id = token.sub ?? '';
      session.user.roles = filterApplicationRoles(token.roles);
      session.apiAccessToken =
        typeof token.accessToken === 'string' ? token.accessToken : undefined;
      session.authError =
        token.authError === 'RefreshTokenError'
          ? 'RefreshTokenError'
          : undefined;
      return session;
    },
    authorized({ auth, request }) {
      const pathname = request.nextUrl.pathname;
      return pathname === '/login' || Boolean(auth?.user);
    },
  },
  trustHost: true,
} satisfies NextAuthConfig;

export const { handlers, signIn, signOut, auth } = NextAuth(config);
