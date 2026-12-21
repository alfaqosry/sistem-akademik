import { Injectable } from '@nestjs/common';
import { Client } from 'minio';

@Injectable()
export class MinioStorageAdapter {
  private readonly client: Client | null;
  private readonly bucket: string;

  constructor() {
    this.bucket = process.env.MINIO_BUCKET ?? 'pmb-documents';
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

  async putDocumentObject(input: {
    objectKey: string;
    contentBase64?: string;
    contentType?: string;
    metadataNote?: string;
  }): Promise<{ storedInMinio: boolean; objectKey: string }> {
    if (!this.client) {
      return { storedInMinio: false, objectKey: input.objectKey };
    }

    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(this.bucket, 'us-east-1');
      }

      const buffer = input.contentBase64
        ? Buffer.from(input.contentBase64, 'base64')
        : Buffer.from(
            JSON.stringify({
              objectKey: input.objectKey,
              uploadedAtIso: new Date().toISOString(),
              note: input.metadataNote ?? 'Dokumen PMB terverifikasi',
            }),
            'utf8',
          );

      await this.client.putObject(
        this.bucket,
        input.objectKey,
        buffer,
        buffer.length,
        { 'Content-Type': input.contentType ?? 'application/pdf' },
      );

      return { storedInMinio: true, objectKey: input.objectKey };
    } catch {
      return { storedInMinio: false, objectKey: input.objectKey };
    }
  }
}
