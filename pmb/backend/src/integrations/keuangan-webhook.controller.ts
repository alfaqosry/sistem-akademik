import {
  Body,
  Controller,
  Headers,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { PmbService } from '../pmb/pmb.service';

@Controller('integrations/keuangan')
export class KeuanganWebhookController {
  constructor(private readonly pmbService: PmbService) {}

  @Post('webhook')
  async receiveWebhook(
    @Body()
    body: {
      event: string;
      data: {
        invoiceNumber: string;
        nim: string;
        semesterCode: string;
        status: string;
      };
    },
    @Headers('x-service-api-key') apiKey?: string,
  ) {
    const expected = process.env.SERVICE_API_KEY;
    if (expected && apiKey !== expected) {
      throw new UnauthorizedException('API key webhook keuangan tidak valid');
    }

    let updatedApplicant = null;
    if (
      body.data?.invoiceNumber &&
      body.data?.nim &&
      body.data.status === 'PAID'
    ) {
      updatedApplicant = await this.pmbService.markInvoicePaidFromWebhook(
        body.data.invoiceNumber,
        body.data.nim,
      );
    }

    return {
      received: true,
      event: body.event,
      registrationNo: updatedApplicant?.registrationNo ?? null,
    };
  }
}
