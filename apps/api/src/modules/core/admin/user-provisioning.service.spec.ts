import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { UserProfileRepository } from '../user-profile.repository';
import type { IdentityAdminProvider } from './identity-admin.provider';
import { UserProvisioningService } from './user-provisioning.service';

const input = {
  firstName: 'Sistem',
  lastName: 'Yöneticisi',
  phoneE164: '+905550000000',
  studentCode: 26,
  entryYear: 2026,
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
  it('checks conflicts, resolves student_id, creates identity, and inserts profile', async () => {
    const identityProvider = {
      createUser: vi.fn().mockResolvedValue('278419283746519283'),
      deleteUser: vi.fn(),
    };
    const userProfiles = {
      resolveUniqueStudentId: vi.fn().mockResolvedValue('2626'),
      findConflict: vi.fn().mockResolvedValue(null),
      create: vi
        .fn()
        .mockResolvedValue({ id: 'profile-id', student_id: '2626' }),
    };
    const service = new UserProvisioningService(
      identityProvider as unknown as IdentityAdminProvider,
      userProfiles as unknown as UserProfileRepository,
    );

    const result = await service.create(input);

    expect(identityProvider.createUser).toHaveBeenCalledWith(
      expect.objectContaining({
        phoneE164: '+905550000000',
        email: null,
        studentId: '2626',
      }),
      ['portal_user', ...input.roles],
    );
    expect(userProfiles.create).toHaveBeenCalledWith(
      expect.objectContaining({
        authSubject: '278419283746519283',
        studentCode: 26,
        entryYear: 2026,
        studentId: '2626',
      }),
    );
    expect(result.mustChangePassword).toBe(true);
  });

  it('rejects before calling Zitadel when an active student code conflicts', async () => {
    const identityProvider = {
      createUser: vi.fn(),
      deleteUser: vi.fn(),
    };
    const userProfiles = {
      resolveUniqueStudentId: vi.fn().mockResolvedValue('2626'),
      findConflict: vi.fn().mockResolvedValue({
        field: 'studentCode',
        profile: {
          first_name: 'Furkan',
          last_name: 'Çetin',
          student_code: 26,
          auth_subject: '1001',
        },
      }),
    };
    const service = new UserProvisioningService(
      identityProvider as unknown as IdentityAdminProvider,
      userProfiles as unknown as UserProfileRepository,
    );

    await expect(service.create(input)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(identityProvider.createUser).not.toHaveBeenCalled();
  });

  it('removes the new identity user when PostgreSQL rejects it', async () => {
    const identityProvider = {
      createUser: vi.fn().mockResolvedValue('278419283746519283'),
      deleteUser: vi.fn().mockResolvedValue(undefined),
    };
    const userProfiles = {
      resolveUniqueStudentId: vi.fn().mockResolvedValue('2626'),
      findConflict: vi.fn().mockResolvedValue(null),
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
