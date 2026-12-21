import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { createRemoteJWKSet } from 'jose';

import type { AuthUser } from './auth-user';
import { TokenVerifier } from './token-verifier';

type RemoteJwkSet = ReturnType<typeof createRemoteJWKSet>;

const ZITADEL_ROLES_CLAIM = 'urn:zitadel:iam:org:project:roles';
const REALM_LIKE_ROLES = new Set(['portal_user', 'platform_admin']);

function readZitadelRoleMap(value: unknown): string[] {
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

export function authUserFromZitadelClaims(
  claims: Record<string, unknown>,
  projectId?: string,
): AuthUser {
  if (typeof claims.sub !== 'string' || !claims.sub.trim()) {
    throw new Error('Token içinde sub alanı bulunamadı.');
  }

  const projectSpecificClaim = projectId
    ? `urn:zitadel:iam:org:project:${projectId}:roles`
    : undefined;

  const allRoles = [
    ...new Set([
      ...readZitadelRoleMap(claims[ZITADEL_ROLES_CLAIM]),
      ...(projectSpecificClaim
        ? readZitadelRoleMap(claims[projectSpecificClaim])
        : []),
    ]),
  ];

  const realmRoles = allRoles.filter((role) => REALM_LIKE_ROLES.has(role));
  const clientRoles = allRoles.filter((role) => !REALM_LIKE_ROLES.has(role));

  return {
    subject: claims.sub,
    preferredUsername:
      typeof claims.preferred_username === 'string'
        ? claims.preferred_username
        : undefined,
    realmRoles,
    clientRoles,
  };
}

@Injectable()
export class ZitadelJwtService extends TokenVerifier {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly projectId: string;
  private readonly jwksUrl: string;
  private jwks?: RemoteJwkSet;

  constructor(config: ConfigService) {
    super();

    this.issuer = (config.get<string>('ZITADEL_ISSUER') ?? '')
      .trim()
      .replace(/\/+$/, '');
    this.audience = (config.get<string>('ZITADEL_AUDIENCE') ?? '').trim();
    this.projectId = (
      config.get<string>('ZITADEL_PROJECT_ID') ?? this.audience
    ).trim();
    this.jwksUrl = (
      config.get<string>('ZITADEL_JWKS_URI') ?? `${this.issuer}/oauth/v2/keys`
    ).trim();

    if (!this.issuer || !this.audience) {
      throw new Error('ZITADEL_ISSUER ve ZITADEL_AUDIENCE tanımlanmalıdır.');
    }
  }

  async verify(accessToken: string): Promise<AuthUser> {
    const { createRemoteJWKSet, jwtVerify } = await import('jose');
    this.jwks ??= createRemoteJWKSet(new URL(this.jwksUrl));

    const { payload } = await jwtVerify(accessToken, this.jwks, {
      issuer: this.issuer,
      audience: this.audience,
      algorithms: ['RS256'],
    });

    return authUserFromZitadelClaims(payload, this.projectId);
  }
}
