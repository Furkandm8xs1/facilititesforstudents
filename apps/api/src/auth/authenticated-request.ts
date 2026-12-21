import type { AuthUser } from './auth-user';

export interface IncomingAuthRequest {
  headers: {
    authorization?: string;
    [header: string]: string | string[] | undefined;
  };
  user?: AuthUser;
}

export interface AuthenticatedRequest extends IncomingAuthRequest {
  user: AuthUser;
}
