import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppRole } from '../../../auth/app-role';
import {
  ASSIGNABLE_USER_ROLES,
  type AssignableUserRole,
} from './create-user.input';
import {
  type CreateIdentityUserInput,
  IdentityAdminProvider,
  IdentityProviderError,
  type IdentityUserDetails,
} from './identity-admin.provider';

interface ZitadelHumanProfile {
  givenName?: string;
  familyName?: string;
}

interface ZitadelHumanDetails {
  profile?: ZitadelHumanProfile;
  email?: { email?: string };
  phone?: { phone?: string };
  passwordChangeRequired?: boolean;
}

interface ZitadelUserRecord {
  userId?: string;
  id?: string;
  username?: string;
  preferredLoginName?: string;
  state?: string;
  human?: ZitadelHumanDetails;
}

interface ZitadelListUsersResponse {
  result?: ZitadelUserRecord[];
}

interface ZitadelGetUserResponse {
  user?: ZitadelUserRecord;
}

interface ZitadelUserGrant {
  id?: string;
  grantId?: string;
  userId?: string;
  projectId?: string;
  roleKeys?: string[];
  roles?: string[];
}

interface ZitadelSearchGrantsResponse {
  result?: ZitadelUserGrant[];
}

const managedRoles = new Set<string>(['portal_user', ...ASSIGNABLE_USER_ROLES]);

@Injectable()
export class ZitadelAdminService extends IdentityAdminProvider {
  private readonly logger = new Logger(ZitadelAdminService.name);
  private readonly baseUrl: string;
  private readonly adminToken: string;
  private readonly projectId: string;
  private readonly orgId?: string;
  private readonly internalEmailDomain: string;

  constructor(config: ConfigService) {
    super();

    this.baseUrl = (config.get<string>('ZITADEL_ISSUER') ?? '')
      .trim()
      .replace(/\/+$/, '');
    this.adminToken = (config.get<string>('ZITADEL_ADMIN_TOKEN') ?? '').trim();
    this.projectId = (
      config.get<string>('ZITADEL_PROJECT_ID') ??
      config.get<string>('ZITADEL_AUDIENCE') ??
      ''
    ).trim();
    const orgId = (config.get<string>('ZITADEL_ORG_ID') ?? '').trim();
    this.orgId = orgId || undefined;
    this.internalEmailDomain = (
      config.get<string>('ZITADEL_INTERNAL_EMAIL_DOMAIN') ?? 'hizmet.local'
    )
      .trim()
      .toLowerCase();

    if (!this.baseUrl || !this.adminToken || !this.projectId) {
      throw new Error(
        'Zitadel yönetim servisi ayarları eksik (ZITADEL_ISSUER, ZITADEL_ADMIN_TOKEN, ZITADEL_PROJECT_ID).',
      );
    }
  }

  async createUser(
    input: CreateIdentityUserInput,
    roles: AppRole[],
  ): Promise<string> {
    const roleKeys = [...new Set<string>(roles)];
    const zitadelEmail =
      input.email ??
      `s${input.studentId.toLowerCase()}@${this.internalEmailDomain}`;
    let userId: string | undefined;

    try {
      const response = await this.request('/v2/users/human', {
        method: 'POST',
        body: JSON.stringify({
          username: input.phoneE164,
          ...(this.orgId ? { organization: { orgId: this.orgId } } : {}),
          profile: {
            givenName: input.firstName,
            familyName: input.lastName,
          },
          email: {
            email: zitadelEmail,
            isVerified: true,
          },
          phone: {
            phone: input.phoneE164,
            isVerified: true,
          },
          password: {
            password: input.temporaryPassword,
            changeRequired: true,
          },
        }),
      });

      if (response.status === 409) {
        throw new IdentityProviderError(
          409,
          'Bu telefon numarası veya e-posta adresiyle bir hesap zaten var.',
        );
      }

      if (!response.ok) {
        throw await this.responseError(response, 'Kullanıcı oluşturulamadı.');
      }

      const body = (await response.json()) as { userId?: string };

      if (!body.userId) {
        throw new IdentityProviderError(
          502,
          'Zitadel yeni kullanıcı kimliğini döndürmedi.',
        );
      }

      userId = body.userId;

      if (roleKeys.length > 0) {
        await this.createGrant(userId, roleKeys);
      }

      return userId;
    } catch (error) {
      if (userId) {
        try {
          await this.deleteUser(userId);
        } catch (cleanupError) {
          this.logger.error(
            `Rol ataması başarısız olan Zitadel kullanıcısı temizlenemedi: ${userId}`,
            cleanupError instanceof Error ? cleanupError.stack : undefined,
          );
        }
      }

      throw error;
    }
  }

  async deleteUser(userId: string): Promise<void> {
    const response = await this.request(
      `/v2/users/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );

    if (
      response.status !== 200 &&
      response.status !== 204 &&
      response.status !== 404
    ) {
      throw await this.responseError(response, 'Kullanıcı temizlenemedi.');
    }
  }

  async listUserAdministrationDetails(): Promise<IdentityUserDetails[]> {
    const [usersResponse, grantsResponse] = await Promise.all([
      this.postJson<ZitadelListUsersResponse>('/v2/users', {
        query: { limit: 1000 },
        queries: [{ typeQuery: { type: 'TYPE_HUMAN' } }],
      }),
      this.postJson<ZitadelSearchGrantsResponse>(
        '/management/v1/users/grants/_search',
        {
          query: { limit: 1000 },
          queries: [{ projectIdQuery: { projectId: this.projectId } }],
        },
      ),
    ]);

    const rolesByUserId = new Map<string, string[]>();

    for (const grant of grantsResponse.result ?? []) {
      if (!grant.userId) continue;

      const grantRoles = (grant.roleKeys ?? grant.roles ?? []).filter((role) =>
        managedRoles.has(role),
      );
      const existing = rolesByUserId.get(grant.userId) ?? [];
      rolesByUserId.set(grant.userId, [
        ...new Set([...existing, ...grantRoles]),
      ]);
    }

    return (usersResponse.result ?? [])
      .filter((user) => this.isManageableUser(user))
      .map((user) => {
        const id = this.extractUserId(user);
        return this.toDetails(user, rolesByUserId.get(id) ?? []);
      });
  }

  async replaceUserApplicationRoles(
    userId: string,
    roles: AssignableUserRole[],
  ): Promise<IdentityUserDetails> {
    const userResponse = await this.request(
      `/v2/users/${encodeURIComponent(userId)}`,
      { method: 'GET' },
    );

    if (userResponse.status === 404) {
      throw new IdentityProviderError(
        404,
        'Kullanıcı Zitadel üzerinde bulunamadı.',
      );
    }

    if (!userResponse.ok) {
      throw await this.responseError(
        userResponse,
        'Kullanıcı bilgileri okunamadı.',
      );
    }

    const userPayload = (await userResponse.json()) as ZitadelGetUserResponse;
    const user = userPayload.user;

    if (!user) {
      throw new IdentityProviderError(
        404,
        'Kullanıcı Zitadel üzerinde bulunamadı.',
      );
    }

    const desiredRoles = [...new Set<string>(['portal_user', ...roles])];
    const grantsResponse = await this.postJson<ZitadelSearchGrantsResponse>(
      '/management/v1/users/grants/_search',
      {
        query: { limit: 10 },
        queries: [
          { userIdQuery: { userId } },
          { projectIdQuery: { projectId: this.projectId } },
        ],
      },
    );
    const existingGrant = (grantsResponse.result ?? [])[0];
    const existingGrantId = existingGrant?.id ?? existingGrant?.grantId;

    if (existingGrantId) {
      const updateResponse = await this.request(
        `/management/v1/users/${encodeURIComponent(userId)}/grants/${encodeURIComponent(existingGrantId)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ roleKeys: desiredRoles }),
        },
      );

      if (!updateResponse.ok) {
        throw await this.responseError(
          updateResponse,
          'Kullanıcı rolleri güncellenemedi.',
        );
      }
    } else {
      await this.createGrant(userId, desiredRoles);
    }

    return this.toDetails(user, desiredRoles);
  }

  private async createGrant(userId: string, roleKeys: string[]): Promise<void> {
    const response = await this.request(
      `/management/v1/users/${encodeURIComponent(userId)}/grants`,
      {
        method: 'POST',
        body: JSON.stringify({
          projectId: this.projectId,
          roleKeys,
        }),
      },
    );

    if (!response.ok) {
      throw await this.responseError(response, 'Kullanıcı rolleri atanamadı.');
    }
  }

  private isManageableUser(user: ZitadelUserRecord): boolean {
    const id = this.extractUserId(user);
    const username = (user.username ?? user.preferredLoginName ?? '').trim();

    return (
      id.length > 0 &&
      username.length > 0 &&
      Boolean(user.human) &&
      user.state !== 'USER_STATE_DELETED'
    );
  }

  private extractUserId(user: ZitadelUserRecord): string {
    return (user.userId ?? user.id ?? '').trim();
  }

  private toDetails(
    user: ZitadelUserRecord,
    roles: string[],
  ): IdentityUserDetails {
    const username = (user.username ?? user.preferredLoginName ?? '').trim();
    const rawEmail = (user.human?.email?.email ?? '').trim().toLowerCase();
    const internalSuffix = `@${this.internalEmailDomain}`;
    const email =
      rawEmail && !rawEmail.endsWith(internalSuffix)
        ? rawEmail
        : username.includes('@') &&
            !username.toLowerCase().endsWith(internalSuffix)
          ? username
          : null;
    const phoneE164 =
      (user.human?.phone?.phone ?? '').trim() ||
      (username.startsWith('+') ? username : '');

    return {
      id: this.extractUserId(user),
      username,
      email,
      phoneE164,
      firstName: user.human?.profile?.givenName?.trim() ?? '',
      lastName: user.human?.profile?.familyName?.trim() ?? '',
      enabled: user.state === 'USER_STATE_ACTIVE',
      roles: [...new Set(roles)],
      initialPasswordChanged: user.human?.passwordChangeRequired !== true,
    };
  }

  private async postJson<Result>(path: string, body: unknown): Promise<Result> {
    const response = await this.request(path, {
      method: 'POST',
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw await this.responseError(response, 'Zitadel API isteği başarısız.');
    }

    return (await response.json()) as Result;
  }

  private request(path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.adminToken}`);
    headers.set('Accept', 'application/json');

    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    if (this.orgId) {
      headers.set('x-zitadel-orgid', this.orgId);
    }

    return fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
      cache: 'no-store',
    });
  }

  private async responseError(
    response: Response,
    fallbackMessage: string,
  ): Promise<IdentityProviderError> {
    let detail = '';

    try {
      const payload = (await response.json()) as {
        message?: string;
        details?: Array<{ message?: string }>;
      };
      detail = payload.message ?? payload.details?.[0]?.message ?? '';
    } catch {
      // ignore non-JSON error bodies
    }

    return new IdentityProviderError(
      response.status,
      detail ? `${fallbackMessage} (${detail})` : fallbackMessage,
    );
  }
}
