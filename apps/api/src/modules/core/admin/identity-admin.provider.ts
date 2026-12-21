import type { AppRole } from '../../../auth/app-role';
import type { AssignableUserRole, CreateUserInput } from './create-user.input';

export interface IdentityUserDetails {
  id: string;
  username: string;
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
    input: CreateUserInput,
    roles: AppRole[],
  ): Promise<string>;

  abstract deleteUser(userId: string): Promise<void>;

  abstract listUserAdministrationDetails(): Promise<IdentityUserDetails[]>;

  abstract replaceUserApplicationRoles(
    userId: string,
    roles: AssignableUserRole[],
  ): Promise<IdentityUserDetails>;
}
