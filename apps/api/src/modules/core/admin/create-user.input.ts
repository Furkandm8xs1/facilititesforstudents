import { BadRequestException } from '@nestjs/common';

export const ASSIGNABLE_USER_ROLES = [
  'platform_admin',
  'canteen_manager',
  'canteen_operator',
  'kitchen_manager',
  'kitchen_operator',
  'laundry_manager',
  'laundry_operator',
  'tea_cafe_attendant',
  'wallet_cashier',
] as const;

export type AssignableUserRole = (typeof ASSIGNABLE_USER_ROLES)[number];

export interface CreateUserInput {
  firstName: string;
  lastName: string;
  email: string | null;
  phoneE164: string;
  studentCode: number;
  entryYear: number;
  temporaryPassword: string;
  roles: AssignableUserRole[];
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^\+[1-9][0-9]{7,14}$/;

function isStrongPassword(password: string): boolean {
  return (
    password.length >= 10 &&
    password.length <= 128 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function parseInteger(raw: unknown): number {
  if (typeof raw === 'number') {
    return raw;
  }
  if (typeof raw === 'string' && /^[0-9]+$/.test(raw.trim())) {
    return Number.parseInt(raw.trim(), 10);
  }
  return Number.NaN;
}

export function parseCreateUserInput(value: unknown): CreateUserInput {
  if (!isRecord(value)) {
    throw new BadRequestException('Kullanıcı bilgileri gönderilmelidir.');
  }

  const firstName = text(value.firstName);
  const lastName = text(value.lastName);
  const rawEmail = text(value.email).toLowerCase();
  const phoneE164 = text(value.phoneE164).replaceAll(' ', '');
  const studentCode = parseInteger(value.studentCode);
  const rawEntryYear =
    typeof value.entryYear === 'string'
      ? value.entryYear.trim()
      : value.entryYear;
  const entryYear =
    rawEntryYear === undefined || rawEntryYear === null || rawEntryYear === ''
      ? new Date().getFullYear()
      : parseInteger(rawEntryYear);
  const temporaryPassword =
    typeof value.temporaryPassword === 'string' ? value.temporaryPassword : '';
  const requestedRoles = Array.isArray(value.roles) ? value.roles : [];
  const allowedRoles = new Set<string>(ASSIGNABLE_USER_ROLES);
  const roles = [...new Set(requestedRoles)].filter(
    (role): role is AssignableUserRole =>
      typeof role === 'string' && allowedRoles.has(role),
  );
  const errors: Record<string, string> = {};

  if (!firstName || firstName.length > 80) {
    errors.firstName = 'Ad 1-80 karakter arasında olmalıdır.';
  }

  if (!lastName || lastName.length > 80) {
    errors.lastName = 'Soyad 1-80 karakter arasında olmalıdır.';
  }

  if (rawEmail && (rawEmail.length > 254 || !emailPattern.test(rawEmail))) {
    errors.email = 'Geçerli bir e-posta adresi girin veya boş bırakın.';
  }

  if (!phonePattern.test(phoneE164)) {
    errors.phoneE164 =
      'Telefon +905551112233 biçiminde ülke koduyla olmalıdır.';
  }

  if (
    !Number.isSafeInteger(studentCode) ||
    studentCode < 1 ||
    studentCode > 170
  ) {
    errors.studentCode =
      'Talebe kodu 1 ile 170 arasında bir tam sayı olmalıdır.';
  }

  if (
    !Number.isSafeInteger(entryYear) ||
    entryYear < 2000 ||
    entryYear > 2100
  ) {
    errors.entryYear = 'Giriş yılı 2000 ile 2100 arasında 4 haneli olmalıdır.';
  }

  if (!isStrongPassword(temporaryPassword)) {
    errors.temporaryPassword =
      'Geçici parola 10-128 karakter olmalı; büyük harf, küçük harf, rakam ve sembol içermelidir.';
  }

  if (
    requestedRoles.some(
      (role) => typeof role !== 'string' || !allowedRoles.has(role),
    )
  ) {
    errors.roles = 'Bilinmeyen bir rol seçildi.';
  }

  if (Object.keys(errors).length > 0) {
    throw new BadRequestException({
      message: 'Kullanıcı bilgileri geçerli değil.',
      errors,
    });
  }

  return {
    firstName,
    lastName,
    email: rawEmail || null,
    phoneE164,
    studentCode,
    entryYear,
    temporaryPassword,
    roles,
  };
}
