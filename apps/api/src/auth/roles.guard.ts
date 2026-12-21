import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AppRole } from './app-role';
import type { IncomingAuthRequest } from './authenticated-request';
import { IS_PUBLIC_KEY } from './public.decorator';
import { ANY_REQUIRED_ROLES_KEY, REQUIRED_ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<AppRole[]>(
      REQUIRED_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    const anyRequiredRoles = this.reflector.getAllAndOverride<AppRole[]>(
      ANY_REQUIRED_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles?.length && !anyRequiredRoles?.length) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<IncomingAuthRequest>();

    if (!user) {
      throw new UnauthorizedException(
        'Kimliği doğrulanmış kullanıcı bulunamadı.',
      );
    }

    const assignedRoles = new Set([...user.realmRoles, ...user.clientRoles]);

    const hasEveryRequiredRole =
      !requiredRoles?.length ||
      requiredRoles.every((role) => assignedRoles.has(role));
    const hasAnyRequiredRole =
      !anyRequiredRoles?.length ||
      anyRequiredRoles.some((role) => assignedRoles.has(role));

    if (!hasEveryRequiredRole || !hasAnyRequiredRole) {
      throw new ForbiddenException('Bu işlem için gerekli rol bulunmuyor.');
    }

    return true;
  }
}
