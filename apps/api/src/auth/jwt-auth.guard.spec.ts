import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import type { AuthUser } from './auth-user';
import type { IncomingAuthRequest } from './authenticated-request';
import { extractCurrentUser } from './current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';
import { IS_PUBLIC_KEY } from './public.decorator';
import { TokenVerifier } from './token-verifier';

const verifiedUser: AuthUser = {
  subject: '6d4b0b68-020a-48ba-ad50-54f7da55b04f',
  preferredUsername: '+905551112233',
  realmRoles: ['portal_user'],
  clientRoles: ['canteen_operator'],
};

function createContext(request: IncomingAuthRequest): ExecutionContext {
  return {
    getHandler: vi.fn(),
    getClass: vi.fn(),
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

function createGuard(isPublic: boolean, verifyImpl: TokenVerifier['verify']) {
  const reflector = {
    getAllAndOverride: vi.fn((key: string) =>
      key === IS_PUBLIC_KEY ? isPublic : undefined,
    ),
  } as unknown as Reflector;
  const verify = vi.fn(verifyImpl);
  const verifier: TokenVerifier = { verify };

  return {
    guard: new JwtAuthGuard(reflector, verifier),
    verify,
  };
}

describe('JwtAuthGuard', () => {
  it('allows @Public() endpoints without verifying a token', async () => {
    const { guard, verify } = createGuard(true, async () => verifiedUser);
    const request: IncomingAuthRequest = { headers: {} };

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
    expect(request.user).toBeUndefined();
  });

  it('rejects requests without an Authorization header', async () => {
    const { guard, verify } = createGuard(false, async () => verifiedUser);
    const request: IncomingAuthRequest = { headers: {} };

    await expect(guard.canActivate(createContext(request))).rejects.toThrow(
      UnauthorizedException,
    );
    expect(verify).not.toHaveBeenCalled();
  });

  it('rejects non-Bearer schemes and blank Bearer tokens without verifying', async () => {
    const { guard, verify } = createGuard(false, async () => verifiedUser);

    await expect(
      guard.canActivate(
        createContext({ headers: { authorization: 'Basic abc123' } }),
      ),
    ).rejects.toThrow(UnauthorizedException);

    await expect(
      guard.canActivate(
        createContext({ headers: { authorization: 'Bearer    ' } }),
      ),
    ).rejects.toThrow(UnauthorizedException);

    expect(verify).not.toHaveBeenCalled();
  });

  it('accepts case-insensitive Bearer tokens and attaches request.user', async () => {
    const { guard, verify } = createGuard(false, async () => verifiedUser);
    const request: IncomingAuthRequest = {
      headers: { authorization: 'bearer valid.jwt.token' },
    };

    await expect(guard.canActivate(createContext(request))).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('valid.jwt.token');
    expect(request.user).toEqual(verifiedUser);
  });

  it('converts verification failures into UnauthorizedException', async () => {
    const { guard } = createGuard(false, async () => {
      throw new Error('JWTExpired');
    });
    const request: IncomingAuthRequest = {
      headers: { authorization: 'Bearer expired.jwt.token' },
    };

    await expect(guard.canActivate(createContext(request))).rejects.toThrow(
      UnauthorizedException,
    );
    expect(request.user).toBeUndefined();
  });
});

describe('extractCurrentUser', () => {
  it('returns the authenticated user attached to the request', () => {
    const context = createContext({ headers: {}, user: verifiedUser });
    expect(extractCurrentUser(context)).toEqual(verifiedUser);
  });

  it('throws UnauthorizedException when request.user is missing', () => {
    const context = createContext({ headers: {} });
    expect(() => extractCurrentUser(context)).toThrow(UnauthorizedException);
  });
});
