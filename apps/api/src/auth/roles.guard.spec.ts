import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import type { AppRole } from './app-role';
import type { AuthUser } from './auth-user';
import { IS_PUBLIC_KEY } from './public.decorator';
import { ANY_REQUIRED_ROLES_KEY, REQUIRED_ROLES_KEY } from './roles.decorator';
import { RolesGuard } from './roles.guard';

function contextWithUser(user?: AuthUser): ExecutionContext {
  return {
    getHandler: vi.fn(),
    getClass: vi.fn(),
    switchToHttp: () => ({
      getRequest: () => ({ headers: {}, user }),
    }),
  } as unknown as ExecutionContext;
}

function contextWithRoles(
  realmRoles: string[],
  clientRoles: string[] = [],
): ExecutionContext {
  return contextWithUser({
    subject: 'user-id',
    realmRoles,
    clientRoles,
  });
}

describe('RolesGuard', () => {
  function guardWith(options: {
    isPublic?: boolean;
    required?: AppRole[];
    any?: AppRole[];
  }) {
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => {
        if (key === IS_PUBLIC_KEY) return options.isPublic;
        if (key === REQUIRED_ROLES_KEY) return options.required;
        if (key === ANY_REQUIRED_ROLES_KEY) return options.any;
        return undefined;
      }),
    } as unknown as Reflector;

    return new RolesGuard(reflector);
  }

  it('skips role checks on @Public() endpoints even when class roles exist', () => {
    const guard = guardWith({
      isPublic: true,
      required: ['platform_admin'],
    });

    expect(guard.canActivate(contextWithUser(undefined))).toBe(true);
  });

  it('throws UnauthorizedException instead of TypeError when user is missing', () => {
    const guard = guardWith({ required: ['platform_admin'] });

    expect(() => guard.canActivate(contextWithUser(undefined))).toThrow(
      UnauthorizedException,
    );
  });

  it('accepts a user with every required role', () => {
    const guard = guardWith({ required: ['platform_admin'] });
    expect(guard.canActivate(contextWithRoles(['platform_admin']))).toBe(true);
  });

  it('rejects a user without the required role', () => {
    const guard = guardWith({ required: ['platform_admin'] });
    expect(() => guard.canActivate(contextWithRoles(['portal_user']))).toThrow(
      ForbiddenException,
    );
  });

  it('accepts a user with any one of the alternative roles from clientRoles', () => {
    const guard = guardWith({ any: ['canteen_manager', 'canteen_operator'] });

    expect(
      guard.canActivate(contextWithRoles(['portal_user'], ['canteen_manager'])),
    ).toBe(true);
  });

  it('rejects a user without any alternative role', () => {
    const guard = guardWith({ any: ['canteen_manager', 'canteen_operator'] });

    expect(() => guard.canActivate(contextWithRoles(['portal_user']))).toThrow(
      ForbiddenException,
    );
  });

  it('enforces both required and alternative role rules when combined', () => {
    const guard = guardWith({
      required: ['canteen_manager'],
      any: ['canteen_manager', 'canteen_operator'],
    });

    expect(() =>
      guard.canActivate(
        contextWithRoles(['portal_user'], ['canteen_operator']),
      ),
    ).toThrow(ForbiddenException);
    expect(
      guard.canActivate(contextWithRoles(['portal_user'], ['canteen_manager'])),
    ).toBe(true);
  });
});
