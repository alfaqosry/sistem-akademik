import { Injectable } from '@nestjs/common';
import { Client } from 'minio';

@Injectable()
export class MinioStorageAdapter {
  private readonly client: Client | null;
  private readonly bucket: string;

  constructor() {
    this.bucket = process.env.MINIO_BUCKET ?? 'hris-documents';
    const endPoint = process.env.MINIO_ENDPOINT;
    if (!endPoint) {
      this.client = null;
      return;
    }

    this.client = new Client({
      endPoint,
      port: Number(process.env.MINIO_PORT ?? 9000),
      useSSL: process.env.MINIO_USE_SSL === 'true',
      accessKey: process.env.MINIO_ACCESS_KEY ?? 'minioadmin',
      secretKey: process.env.MINIO_SECRET_KEY ?? 'minioadmin123',
    });
  }

  isEnabled(): boolean {
    return this.client !== null;
  }

  async putObject(input: {
    objectKey: string;
    contentBase64?: string;
    contentType?: string;
    metadataNote?: string;
  }): Promise<{ storedInMinio: boolean; objectKey: string; size: number }> {
    const buffer = input.contentBase64
      ? Buffer.from(input.contentBase64, 'base64')
      : Buffer.from(
          JSON.stringify({
            objectKey: input.objectKey,
            uploadedAtIso: new Date().toISOString(),
            note: input.metadataNote ?? 'Arsip Kepegawaian SIMPEG',
          }),
          'utf8',
        );

    if (!this.client) {
      return { storedInMinio: false, objectKey: input.objectKey, size: buffer.length };
    }

    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(this.bucket, 'us-east-1');
      }

      await this.client.putObject(
        this.bucket,
        input.objectKey,
        buffer,
        buffer.length,
        { 'Content-Type': input.contentType ?? 'application/octet-stream' },
      );

      return { storedInMinio: true, objectKey: input.objectKey, size: buffer.length };
    } catch {
      return { storedInMinio: false, objectKey: input.objectKey, size: buffer.length };
    }
  }

  async getObjectBuffer(objectKey: string): Promise<Buffer | null> {
    if (!this.client) {
      return null;
    }
    try {
      const stream = await this.client.getObject(this.bucket, objectKey);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    } catch {
      return null;
    }
  }

  async deleteObject(objectKey: string): Promise<boolean> {
    if (!this.client) {
      return false;
    }
    try {
      await this.client.removeObject(this.bucket, objectKey);
      return true;
    } catch {
      return false;
    }
  }
}
