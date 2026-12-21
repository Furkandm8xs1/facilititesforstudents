import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { UserProfileRepository } from '../user-profile.repository';
import type { IdentityAdminProvider } from './identity-admin.provider';
import { UserProvisioningService } from './user-provisioning.service';

const input = {
  firstName: 'Sistem',
  lastName: 'Yöneticisi',
  phoneE164: '+905550000000',
  temporaryPassword: 'Hizmet-Test-2026!',
  roles: [
    'platform_admin',
    'canteen_manager',
    'canteen_operator',
    'kitchen_manager',
    'kitchen_operator',
    'laundry_manager',
    'laundry_operator',
    'wallet_cashier',
  ],
};

describe('UserProvisioningService', () => {
  it('creates the identity before the application profile', async () => {
    const identityProvider = {
      createUser: vi.fn().mockResolvedValue('278419283746519283'),
      deleteUser: vi.fn(),
    };
    const userProfiles = {
      create: vi.fn().mockResolvedValue({ id: 'profile-id' }),
    };
    const service = new UserProvisioningService(
      identityProvider as unknown as IdentityAdminProvider,
      userProfiles as unknown as UserProfileRepository,
    );

    const result = await service.create(input);

    expect(identityProvider.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ phoneE164: '+905550000000' }),
      ['portal_user', 'platform_admin'],
      input.roles,
    );
    expect(userProfiles.create).toHaveBeenCalledWith(
      '278419283746519283',
      expect.objectContaining({ firstName: 'Sistem' }),
    );
    expect(result.mustChangePassword).toBe(true);
  });

  it('removes the new identity user when PostgreSQL rejects it', async () => {
    const identityProvider = {
      createUser: vi.fn().mockResolvedValue('278419283746519283'),
      deleteUser: vi.fn().mockResolvedValue(undefined),
    };
    const userProfiles = {
      create: vi.fn().mockRejectedValue({ code: '23505' }),
    };
    const service = new UserProvisioningService(
      identityProvider as unknown as IdentityAdminProvider,
      userProfiles as unknown as UserProfileRepository,
    );

    await expect(service.create(input)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(identityProvider.deleteUser).toHaveBeenCalledWith(
      '278419283746519283',
    );
  });
});
