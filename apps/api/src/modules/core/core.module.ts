import { Module } from '@nestjs/common';

import { AdminUsersController } from './admin/admin-users.controller';
import { IdentityAdminProvider } from './admin/identity-admin.provider';
import { UserAdministrationService } from './admin/user-administration.service';
import { UserProvisioningService } from './admin/user-provisioning.service';
import { ZitadelAdminService } from './admin/zitadel-admin.service';
import { MeController } from './me.controller';
import { UserProfileRepository } from './user-profile.repository';

@Module({
  controllers: [MeController, AdminUsersController],
  providers: [
    UserProfileRepository,
    ZitadelAdminService,
    { provide: IdentityAdminProvider, useExisting: ZitadelAdminService },
    UserAdministrationService,
    UserProvisioningService,
  ],
  exports: [UserProfileRepository],
})
export class CoreModule {}
