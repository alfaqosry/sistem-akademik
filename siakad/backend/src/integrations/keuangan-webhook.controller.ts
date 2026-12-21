import { Body, Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { KeuanganRestClient } from './keuangan-rest.client';

@Controller('integrations/keuangan')
export class KeuanganWebhookController {
  constructor(private readonly keuanganRestClient: KeuanganRestClient) {}

  @Post('webhook')
  receiveWebhook(
    @Body()
    body: {
      event: string;
      data: { nim: string; semesterCode: string; status: string };
    },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    const expected = process.env.SERVICE_API_KEY;
    if (expected && apiKey !== expected) {
      throw new UnauthorizedException('API key webhook keuangan tidak valid');
    }

    if (body.data?.nim && body.data?.semesterCode && body.data.status === 'PAID') {
      this.keuanganRestClient.upsertClearanceFromWebhook(
        body.data.nim,
        body.data.semesterCode,
        'LUNAS_WEBHOOK',
      );
    }

    return {
      received: true,
      event: body.event,
    };
  }
}
