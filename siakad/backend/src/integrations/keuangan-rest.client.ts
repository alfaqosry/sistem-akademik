import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';

export interface FinanceClearanceResponse {
  nim: string;
  semesterCode: string;
  isCleared: boolean;
  reason: string;
}

@Injectable()
export class KeuanganRestClient {
  private readonly clearanceCache = new Map<string, FinanceClearanceResponse>();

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

  upsertClearanceFromWebhook(nim: string, semesterCode: string, reason = 'LUNAS'): void {
    const key = `${nim}:${semesterCode}`;
    this.clearanceCache.set(key, {
      nim,
      semesterCode,
      isCleared: true,
      reason,
    });
  }

  private async getJson(path: string): Promise<unknown> {
    const res = await fetch(`${this.getBaseUrl()}${path}`, {
      headers: { 'x-service-api-key': this.getApiKey() },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return res.json();
  }

  async checkSemesterClearanceSafe(
    nim: string,
    semesterCode: string,
  ): Promise<FinanceClearanceResponse & { keuanganAvailable: boolean }> {
    try {
      const data = await this.checkSemesterClearance(nim, semesterCode);
      return { ...data, keuanganAvailable: true };
    } catch {
      return {
        nim,
        semesterCode,
        isCleared: false,
        reason: 'KEUANGAN_TIDAK_TERHUBUNG',
        keuanganAvailable: false,
      };
    }
  }

  async listStudentBilling(nim: string): Promise<{
    tuitionBills: unknown[];
    invoices: unknown[];
    payments: unknown[];
    keuanganAvailable: boolean;
  }> {
    try {
      const [tuitionBills, invoices, payments] = await Promise.all([
        this.getJson(`/tuition/bills?nim=${encodeURIComponent(nim)}`).catch(() => []),
        this.getJson('/invoices').catch(() => []),
        this.getJson(`/payments?nim=${encodeURIComponent(nim)}`).catch(() => []),
      ]);
      const invoiceList = Array.isArray(invoices) ? invoices : [];
      const ownInvoices = invoiceList.filter(
        (inv) =>
          inv &&
          typeof inv === 'object' &&
          (inv as { nim?: string }).nim === nim,
      );
      return {
        tuitionBills: Array.isArray(tuitionBills) ? tuitionBills : [],
        invoices: ownInvoices,
        payments: Array.isArray(payments) ? payments : [],
        keuanganAvailable: true,
      };
    } catch {
      return { tuitionBills: [], invoices: [], payments: [], keuanganAvailable: false };
    }
  }

  async checkSemesterClearance(
    nim: string,
    semesterCode: string,
  ): Promise<FinanceClearanceResponse> {
    const url = `${this.getBaseUrl()}/invoices/check-clearance?nim=${encodeURIComponent(nim)}&semesterCode=${encodeURIComponent(semesterCode)}`;
    try {
      const res = await fetch(url, {
        headers: {
          'x-service-api-key': this.getApiKey(),
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as FinanceClearanceResponse;
      this.clearanceCache.set(`${nim}:${semesterCode}`, data);
      return data;
    } catch (error) {
      const cached = this.clearanceCache.get(`${nim}:${semesterCode}`);
      if (cached) {
        return cached;
      }
      throw new ServiceUnavailableException(
        `Gagal menghubungi REST API keuangan (${url}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}
