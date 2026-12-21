import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MinioStorageAdapter } from './adapters/minio-storage.adapter';
import { AuthController } from './auth/auth.controller';
import { KeycloakAuthGuard } from './auth/keycloak-auth.guard';
import { KeycloakAuthService } from './auth/keycloak-auth.service';
import { HealthController } from './health/health.controller';
import { KeuanganRestClient } from './integrations/keuangan-rest.client';
import { KeuanganWebhookController } from './integrations/keuangan-webhook.controller';
import { SiakadRestClient } from './integrations/siakad-rest.client';
import { PmbController } from './pmb/pmb.controller';
import { PmbPgRepository } from './pmb/pmb.pg.repository';
import { PmbService } from './pmb/pmb.service';

@Module({
  controllers: [HealthController, AuthController, PmbController, KeuanganWebhookController],
  providers: [
    KeycloakAuthService,
    KeycloakAuthGuard,
    {
      provide: APP_GUARD,
      useClass: KeycloakAuthGuard,
    },
    MinioStorageAdapter,
    KeuanganRestClient,
    SiakadRestClient,
    PmbPgRepository,
    PmbService,
  ],
})
export class AppModule {}
