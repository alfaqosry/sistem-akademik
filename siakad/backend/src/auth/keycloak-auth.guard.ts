import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { KeycloakAuthService, SsoUserProfile } from './keycloak-auth.service';
import { HrisRestClient } from '../integrations/hris-rest.client';
import {
  buildRoleGrants,
  defaultRoleFamily,
  getRoleGrant,
  ROLE_FAMILIES,
  RoleFamily,
} from './role-context';

export const REQUIRED_ROLES_KEY = 'required_sso_roles';
export const PUBLIC_SSO_KEY = 'public_sso_route';
export const RequireSsoRoles = (...roles: string[]) => SetMetadata(REQUIRED_ROLES_KEY, roles);
export const PublicSso = () => SetMetadata(PUBLIC_SSO_KEY, true);

@Injectable()
export class KeycloakAuthGuard implements CanActivate {
  constructor(
    private readonly authService: KeycloakAuthService,
    private readonly reflector: Reflector,
    @Optional() private readonly hrisRestClient?: HrisRestClient,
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

    // Bila token tidak membawa employeeId, cari pegawai SIMPEG dari
    // email akun SSO agar jabatan dan cakupannya tetap terbaca.
    if (!user.employeeId && user.email && this.hrisRestClient) {
      try {
        const resolved = await this.hrisRestClient.findEmployeeIdByEmail(user.email);
        if (resolved) user.employeeId = resolved;
      } catch {
        // abaikan, pemeriksaan peran SSO tetap berlaku
      }
    }

    // Konteks peran aktif: dari header x-active-role-family. Hanya boleh
    // memilih peran yang memang dimiliki akun ini menurut SSO atau
    // jabatan aktifnya di SIMPEG.
    const requestedRaw = req.headers['x-active-role-family'];
    const requested = requestedRaw?.trim().toUpperCase() as RoleFamily | undefined;
    let grants = buildRoleGrants({ ssoRoles: user.roles, nim: user.nim });
    if (requested) {
      if (!ROLE_FAMILIES.includes(requested)) {
        throw new ForbiddenException(`Konteks peran aktif tidak dikenal: ${requestedRaw}`);
      }
      if (!getRoleGrant(grants, requested) && user.employeeId && this.hrisRestClient) {
        try {
          grants = await this.hrisRestClient.getRoleGrants({
            employeeId: user.employeeId,
            roles: user.roles,
            nim: user.nim,
          });
        } catch {
          throw new ForbiddenException(
            'Konteks peran aktif tidak dapat diperiksa karena SIMPEG tidak terjangkau',
          );
        }
      }
      if (!getRoleGrant(grants, requested)) {
        throw new ForbiddenException(
          `Akun ini tidak memiliki peran ${requested} sehingga tidak dapat masuk sebagai peran itu`,
        );
      }
      user.activeRoleFamily = requested;
    } else {
      user.activeRoleFamily = defaultRoleFamily(grants) ?? undefined;
    }
    user.roleGrants = grants;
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
