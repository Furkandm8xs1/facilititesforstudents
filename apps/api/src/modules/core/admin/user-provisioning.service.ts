import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { AppRole } from '../../../auth/app-role';
import {
  type ProfileConflict,
  UserProfileRepository,
} from '../user-profile.repository';
import {
  isLegacyKeycloakSubject,
  parseCreateUserInput,
  parseLinkLegacyUserInput,
  parseProfileId,
} from './create-user.input';
import {
  IdentityAdminProvider,
  IdentityProviderError,
} from './identity-admin.provider';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

@Injectable()
export class UserProvisioningService {
  private readonly logger = new Logger(UserProvisioningService.name);

  constructor(
    private readonly identityProvider: IdentityAdminProvider,
    private readonly userProfiles: UserProfileRepository,
  ) {}

  async create(rawInput: unknown) {
    const input = parseCreateUserInput(rawInput);
    const roles: AppRole[] = ['portal_user', ...input.roles];
    const studentId = await this.userProfiles.resolveUniqueStudentId(
      input.entryYear,
      input.studentCode,
    );

    const conflict = await this.userProfiles.findConflict({
      phoneE164: input.phoneE164,
      email: input.email,
      studentCode: input.studentCode,
      studentId,
    });

    if (conflict) {
      throw this.conflictError(conflict);
    }

    const authSubject = await this.createIdentityUser(
      {
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        phoneE164: input.phoneE164,
        studentId,
        temporaryPassword: input.temporaryPassword,
      },
      roles,
    );

    try {
      const profile = await this.userProfiles.create({
        authSubject,
        email: input.email,
        phoneE164: input.phoneE164,
        firstName: input.firstName,
        lastName: input.lastName,
        studentCode: input.studentCode,
        entryYear: input.entryYear,
        studentId,
      });

      return {
        profile,
        roles,
        mustChangePassword: true,
      };
    } catch (error) {
      await this.cleanupIdentityUser(authSubject);

      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Bu telefon numarası, e-posta adresi veya talebe kodu zaten kayıtlı.',
        );
      }

      this.logger.error(
        'Kullanıcı profili PostgreSQL veritabanına kaydedilemedi.',
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException(
        'Kullanıcı profili kaydedilemedi.',
      );
    }
  }

  async linkLegacyProfile(profileIdValue: unknown, rawInput: unknown) {
    const profileId = parseProfileId(profileIdValue);
    const input = parseLinkLegacyUserInput(rawInput);
    const profile = await this.userProfiles.findById(profileId);

    if (!profile) {
      throw new NotFoundException('Bağlanacak kullanıcı profili bulunamadı.');
    }

    if (!isLegacyKeycloakSubject(profile.auth_subject)) {
      throw new ConflictException(
        'Bu profil zaten bir Zitadel hesabına bağlı.',
      );
    }

    const studentId = await this.userProfiles.resolveUniqueStudentId(
      input.entryYear,
      input.studentCode,
      profile.id,
    );
    const conflict = await this.userProfiles.findConflict(
      {
        email: input.email,
        studentCode: input.studentCode,
        studentId,
      },
      profile.id,
    );

    if (conflict) {
      throw this.conflictError(conflict);
    }

    const roles: AppRole[] = ['portal_user', ...input.roles];
    const authSubject = await this.createIdentityUser(
      {
        firstName: profile.first_name,
        lastName: profile.last_name,
        email: input.email,
        phoneE164: profile.phone_e164,
        studentId,
        temporaryPassword: input.temporaryPassword,
      },
      roles,
    );

    try {
      const updated = await this.userProfiles.relinkIdentity({
        profileId: profile.id,
        authSubject,
        email: input.email,
        studentCode: input.studentCode,
        entryYear: input.entryYear,
        studentId,
      });

      return {
        profile: updated,
        roles,
        mustChangePassword: true,
      };
    } catch (error) {
      await this.cleanupIdentityUser(authSubject);

      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Bu e-posta adresi veya talebe kodu başka bir kullanıcıda kayıtlı.',
        );
      }

      this.logger.error(
        `Eski profil Zitadel hesabına bağlanamadı: ${profile.id}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException(
        'Eski profil Zitadel hesabına bağlanamadı.',
      );
    }
  }

  private async createIdentityUser(
    input: {
      firstName: string;
      lastName: string;
      email: string | null;
      phoneE164: string;
      studentId: string;
      temporaryPassword: string;
    },
    roles: AppRole[],
  ): Promise<string> {
    try {
      return await this.identityProvider.createUser(input, roles);
    } catch (error) {
      if (error instanceof IdentityProviderError && error.status === 409) {
        throw new ConflictException(error.message);
      }

      if (error instanceof IdentityProviderError && error.status === 400) {
        throw new BadRequestException(error.message);
      }

      this.logger.error(
        'Kimlik sunucusunda kullanıcı oluşturma işlemi başarısız oldu.',
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadGatewayException(
        'Kimlik sunucusunda kullanıcı oluşturulamadı.',
      );
    }
  }

  private async cleanupIdentityUser(authSubject: string): Promise<void> {
    try {
      await this.identityProvider.deleteUser(authSubject);
    } catch (cleanupError) {
      this.logger.error(
        `PostgreSQL kaydı başarısız olan kimlik kullanıcısı temizlenemedi: ${authSubject}`,
        cleanupError instanceof Error ? cleanupError.stack : undefined,
      );
      throw new InternalServerErrorException(
        'Kullanıcı kaydı yarım kaldı; sistem yöneticisi müdahalesi gerekiyor.',
      );
    }
  }

  private conflictError(conflict: ProfileConflict): ConflictException {
    switch (conflict.field) {
      case 'phoneE164':
        if (isLegacyKeycloakSubject(conflict.profile.auth_subject)) {
          return new ConflictException(
            `Bu telefon numarası eski kayıtlarda (${conflict.profile.first_name} ${conflict.profile.last_name}) mevcut. Kullanıcılar sayfasından "Zitadel hesabı bağla" ile geçmiş verileri koruyarak aktif edebilirsiniz.`,
          );
        }
        return new ConflictException(
          'Bu telefon numarasıyla bir kullanıcı zaten var.',
        );
      case 'email':
        return new ConflictException(
          'Bu e-posta adresiyle bir kullanıcı zaten var.',
        );
      case 'studentCode':
        return new ConflictException(
          `${conflict.profile.student_code} numaralı talebe kodu şu anda ${conflict.profile.first_name} ${conflict.profile.last_name} kullanıcısında kayıtlı.`,
        );
      case 'studentId':
        return new ConflictException(
          'Bu öğrenci kimlik numarası (student_id) zaten kullanılıyor.',
        );
    }
  }
}
