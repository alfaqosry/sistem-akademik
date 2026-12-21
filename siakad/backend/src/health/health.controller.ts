import { Controller, Get } from '@nestjs/common';
import { LmsAdapter } from '../adapters/lms.adapter';
import { SlimsAdapter } from '../adapters/slims.adapter';
import { KeycloakAuthService } from '../auth/keycloak-auth.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly lmsAdapter: LmsAdapter,
    private readonly slimsAdapter: SlimsAdapter,
    private readonly keycloakAuthService: KeycloakAuthService,
  ) {}

  @Get()
  getHealth() {
    return {
      service: 'siakad-backend',
      status: 'ok',
      databaseMode: process.env.SIAKAD_DATABASE_URL ? 'postgresql' : 'in-memory',
      integrations: {
        hrisRestApiUrl: process.env.HRIS_REST_API_URL ?? 'http://localhost:4002/api/v1',
        keuanganRestApiUrl:
          process.env.KEUANGAN_REST_API_URL ?? 'http://localhost:4003/api/v1',
      },
      modes: {
        lms: this.lmsAdapter.getMode(),
        slims: this.slimsAdapter.getMode(),
        keycloakRealm: this.keycloakAuthService.getRealm(),
        keycloakAuthRequired: this.keycloakAuthService.isAuthRequired(),
      },
    };
  }
}
