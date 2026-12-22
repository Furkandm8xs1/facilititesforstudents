import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type {
  UserProfile,
  UserProfileRepository,
} from '../user-profile.repository';
import {
  type IdentityAdminProvider,
  IdentityProviderError,
  type IdentityUserDetails,
} from './identity-admin.provider';
import { UserAdministrationService } from './user-administration.service';

const identityUser: IdentityUserDetails = {
  id: '278419283746519283',
  username: '+905416947430',
  email: null,
  phoneE164: '+905416947430',
  firstName: 'Yunus Baran',
  lastName: 'Yeler',
  enabled: true,
  roles: ['portal_user'],
  initialPasswordChanged: true,
};

const matchingProfile: UserProfile = {
  id: 'b311d215-7c6b-4e1d-96ef-2928bf03915e',
  auth_subject: '278419283746519283',
  email: null,
  phone_e164: '+905416947430',
  first_name: 'Yunus Baran',
  last_name: 'Yeler',
  student_code: 26,
  entry_year: 2026,
  student_id: '2626',
  status: 'ACTIVE',
  created_at: new Date(),
  updated_at: new Date(),
};

function buildService() {
  const identityProvider = {
    listUserAdministrationDetails: vi.fn().mockResolvedValue([identityUser]),
    replaceUserApplicationRoles: vi.fn().mockResolvedValue({
      ...identityUser,
      roles: ['portal_user', 'platform_admin', 'kitchen_manager'],
    }),
  };
  const userProfiles = {
    findAll: vi.fn().mockResolvedValue([matchingProfile]),
    findByAuthSubject: vi.fn().mockResolvedValue(matchingProfile),
  };
  const service = new UserAdministrationService(
    identityProvider as unknown as IdentityAdminProvider,
    userProfiles as unknown as UserProfileRepository,
  );

  return { identityProvider, userProfiles, service };
}

describe('UserAdministrationService', () => {
  it('merges Zitadel users with PostgreSQL profiles including student_code and student_id', async () => {
    const { service } = buildService();

    await expect(service.list()).resolves.toEqual([
      {
        id: identityUser.id,
        profileId: matchingProfile.id,
        authSubject: identityUser.id,
        email: null,
        phoneE164: '+905416947430',
        firstName: 'Yunus Baran',
        lastName: 'Yeler',
        studentCode: 26,
        entryYear: 2026,
        studentId: '2626',
        status: 'ACTIVE',
        lifecycleState: 'ACTIVE',
        initialPasswordChanged: true,
        roles: ['portal_user'],
      },
    ]);
  });

  it('shows newly created users waiting for first password change as PENDING_FIRST_LOGIN', async () => {
    const { identityProvider, service } = buildService();
    identityProvider.listUserAdministrationDetails.mockResolvedValue([
      { ...identityUser, initialPasswordChanged: false },
    ]);

    const users = await service.list();
    expect(users).toHaveLength(1);
    expect(users[0]).toMatchObject({
      id: identityUser.id,
      lifecycleState: 'PENDING_FIRST_LOGIN',
      initialPasswordChanged: false,
    });
  });

  it('includes unlinked legacy PostgreSQL profiles as LEGACY_UNLINKED', async () => {
    const { userProfiles, service } = buildService();
    userProfiles.findAll.mockResolvedValue([
      matchingProfile,
      {
        ...matchingProfile,
        id: '8c96fef3-bf77-470e-ae6a-22103df6dd3d',
        auth_subject: '021465f2-1ce5-4c49-8e6d-ed617f7fc93a',
        phone_e164: '+905333730904',
        first_name: 'Furkan Ali',
        last_name: 'Çetin',
        student_code: null,
        entry_year: null,
        student_id: null,
      },
    ]);

    const users = await service.list();
    expect(users).toHaveLength(2);
    expect(users[1]).toMatchObject({
      profileId: '8c96fef3-bf77-470e-ae6a-22103df6dd3d',
      authSubject: null,
      lifecycleState: 'LEGACY_UNLINKED',
    });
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
