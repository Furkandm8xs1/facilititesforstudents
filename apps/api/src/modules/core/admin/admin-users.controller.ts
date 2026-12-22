import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';

import type { AuthenticatedRequest } from '../../../auth/authenticated-request';
import { RequireRoles } from '../../../auth/roles.decorator';
import { UserAdministrationService } from './user-administration.service';
import { UserProvisioningService } from './user-provisioning.service';

const identityUserIdPattern = /^[A-Za-z0-9._:-]{1,128}$/;

@RequireRoles('platform_admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(
    private readonly userProvisioning: UserProvisioningService,
    private readonly userAdministration: UserAdministrationService,
  ) {}

  @Get()
  listUsers() {
    return this.userAdministration.list();
  }

  @Post()
  createUser(@Body() body: unknown) {
    return this.userProvisioning.create(body);
  }

  @Post(':profileId/link-identity')
  linkLegacyProfile(
    @Param('profileId') profileId: string,
    @Body() body: unknown,
  ) {
    return this.userProvisioning.linkLegacyProfile(profileId, body);
  }

  @Patch(':userId/roles')
  updateUserRoles(
    @Param('userId') userId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const normalizedUserId = userId.trim();

    if (!identityUserIdPattern.test(normalizedUserId)) {
      throw new BadRequestException('Kullanıcı kimliği geçerli değil.');
    }

    return this.userAdministration.updateRoles(
      normalizedUserId,
      request.user.subject,
      body,
    );
  }
}
