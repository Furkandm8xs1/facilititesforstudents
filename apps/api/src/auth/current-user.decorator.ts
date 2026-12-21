import {
  createParamDecorator,
  type ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';

import type { AuthUser } from './auth-user';
import type { IncomingAuthRequest } from './authenticated-request';

export function extractCurrentUser(context: ExecutionContext): AuthUser {
  const request = context.switchToHttp().getRequest<IncomingAuthRequest>();

  if (!request.user) {
    throw new UnauthorizedException(
      'Kimliği doğrulanmış kullanıcı bulunamadı.',
    );
  }

  return request.user;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser =>
    extractCurrentUser(context),
);
