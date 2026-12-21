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
    realmRoles: string[],
    clientRoles: AssignableUserRole[],
  ): Promise<string>;

  abstract deleteUser(userId: string): Promise<void>;

  abstract listUserAdministrationDetails(): Promise<IdentityUserDetails[]>;

  abstract replaceUserApplicationRoles(
    userId: string,
    roles: AssignableUserRole[],
  ): Promise<IdentityUserDetails>;
}
