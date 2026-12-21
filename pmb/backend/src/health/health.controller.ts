import { Controller, Get } from '@nestjs/common';
import { MinioStorageAdapter } from '../adapters/minio-storage.adapter';

@Controller('health')
export class HealthController {
  constructor(private readonly minioAdapter: MinioStorageAdapter) {}

  @Get()
  health() {
    return {
      service: 'pmb-backend',
      status: 'ok',
      databaseMode: process.env.PMB_DATABASE_URL ? 'postgresql' : 'in-memory',
      minioEnabled: this.minioAdapter.isEnabled(),
    };
  }
}
