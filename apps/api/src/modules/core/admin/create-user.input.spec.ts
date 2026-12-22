import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import {
  parseCreateUserInput,
  parseLinkLegacyUserInput,
} from './create-user.input';

describe('parseCreateUserInput', () => {
  it('normalizes phone, optional email, student code, and entry year', () => {
    const input = parseCreateUserInput({
      firstName: ' Ayşe ',
      lastName: ' Yılmaz ',
      email: ' Ayse.Yilmaz@Example.COM ',
      phoneE164: '+90 555 111 22 33',
      studentCode: 26,
      entryYear: 2026,
      temporaryPassword: 'Gecici-Parola1!',
      roles: ['canteen_operator', 'canteen_operator'],
    });

    expect(input).toEqual({
      firstName: 'Ayşe',
      lastName: 'Yılmaz',
      email: 'ayse.yilmaz@example.com',
      phoneE164: '+905551112233',
      studentCode: 26,
      entryYear: 2026,
      temporaryPassword: 'Gecici-Parola1!',
      roles: ['canteen_operator'],
    });
  });

  it('allows omitting email and supports international phone numbers', () => {
    const input = parseCreateUserInput({
      firstName: 'Ahmad',
      lastName: 'Al-Hassan',
      phoneE164: '+49 170 1234567',
      studentCode: '7',
      entryYear: '2026',
      temporaryPassword: 'Gecici-Parola1!',
      roles: [],
    });

    expect(input.email).toBeNull();
    expect(input.phoneE164).toBe('+491701234567');
    expect(input.studentCode).toBe(7);
    expect(input.entryYear).toBe(2026);
  });

  it('rejects out-of-range student codes, invalid email, weak passwords, and unknown roles', () => {
    expect(() =>
      parseCreateUserInput({
        firstName: 'Ayşe',
        lastName: 'Yılmaz',
        email: 'gecersiz-eposta',
        phoneE164: '+905551112233',
        studentCode: 171,
        temporaryPassword: 'kısa',
        roles: ['realm-admin'],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      parseCreateUserInput({
        firstName: 'Ayşe',
        lastName: 'Yılmaz',
        phoneE164: '+905551112233',
        studentCode: 0,
        temporaryPassword: 'ONLYUPPER123!',
        roles: [],
      }),
    ).toThrow(BadRequestException);
  });

  it('parses link legacy profile input with optional email and valid student code', () => {
    const input = parseLinkLegacyUserInput({
      studentCode: 26,
      entryYear: 2026,
      temporaryPassword: 'Gecici-Parola1!',
      roles: ['platform_admin'],
    });

    expect(input).toEqual({
      email: null,
      studentCode: 26,
      entryYear: 2026,
      temporaryPassword: 'Gecici-Parola1!',
      roles: ['platform_admin'],
    });
  });
});
