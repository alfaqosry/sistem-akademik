import { Injectable, Optional } from '@nestjs/common';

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

  async submitHonorRequest(payload: {
    employeeId: string;
    employeeName: string;
    semesterCode: string;
    totalAmount: number;
  }): Promise<boolean> {
    const url = `${this.getBaseUrl()}/payrolls/honor-request`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-api-key': this.getApiKey(),
        },
        body: JSON.stringify(payload),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
