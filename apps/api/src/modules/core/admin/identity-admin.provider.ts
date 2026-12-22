import type { AppRole } from '../../../auth/app-role';
import type { AssignableUserRole } from './create-user.input';

export interface CreateIdentityUserInput {
  firstName: string;
  lastName: string;
  email: string | null;
  phoneE164: string;
  studentId: string;
  temporaryPassword: string;
}

export interface IdentityUserDetails {
  id: string;
  username: string;
  email: string | null;
  phoneE164: string;
  firstName: string;
  lastName: string;
  enabled: boolean;
  roles: string[];
  initialPasswordChanged: boolean;
}

export class IdentityProviderError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'IdentityProviderError';
  }
}

export abstract class IdentityAdminProvider {
  abstract createUser(
    input: CreateIdentityUserInput,
    roles: AppRole[],
  ): Promise<string>;

  abstract deleteUser(userId: string): Promise<void>;

  abstract listUserAdministrationDetails(): Promise<IdentityUserDetails[]>;

  abstract replaceUserApplicationRoles(
    userId: string,
    roles: AssignableUserRole[],
  ): Promise<IdentityUserDetails>;
}
