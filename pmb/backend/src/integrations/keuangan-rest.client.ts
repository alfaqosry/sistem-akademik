import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';

export interface CreateFinanceInvoiceResponse {
  synced: boolean;
  invoiceNumber: string;
  virtualAccountNo: string | null;
  error?: string;
}

export interface FinanceClearanceResponse {
  nim: string;
  semesterCode: string;
  isCleared: boolean;
  reason: string;
}

@Injectable()
export class KeuanganRestClient {
  constructor(
    @Optional() private readonly baseUrlOverride?: string,
    @Optional() private readonly apiKeyOverride?: string,
  ) {}

  private getBaseUrl(): string {
    return (
      this.baseUrlOverride ??
      process.env.KEUANGAN_REST_API_URL ??
      'http://localhost:4003/api/v1'
    );
  }

  private getApiKey(): string {
    return (
      this.apiKeyOverride ??
      process.env.SERVICE_API_KEY ??
      'kampus-internal-rest-key'
    );
  }

  async createInvoiceAndBriva(payload: {
    invoiceNumber: string;
    nim: string;
    customerName: string;
    semesterCode: string;
    invoiceKind: 'PMB_FORM' | 'DAFTAR_ULANG';
    amount: number;
  }): Promise<CreateFinanceInvoiceResponse> {
    const baseUrl = this.getBaseUrl();
    const headers = {
      'Content-Type': 'application/json',
      'x-service-api-key': this.getApiKey(),
    };

    try {
      const createRes = await fetch(`${baseUrl}/invoices`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });
      if (!createRes.ok) {
        throw new Error(`HTTP ${createRes.status} saat membuat tagihan`);
      }

      const brivaRes = await fetch(
        `${baseUrl}/invoices/${encodeURIComponent(payload.invoiceNumber)}/briva`,
        {
          method: 'POST',
          headers: { 'x-service-api-key': this.getApiKey() },
        },
      );

      let virtualAccountNo: string | null = null;
      if (brivaRes.ok) {
        const brivaData = (await brivaRes.json()) as {
          gatewayResponse?: { virtualAccountNo?: string };
          invoice?: { virtualAccountNo?: string | null };
        };
        virtualAccountNo =
          brivaData.gatewayResponse?.virtualAccountNo ??
          brivaData.invoice?.virtualAccountNo ??
          null;
      }

      return {
        synced: true,
        invoiceNumber: payload.invoiceNumber,
        virtualAccountNo,
      };
    } catch (error) {
      return {
        synced: false,
        invoiceNumber: payload.invoiceNumber,
        virtualAccountNo: null,
        error: error instanceof Error ? error.message : 'Keuangan tidak terjangkau',
      };
    }
  }

  async checkClearance(
    registrationNo: string,
    semesterCode: string,
  ): Promise<FinanceClearanceResponse> {
    const url = `${this.getBaseUrl()}/invoices/check-clearance?nim=${encodeURIComponent(registrationNo)}&semesterCode=${encodeURIComponent(semesterCode)}`;
    try {
      const res = await fetch(url, {
        headers: {
          'x-service-api-key': this.getApiKey(),
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return (await res.json()) as FinanceClearanceResponse;
    } catch (error) {
      throw new ServiceUnavailableException(
        `Gagal menghubungi REST API keuangan (${url}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}
