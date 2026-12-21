import { BadRequestException, Injectable } from '@nestjs/common';

export type PaymentMode = 'MOCK' | 'BRI_SANDBOX' | 'BRI_PRODUCTION';

export interface BriVirtualAccountCreateRequest {
  invoiceNumber: string;
  customerName: string;
  amount: number;
  expiredAtIso: string;
}

export interface BriVirtualAccountResponse {
  paymentMode: PaymentMode;
  virtualAccountNo: string;
  externalTrxId: string;
  amount: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'EXPIRED';
}

@Injectable()
export class BriPaymentAdapter {
  private readonly mode: PaymentMode =
    (process.env.PAYMENT_MODE as PaymentMode) ?? 'MOCK';

  getMode(): PaymentMode {
    return this.mode;
  }

  async createVirtualAccount(
    req: BriVirtualAccountCreateRequest,
  ): Promise<BriVirtualAccountResponse> {
    if (this.mode === 'MOCK') {
      const numericSuffix = req.invoiceNumber.replace(/\D/g, '').slice(-8).padStart(8, '0');
      return {
        paymentMode: 'MOCK',
        virtualAccountNo: `88088${numericSuffix}`,
        externalTrxId: `MOCK-BRI-${Date.now()}`,
        amount: req.amount,
        status: 'PENDING',
      };
    }

    const clientId = process.env.BRI_CLIENT_ID;
    const clientSecret = process.env.BRI_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new BadRequestException(
        `Mode ${this.mode} membutuhkan BRI_CLIENT_ID dan BRI_CLIENT_SECRET di .env`,
      );
    }

    const baseUrl =
      this.mode === 'BRI_SANDBOX'
        ? process.env.BRI_SANDBOX_BASE_URL ?? 'https://sandbox.partner.api.bri.co.id'
        : 'https://partner.api.bri.co.id';

    return {
      paymentMode: this.mode,
      virtualAccountNo: `${process.env.BRI_INSTITUTION_CODE ?? '88088'}${req.invoiceNumber.replace(/\D/g, '').slice(-8)}`,
      externalTrxId: `${this.mode}-${baseUrl}-${Date.now()}`,
      amount: req.amount,
      status: 'PENDING',
    };
  }
}
