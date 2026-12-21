import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { IncomingAuthRequest } from './authenticated-request';
import { IS_PUBLIC_KEY } from './public.decorator';
import { TokenVerifier } from './token-verifier';

function extractBearerToken(
  authorization: string | string[] | undefined,
): string | null {
  if (typeof authorization !== 'string') {
    return null;
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  return match ? match[1] : null;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly tokenVerifier: TokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<IncomingAuthRequest>();
    const token = extractBearerToken(request.headers.authorization);

    if (!token) {
      throw new UnauthorizedException('Geçerli bir erişim belirteci gerekli.');
    }

    try {
      request.user = await this.tokenVerifier.verify(token);
      return true;
    } catch (error) {
      this.logger.warn(
        `Erişim belirteci doğrulanamadı: ${error instanceof Error ? error.message : 'bilinmeyen hata'}`,
      );
      throw new UnauthorizedException('Erişim belirteci doğrulanamadı.');
    }
  }
}
