import { SetMetadata } from '@nestjs/common';

import type { AppRole } from './app-role';

export const REQUIRED_ROLES_KEY = 'requiredRoles';
export const ANY_REQUIRED_ROLES_KEY = 'anyRequiredRoles';
export const RequireRoles = (...roles: AppRole[]) =>
  SetMetadata(REQUIRED_ROLES_KEY, roles);
export const RequireAnyRole = (...roles: AppRole[]) =>
  SetMetadata(ANY_REQUIRED_ROLES_KEY, roles);
