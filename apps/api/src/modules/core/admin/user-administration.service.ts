import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import {
  IdentityAdminProvider,
  IdentityProviderError,
  type IdentityUserDetails,
} from './identity-admin.provider';
import { parseUpdateUserRolesInput } from './update-user-roles.input';

export interface AdminUserSummary {
  id: string;
  authSubject: string;
  phoneE164: string;
  firstName: string;
  lastName: string;
  status: 'ACTIVE' | 'SUSPENDED';
  roles: string[];
}

@Injectable()
export class UserAdministrationService {
  private readonly logger = new Logger(UserAdministrationService.name);

  constructor(private readonly identityProvider: IdentityAdminProvider) {}

  async list(): Promise<AdminUserSummary[]> {
    try {
      const users = await this.identityProvider.listUserAdministrationDetails();

      return users
        .filter((user) => user.initialPasswordChanged)
        .map((user) => this.toSummary(user));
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
      const user = await this.identityProvider.replaceUserApplicationRoles(
        identityUserId,
        roles,
      );
      return this.toSummary(user);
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

  private toSummary(user: IdentityUserDetails): AdminUserSummary {
    return {
      id: user.id,
      authSubject: user.id,
      phoneE164: user.username,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.enabled ? 'ACTIVE' : 'SUSPENDED',
      roles: user.roles,
    };
  }
}
