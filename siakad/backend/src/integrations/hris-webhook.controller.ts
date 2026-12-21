import { Body, Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { HrisEmployeeProfile } from '../siakad.types';
import { HrisRestClient } from './hris-rest.client';

@Controller('integrations/hris')
export class HrisWebhookController {
  constructor(private readonly hrisRestClient: HrisRestClient) {}

  @Post('webhook')
  receiveWebhook(
    @Body() body: { event: string; data: HrisEmployeeProfile },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    const expected = process.env.HRIS_SERVICE_API_KEY;
    if (expected && apiKey !== expected) {
      throw new UnauthorizedException('API key webhook HRIS tidak valid');
    }

    if (body.data?.employeeId) {
      this.hrisRestClient.upsertCacheFromWebhook(body.data);
    }

    return {
      received: true,
      event: body.event,
      employeeId: body.data?.employeeId ?? null,
    };
  }
}
