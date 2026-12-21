import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { KeycloakAuthService, SsoUserProfile } from './keycloak-auth.service';

export const REQUIRED_ROLES_KEY = 'required_sso_roles';
export const PUBLIC_SSO_KEY = 'public_sso_route';
export const RequireSsoRoles = (...roles: string[]) => SetMetadata(REQUIRED_ROLES_KEY, roles);
export const PublicSso = () => SetMetadata(PUBLIC_SSO_KEY, true);

@Injectable()
export class KeycloakAuthGuard implements CanActivate {
  constructor(
    private readonly authService: KeycloakAuthService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_SSO_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest<{
      path?: string;
      url?: string;
      headers: Record<string, string | undefined>;
      ssoUser?: SsoUserProfile;
    }>();

    const url = req.path ?? req.url ?? '';
    if (
      url.startsWith('/api/v1/health') ||
      url.startsWith('/api/v1/auth') ||
      url.includes('/webhook')
    ) {
      return true;
    }

    const expectedServiceKey = process.env.SERVICE_API_KEY;
    const providedServiceKey = req.headers['x-service-api-key'];
    if (expectedServiceKey && providedServiceKey && providedServiceKey === expectedServiceKey) {
      return true;
    }

    const authHeader = req.headers.authorization;
    if (!authHeader) {
      if (this.authService.isAuthRequired()) {
        throw new UnauthorizedException('Autentikasi SSO Keycloak diperlukan');
      }
      return true;
    }

    const user = await this.authService.verifyBearerToken(authHeader);
    req.ssoUser = user;

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(REQUIRED_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredRoles && requiredRoles.length > 0) {
      const hasRole = requiredRoles.some((r) => user.roles.includes(r));
      if (!hasRole) {
        throw new ForbiddenException(
          `Peran SSO tidak mencukupi (dibutuhkan salah satu: ${requiredRoles.join(', ')})`,
        );
      }
    }
    return true;
  }
}
