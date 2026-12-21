import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { KeycloakAuthService } from './keycloak-auth.service';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { defaultRoleFamily } from './role-context';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly keycloakAuthService: KeycloakAuthService,
    private readonly hrisRestClient: HrisRestClient,
  ) {}

  @Get('config')
  getConfig() {
    return this.keycloakAuthService.getPublicConfig();
  }

  @Post('login')
  login(@Body() body: { username?: string; password?: string }) {
    if (!body.username?.trim() || !body.password) {
      throw new BadRequestException('Username dan password wajib diisi');
    }
    return this.keycloakAuthService.loginWithPassword(body.username.trim(), body.password);
  }

  @Get('me')
  me(@Headers('authorization') authorization?: string) {
    if (!authorization) {
      throw new UnauthorizedException('Header Authorization Bearer token wajib dikirim');
    }
    return this.keycloakAuthService.verifyBearerToken(authorization);
  }

  /**
   * Seluruh konteks peran yang dimiliki akun ini (SSO + jabatan
   * SIMPEG) untuk pemilih peran di layar. Guard melewatkan rute
   * /auth, jadi token diverifikasi sendiri di sini.
   */
  @Get('contexts')
  async contexts(@Headers('authorization') authorization?: string) {
    if (!authorization) {
      throw new UnauthorizedException('Header Authorization Bearer token wajib dikirim');
    }
    const user = await this.keycloakAuthService.verifyBearerToken(authorization);
    const grants = await this.hrisRestClient.getRoleGrants({
      employeeId: user.employeeId,
      roles: user.roles,
      nim: user.nim,
      email: user.email,
    });
    return {
      grants,
      defaultFamily: defaultRoleFamily(grants),
    };
  }

  @Post('logout')
  logout(@Body() body?: { refreshToken?: string }) {
    return this.keycloakAuthService.logout(body?.refreshToken);
  }
}
