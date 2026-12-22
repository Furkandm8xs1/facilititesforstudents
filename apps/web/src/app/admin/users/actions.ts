'use server';

import { revalidatePath } from 'next/cache';

import { auth } from '@/auth';
import { linkLegacyUser, updateAdminUserRoles } from '@/lib/api';

export interface UserRolesActionState {
  status: 'idle' | 'success' | 'error';
  message: string;
  errors?: Record<string, string>;
}

function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export async function updateUserRolesAction(
  _previousState: UserRolesActionState,
  formData: FormData,
): Promise<UserRolesActionState> {
  const session = await auth();

  if (
    !session?.apiAccessToken ||
    !session.user.roles.includes('platform_admin')
  ) {
    return {
      status: 'error',
      message: 'Bu işlem için platform yöneticisi yetkisi gerekli.',
    };
  }

  try {
    const result = await updateAdminUserRoles(
      session.apiAccessToken,
      formText(formData, 'userId'),
      formData
        .getAll('roles')
        .filter((role): role is string => typeof role === 'string'),
    );

    if (result.ok) {
      revalidatePath('/admin/users');
    }

    return {
      status: result.ok ? 'success' : 'error',
      message: result.message,
    };
  } catch {
    return {
      status: 'error',
      message: 'API hizmetine ulaşılamadı. Lütfen tekrar deneyin.',
    };
  }
}

export async function linkLegacyUserAction(
  _previousState: UserRolesActionState,
  formData: FormData,
): Promise<UserRolesActionState> {
  const session = await auth();

  if (
    !session?.apiAccessToken ||
    !session.user.roles.includes('platform_admin')
  ) {
    return {
      status: 'error',
      message: 'Bu işlem için platform yöneticisi yetkisi gerekli.',
    };
  }

  const profileId = formText(formData, 'profileId');
  const studentCode = Number.parseInt(formText(formData, 'studentCode'), 10);
  const entryYearText = formText(formData, 'entryYear');
  const entryYear = entryYearText
    ? Number.parseInt(entryYearText, 10)
    : undefined;
  const email = formText(formData, 'email');

  try {
    const result = await linkLegacyUser(session.apiAccessToken, profileId, {
      ...(email ? { email } : {}),
      studentCode,
      ...(entryYear !== undefined ? { entryYear } : {}),
      temporaryPassword: formText(formData, 'temporaryPassword'),
      roles: formData
        .getAll('roles')
        .filter((role): role is string => typeof role === 'string'),
    });

    if (result.ok) {
      revalidatePath('/admin/users');
    }

    return {
      status: result.ok ? 'success' : 'error',
      message: result.message,
      errors: result.errors,
    };
  } catch {
    return {
      status: 'error',
      message: 'API hizmetine ulaşılamadı. Lütfen tekrar deneyin.',
    };
  }
}
