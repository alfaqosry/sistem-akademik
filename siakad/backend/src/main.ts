import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

function loadEnvIfPresent() {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')]) {
    if (existsSync(candidate) && typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(candidate);
      break;
    }
  }
}

async function bootstrap() {
  loadEnvIfPresent();
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  app.enableCors();
  const port = Number(process.env.SIAKAD_API_PORT ?? 4001);
  await app.listen(port);
  console.log(`REST API SIAKAD berjalan di http://localhost:${port}/api/v1`);
}

bootstrap();
