import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import {
  type UserProfile,
  UserProfileRepository,
} from '../user-profile.repository';
import {
  IdentityAdminProvider,
  IdentityProviderError,
  type IdentityUserDetails,
} from './identity-admin.provider';
import { parseUpdateUserRolesInput } from './update-user-roles.input';

export type AdminUserLifecycleState =
  'ACTIVE' | 'PENDING_FIRST_LOGIN' | 'SUSPENDED' | 'PROFILE_MISSING';

export interface AdminUserSummary {
  id: string;
  profileId: string | null;
  authSubject: string;
  email: string | null;
  phoneE164: string;
  firstName: string;
  lastName: string;
  studentCode: number | null;
  entryYear: number | null;
  studentId: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DEPARTED';
  lifecycleState: AdminUserLifecycleState;
  initialPasswordChanged: boolean;
  roles: string[];
}

@Injectable()
export class UserAdministrationService {
  private readonly logger = new Logger(UserAdministrationService.name);

  constructor(
    private readonly identityProvider: IdentityAdminProvider,
    private readonly userProfiles: UserProfileRepository,
  ) {}

  async list(): Promise<AdminUserSummary[]> {
    try {
      const [identityUsers, profiles] = await Promise.all([
        this.identityProvider.listUserAdministrationDetails(),
        this.userProfiles.findAll(),
      ]);

      const profilesBySubject = new Map(
        profiles.map((profile) => [profile.auth_subject, profile]),
      );

      return identityUsers
        .map((user) =>
          this.toSummary(user, profilesBySubject.get(user.id) ?? null),
        )
        .sort((left, right) => {
          const leftCode = left.studentCode ?? Number.MAX_SAFE_INTEGER;
          const rightCode = right.studentCode ?? Number.MAX_SAFE_INTEGER;
          if (leftCode !== rightCode) {
            return leftCode - rightCode;
          }
          return `${left.firstName} ${left.lastName}`.localeCompare(
            `${right.firstName} ${right.lastName}`,
            'tr',
          );
        });
    } catch (error) {
      this.logger.error(
        'Kullanıcılar kimlik sunucusu üzerinden okunamadı.',
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadGatewayException('Kullanıcı listesi okunamadı.');
    }
  }

  async updateRoles(
    identityUserId: string,
    actorSubject: string,
    rawInput: unknown,
  ): Promise<AdminUserSummary> {
    const roles = parseUpdateUserRolesInput(rawInput);

    if (identityUserId === actorSubject && !roles.includes('platform_admin')) {
      throw new BadRequestException(
        'Kendi platform yöneticisi rolünüzü kaldıramazsınız.',
      );
    }

    try {
      const [user, profile] = await Promise.all([
        this.identityProvider.replaceUserApplicationRoles(
          identityUserId,
          roles,
        ),
        this.userProfiles.findByAuthSubject(identityUserId),
      ]);
      return this.toSummary(user, profile);
    } catch (error) {
      if (error instanceof IdentityProviderError && error.status === 404) {
        throw new NotFoundException(
          'Kullanıcı kimlik sunucusu üzerinde bulunamadı.',
        );
      }

      this.logger.error(
        `Kullanıcı rolleri kimlik sunucusu üzerinde güncellenemedi: ${identityUserId}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadGatewayException('Kullanıcı rolleri güncellenemedi.');
    }
  }

  private toSummary(
    user: IdentityUserDetails,
    profile: UserProfile | null,
  ): AdminUserSummary {
    const lifecycleState: AdminUserLifecycleState = !profile
      ? 'PROFILE_MISSING'
      : !user.enabled || profile.status !== 'ACTIVE'
        ? 'SUSPENDED'
        : !user.initialPasswordChanged
          ? 'PENDING_FIRST_LOGIN'
          : 'ACTIVE';

    return {
      id: user.id,
      profileId: profile?.id ?? null,
      authSubject: user.id,
      email: profile?.email ?? user.email,
      phoneE164: profile?.phone_e164 ?? user.phoneE164,
      firstName: profile?.first_name ?? user.firstName,
      lastName: profile?.last_name ?? user.lastName,
      studentCode: profile?.student_code ?? null,
      entryYear: profile?.entry_year ?? null,
      studentId: profile?.student_id ?? null,
      status: profile?.status ?? (user.enabled ? 'ACTIVE' : 'SUSPENDED'),
      lifecycleState,
      initialPasswordChanged: user.initialPasswordChanged,
      roles: user.roles,
    };
  }
}
