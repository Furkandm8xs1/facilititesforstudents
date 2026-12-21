import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import {
  type IdentityAdminProvider,
  IdentityProviderError,
  type IdentityUserDetails,
} from './identity-admin.provider';
import { UserAdministrationService } from './user-administration.service';

const identityUser: IdentityUserDetails = {
  id: '278419283746519283',
  username: '+905416947430',
  firstName: 'Yunus Baran',
  lastName: 'Yeler',
  enabled: true,
  roles: ['portal_user'],
  initialPasswordChanged: true,
};

function buildService() {
  const identityProvider = {
    listUserAdministrationDetails: vi.fn().mockResolvedValue([identityUser]),
    replaceUserApplicationRoles: vi.fn().mockResolvedValue({
      ...identityUser,
      roles: ['portal_user', 'platform_admin', 'kitchen_manager'],
    }),
  };
  const service = new UserAdministrationService(
    identityProvider as unknown as IdentityAdminProvider,
  );

  return { identityProvider, service };
}

describe('UserAdministrationService', () => {
  it('lists password-changed identity users without requiring a profile', async () => {
    const { identityProvider, service } = buildService();

    await expect(service.list()).resolves.toEqual([
      {
        id: identityUser.id,
        authSubject: identityUser.id,
        phoneE164: '+905416947430',
        firstName: 'Yunus Baran',
        lastName: 'Yeler',
        status: 'ACTIVE',
        roles: ['portal_user'],
      },
    ]);
    expect(
      identityProvider.listUserAdministrationDetails,
    ).toHaveBeenCalledOnce();
  });

  it('hides users who have not changed their initial password', async () => {
    const { identityProvider, service } = buildService();
    identityProvider.listUserAdministrationDetails.mockResolvedValue([
      { ...identityUser, initialPasswordChanged: false },
    ]);

    await expect(service.list()).resolves.toEqual([]);
  });

  it('reports a gateway error when the identity user list cannot be read', async () => {
    const { identityProvider, service } = buildService();
    identityProvider.listUserAdministrationDetails.mockRejectedValue(
      new IdentityProviderError(503, 'Unavailable'),
    );

    await expect(service.list()).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('updates assignable roles directly on the identity user', async () => {
    const { identityProvider, service } = buildService();

    await expect(
      service.updateRoles(identityUser.id, 'another-user', {
        roles: ['platform_admin', 'kitchen_manager'],
      }),
    ).resolves.toEqual(
      expect.objectContaining({
        id: identityUser.id,
        roles: ['portal_user', 'platform_admin', 'kitchen_manager'],
      }),
    );
    expect(identityProvider.replaceUserApplicationRoles).toHaveBeenCalledWith(
      identityUser.id,
      ['platform_admin', 'kitchen_manager'],
    );
  });

  it('does not let an administrator remove their own admin role', async () => {
    const { identityProvider, service } = buildService();

    await expect(
      service.updateRoles(identityUser.id, identityUser.id, {
        roles: ['kitchen_manager'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(identityProvider.replaceUserApplicationRoles).not.toHaveBeenCalled();
  });

  it('returns not found when the identity user no longer exists', async () => {
    const { identityProvider, service } = buildService();
    identityProvider.replaceUserApplicationRoles.mockRejectedValue(
      new IdentityProviderError(404, 'User not found'),
    );

    await expect(
      service.updateRoles(identityUser.id, 'another-user', { roles: [] }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
