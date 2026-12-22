import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IdentityProviderError } from './identity-admin.provider';
import { ZitadelAdminService } from './zitadel-admin.service';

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

  it('creates a human user with phone username, internal fallback email when omitted, and project roles', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ userId: '278419283746519283' }))
      .mockResolvedValueOnce(jsonResponse({ userGrantId: 'grant-1' }));

    const service = new ZitadelAdminService(createConfig());
    const userId = await service.createUser(
      {
        firstName: 'Ali',
        lastName: 'Yılmaz',
        email: null,
        phoneE164: '+905551112233',
        studentId: '2626',
        temporaryPassword: 'TempPassword1!',
      },
      ['portal_user', 'canteen_operator'],
    );

    expect(userId).toBe('278419283746519283');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const createdBody = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}'),
    ) as {
      username?: string;
      email?: { email?: string; isVerified?: boolean };
      phone?: { phone?: string; isVerified?: boolean };
    };
    expect(createdBody.username).toBe('+905551112233');
    expect(createdBody.email).toEqual({
      email: 's2626@hizmet.local',
      isVerified: true,
    });
    expect(createdBody.phone).toEqual({
      phone: '+905551112233',
      isVerified: true,
    });
  });

  it('uses real email when provided while keeping phone as username', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ userId: '278419283746519284' }))
      .mockResolvedValueOnce(jsonResponse({ userGrantId: 'grant-2' }));

    const service = new ZitadelAdminService(createConfig());
    await service.createUser(
      {
        firstName: 'Ali',
        lastName: 'Yılmaz',
        email: 'ali@example.com',
        phoneE164: '+905551112233',
        studentId: '2626',
        temporaryPassword: 'TempPassword1!',
      },
      ['portal_user'],
    );

    const createdBody = JSON.parse(
      String(fetchMock.mock.calls[0]?.[1]?.body ?? '{}'),
    ) as {
      username?: string;
      email?: { email?: string; isVerified?: boolean };
    };
    expect(createdBody.username).toBe('+905551112233');
    expect(createdBody.email).toEqual({
      email: 'ali@example.com',
      isVerified: true,
    });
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
          email: null,
          phoneE164: '+905551112233',
          studentId: '2626',
          temporaryPassword: 'TempPassword1!',
        },
        ['portal_user', 'wallet_cashier'],
      ),
    ).rejects.toBeInstanceOf(IdentityProviderError);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('DELETE');
  });

  it('hides synthetic internal emails when listing human users', async () => {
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
                email: { email: 's2626@hizmet.local' },
                phone: { phone: '+905551112233' },
                passwordChangeRequired: false,
              },
            },
            {
              userId: '1002',
              username: '+905550000001',
              state: 'USER_STATE_ACTIVE',
              human: {
                profile: { givenName: 'Yeni', familyName: 'Kullanıcı' },
                email: { email: 'yeni@example.com' },
                phone: { phone: '+905550000001' },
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
        email: null,
        phoneE164: '+905551112233',
        firstName: 'Ali',
        lastName: 'Yılmaz',
        enabled: true,
        roles: ['portal_user', 'wallet_cashier'],
        initialPasswordChanged: true,
      },
      {
        id: '1002',
        username: '+905550000001',
        email: 'yeni@example.com',
        phoneE164: '+905550000001',
        firstName: 'Yeni',
        lastName: 'Kullanıcı',
        enabled: true,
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
              phone: { phone: '+905551112233' },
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
