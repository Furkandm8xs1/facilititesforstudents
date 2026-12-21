import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IdentityProviderError } from './identity-admin.provider';
import {
  ZitadelAdminError,
  ZitadelAdminService,
} from './zitadel-admin.service';

function createConfig(overrides: Record<string, string | undefined> = {}) {
  const values: Record<string, string | undefined> = {
    ZITADEL_ISSUER: 'http://zitadel.localhost:8080/',
    ZITADEL_ADMIN_TOKEN: 'test-pat-token',
    ZITADEL_PROJECT_ID: '987654321',
    ...overrides,
  };

  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('ZitadelAdminService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates a human user with password change required and assigns project roles', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ userId: '278419283746519283' }))
      .mockResolvedValueOnce(jsonResponse({ userGrantId: 'grant-1' }));

    const service = new ZitadelAdminService(createConfig());
    const userId = await service.createUser(
      {
        firstName: 'Ali',
        lastName: 'Yılmaz',
        phoneE164: '+905551112233',
        temporaryPassword: 'TempPassword1!',
        roles: ['canteen_operator'],
      },
      ['portal_user'],
      ['canteen_operator'],
    );

    expect(userId).toBe('278419283746519283');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://zitadel.localhost:8080/v2/users/human',
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://zitadel.localhost:8080/management/v1/users/278419283746519283/grants',
    );
  });

  it('deletes the created Zitadel user if role assignment fails', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ userId: '278419283746519283' }))
      .mockResolvedValueOnce(jsonResponse({ message: 'grant failed' }, 500))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const service = new ZitadelAdminService(createConfig());

    await expect(
      service.createUser(
        {
          firstName: 'Ali',
          lastName: 'Yılmaz',
          phoneE164: '+905551112233',
          temporaryPassword: 'TempPassword1!',
          roles: ['wallet_cashier'],
        },
        ['portal_user'],
        ['wallet_cashier'],
      ),
    ).rejects.toBeInstanceOf(ZitadelAdminError);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://zitadel.localhost:8080/v2/users/278419283746519283',
    );
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('DELETE');
  });

  it('throws a 409 IdentityProviderError when username already exists', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ message: 'already exists' }, 409),
    );

    const service = new ZitadelAdminService(createConfig());

    await expect(
      service.createUser(
        {
          firstName: 'Ali',
          lastName: 'Yılmaz',
          phoneE164: '+905551112233',
          temporaryPassword: 'TempPassword1!',
          roles: [],
        },
        ['portal_user'],
        [],
      ),
    ).rejects.toMatchObject({
      status: 409,
    });
  });

  it('lists human users merged with their project grants', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          result: [
            {
              userId: '1001',
              username: '+905551112233',
              state: 'USER_STATE_ACTIVE',
              human: {
                profile: { givenName: 'Ali', familyName: 'Yılmaz' },
                passwordChangeRequired: false,
              },
            },
            {
              userId: '1002',
              username: '+905550000001',
              state: 'USER_STATE_INITIAL',
              human: {
                profile: { givenName: 'Yeni', familyName: 'Kullanıcı' },
                passwordChangeRequired: true,
              },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          result: [
            {
              userId: '1001',
              projectId: '987654321',
              roleKeys: ['portal_user', 'wallet_cashier', 'unknown_role'],
            },
          ],
        }),
      );

    const service = new ZitadelAdminService(createConfig());
    const users = await service.listUserAdministrationDetails();

    expect(users).toEqual([
      {
        id: '1001',
        username: '+905551112233',
        firstName: 'Ali',
        lastName: 'Yılmaz',
        enabled: true,
        roles: ['portal_user', 'wallet_cashier'],
        initialPasswordChanged: true,
      },
      {
        id: '1002',
        username: '+905550000001',
        firstName: 'Yeni',
        lastName: 'Kullanıcı',
        enabled: false,
        roles: [],
        initialPasswordChanged: false,
      },
    ]);
  });

  it('updates an existing project grant when replacing user roles', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          user: {
            userId: '1001',
            username: '+905551112233',
            state: 'USER_STATE_ACTIVE',
            human: {
              profile: { givenName: 'Ali', familyName: 'Yılmaz' },
              passwordChangeRequired: false,
            },
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          result: [{ id: 'grant-99', userId: '1001', projectId: '987654321' }],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({}));

    const service = new ZitadelAdminService(createConfig());
    const updated = await service.replaceUserApplicationRoles('1001', [
      'platform_admin',
      'laundry_manager',
    ]);

    expect(updated.roles).toEqual([
      'portal_user',
      'platform_admin',
      'laundry_manager',
    ]);
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://zitadel.localhost:8080/management/v1/users/1001/grants/grant-99',
    );
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PUT');
  });

  it('throws 404 IdentityProviderError when user is missing on role update', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ message: 'not found' }, 404),
    );

    const service = new ZitadelAdminService(createConfig());

    await expect(
      service.replaceUserApplicationRoles('missing-id', []),
    ).rejects.toBeInstanceOf(IdentityProviderError);
  });
});
