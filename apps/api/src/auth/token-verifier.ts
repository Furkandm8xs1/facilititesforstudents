import type { AuthUser } from './auth-user';

export abstract class TokenVerifier {
  abstract verify(accessToken: string): Promise<AuthUser>;
}
