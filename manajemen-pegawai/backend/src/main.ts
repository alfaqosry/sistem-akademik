import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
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
  app.use(json({ limit: '15mb' }));
  app.use(urlencoded({ extended: true, limit: '15mb' }));
  app.setGlobalPrefix('api/v1');
  app.enableCors();
  const port = Number(process.env.HRIS_API_PORT ?? 4002);
  await app.listen(port);
  console.log(`REST API Manajemen Pegawai berjalan di http://localhost:${port}/api/v1`);
}

bootstrap();
