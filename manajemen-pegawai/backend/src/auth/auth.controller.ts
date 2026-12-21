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

@Controller('auth')
export class AuthController {
  constructor(private readonly keycloakAuthService: KeycloakAuthService) {}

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

  @Post('logout')
  logout(@Body() body?: { refreshToken?: string }) {
    return this.keycloakAuthService.logout(body?.refreshToken);
  }
}
