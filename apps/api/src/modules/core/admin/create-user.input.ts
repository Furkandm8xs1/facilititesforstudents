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

export interface LinkLegacyUserInput {
  email: string | null;
  studentCode: number;
  entryYear: number;
  temporaryPassword: string;
  roles: AssignableUserRole[];
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^\+[1-9][0-9]{7,14}$/;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const legacyUuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isLegacyKeycloakSubject(subject: string): boolean {
  return legacyUuidPattern.test(subject.trim());
}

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

function parseOptionalEmail(
  raw: unknown,
  errors: Record<string, string>,
): string | null {
  const email = text(raw).toLowerCase();
  if (!email) {
    return null;
  }
  if (email.length > 254 || !emailPattern.test(email)) {
    errors.email = 'Geçerli bir e-posta adresi girin veya boş bırakın.';
    return null;
  }
  return email;
}

function parseStudentCode(
  raw: unknown,
  errors: Record<string, string>,
): number {
  const parsed =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && /^[0-9]+$/.test(raw.trim())
        ? Number.parseInt(raw.trim(), 10)
        : Number.NaN;

  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 170) {
    errors.studentCode =
      'Talebe kodu 1 ile 170 arasında bir tam sayı olmalıdır.';
    return 0;
  }

  return parsed;
}

function parseEntryYear(raw: unknown, errors: Record<string, string>): number {
  const rawText = typeof raw === 'string' ? raw.trim() : raw;
  if (rawText === undefined || rawText === null || rawText === '') {
    return new Date().getFullYear();
  }

  const parsed =
    typeof rawText === 'number'
      ? rawText
      : typeof rawText === 'string' && /^[0-9]{4}$/.test(rawText)
        ? Number.parseInt(rawText, 10)
        : Number.NaN;

  if (!Number.isSafeInteger(parsed) || parsed < 2000 || parsed > 2100) {
    errors.entryYear = 'Giriş yılı 2000 ile 2100 arasında 4 haneli olmalıdır.';
    return new Date().getFullYear();
  }

  return parsed;
}

function parseRoles(
  raw: unknown,
  errors: Record<string, string>,
): AssignableUserRole[] {
  const requestedRoles = Array.isArray(raw) ? raw : [];
  const allowedRoles = new Set<string>(ASSIGNABLE_USER_ROLES);

  if (
    requestedRoles.some(
      (role) => typeof role !== 'string' || !allowedRoles.has(role),
    )
  ) {
    errors.roles = 'Bilinmeyen bir rol seçildi.';
  }

  return [...new Set(requestedRoles)].filter(
    (role): role is AssignableUserRole =>
      typeof role === 'string' && allowedRoles.has(role),
  );
}

export function parseProfileId(value: unknown): string {
  const profileId = text(value);
  if (!uuidPattern.test(profileId)) {
    throw new BadRequestException('Kullanıcı profil kimliği geçerli değil.');
  }
  return profileId;
}

export function parseCreateUserInput(value: unknown): CreateUserInput {
  if (!isRecord(value)) {
    throw new BadRequestException('Kullanıcı bilgileri gönderilmelidir.');
  }

  const firstName = text(value.firstName);
  const lastName = text(value.lastName);
  const phoneE164 = text(value.phoneE164).replaceAll(' ', '');
  const temporaryPassword =
    typeof value.temporaryPassword === 'string' ? value.temporaryPassword : '';
  const errors: Record<string, string> = {};

  if (!firstName || firstName.length > 80) {
    errors.firstName = 'Ad 1-80 karakter arasında olmalıdır.';
  }

  if (!lastName || lastName.length > 80) {
    errors.lastName = 'Soyad 1-80 karakter arasında olmalıdır.';
  }

  const email = parseOptionalEmail(value.email, errors);
  const studentCode = parseStudentCode(value.studentCode, errors);
  const entryYear = parseEntryYear(value.entryYear, errors);

  if (!phonePattern.test(phoneE164)) {
    errors.phoneE164 =
      'Telefon +905551112233 biçiminde ülke koduyla olmalıdır.';
  }

  if (!isStrongPassword(temporaryPassword)) {
    errors.temporaryPassword =
      'Geçici parola 10-128 karakter olmalı; büyük harf, küçük harf, rakam ve sembol içermelidir.';
  }

  const roles = parseRoles(value.roles, errors);

  if (Object.keys(errors).length > 0) {
    throw new BadRequestException({
      message: 'Kullanıcı bilgileri geçerli değil.',
      errors,
    });
  }

  return {
    firstName,
    lastName,
    email,
    phoneE164,
    studentCode,
    entryYear,
    temporaryPassword,
    roles,
  };
}

export function parseLinkLegacyUserInput(value: unknown): LinkLegacyUserInput {
  if (!isRecord(value)) {
    throw new BadRequestException('Hesap bağlama bilgileri gönderilmelidir.');
  }

  const temporaryPassword =
    typeof value.temporaryPassword === 'string' ? value.temporaryPassword : '';
  const errors: Record<string, string> = {};

  const email = parseOptionalEmail(value.email, errors);
  const studentCode = parseStudentCode(value.studentCode, errors);
  const entryYear = parseEntryYear(value.entryYear, errors);

  if (!isStrongPassword(temporaryPassword)) {
    errors.temporaryPassword =
      'Geçici parola 10-128 karakter olmalı; büyük harf, küçük harf, rakam ve sembol içermelidir.';
  }

  const roles = parseRoles(value.roles, errors);

  if (Object.keys(errors).length > 0) {
    throw new BadRequestException({
      message: 'Hesap bağlama bilgileri geçerli değil.',
      errors,
    });
  }

  return {
    email,
    studentCode,
    entryYear,
    temporaryPassword,
    roles,
  };
}
