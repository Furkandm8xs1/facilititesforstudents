import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';

import {
  authUserFromZitadelClaims,
  ZitadelJwtService,
} from './zitadel-jwt.service';

describe('authUserFromZitadelClaims', () => {
  it('reads identity and maps Zitadel role claim objects into AuthUser', () => {
    const user = authUserFromZitadelClaims({
      sub: '278419283746519283',
      preferred_username: '+905551112233',
      'urn:zitadel:iam:org:project:roles': {
        portal_user: { '111': 'hizmet.localhost' },
        platform_admin: { '111': 'hizmet.localhost' },
        canteen_operator: { '111': 'hizmet.localhost' },
        wallet_cashier: { '111': 'hizmet.localhost' },
      },
    });

    expect(user).toEqual({
      subject: '278419283746519283',
      preferredUsername: '+905551112233',
      realmRoles: ['portal_user', 'platform_admin'],
      clientRoles: ['canteen_operator', 'wallet_cashier'],
    });
  });

  it('merges project-specific Zitadel role claims without duplicates', () => {
    const user = authUserFromZitadelClaims(
      {
        sub: '278419283746519283',
        'urn:zitadel:iam:org:project:roles': {
          portal_user: { '111': 'hizmet.localhost' },
        },
        'urn:zitadel:iam:org:project:987654321:roles': {
          portal_user: { '111': 'hizmet.localhost' },
          laundry_manager: { '111': 'hizmet.localhost' },
        },
      },
      '987654321',
    );

    expect(user.realmRoles).toEqual(['portal_user']);
    expect(user.clientRoles).toEqual(['laundry_manager']);
  });

  it('throws when sub claim is missing or blank', () => {
    expect(() => authUserFromZitadelClaims({ sub: '   ' })).toThrow(
      'Token içinde sub alanı bulunamadı.',
    );
  });
});

describe('ZitadelJwtService', () => {
  it('throws when ZITADEL_ISSUER or ZITADEL_AUDIENCE is missing', () => {
    const config = {
      get: () => undefined,
    } as unknown as ConfigService;

    expect(() => new ZitadelJwtService(config)).toThrow(
      'ZITADEL_ISSUER ve ZITADEL_AUDIENCE tanımlanmalıdır.',
    );
  });
});
