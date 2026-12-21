import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MinioStorageAdapter } from './adapters/minio-storage.adapter';
import { AuthController } from './auth/auth.controller';
import { KeycloakAuthGuard } from './auth/keycloak-auth.guard';
import { KeycloakAuthService } from './auth/keycloak-auth.service';
import { HrisController } from './hris/hris.controller';
import { HrisPgRepository } from './hris/hris.pg.repository';
import { HrisService } from './hris/hris.service';
import { KeuanganRestClient } from './integrations/keuangan-rest.client';

@Module({
  controllers: [HrisController, AuthController],
  providers: [
    KeycloakAuthService,
    KeycloakAuthGuard,
    {
      provide: APP_GUARD,
      useClass: KeycloakAuthGuard,
    },
    MinioStorageAdapter,
    HrisPgRepository,
    HrisService,
    KeuanganRestClient,
  ],
})
export class AppModule {}
