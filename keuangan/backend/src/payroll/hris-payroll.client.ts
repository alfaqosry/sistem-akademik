import { BadGatewayException, Injectable } from '@nestjs/common';
import { PayrollSource } from './payroll.types';

/**
 * Klien antar-layanan ke SIMPEG (HRIS).
 * BAUK tidak menyimpan master gaji; data komponen gaji selalu diambil dari SIMPEG.
 */
@Injectable()
export class HrisPayrollClient {
  private get baseUrl(): string {
    return (process.env.HRIS_API_URL ?? 'http://localhost:4002').replace(/\/$/, '');
  }

  async fetchPayrollSources(): Promise<PayrollSource[]> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (process.env.SERVICE_API_KEY) {
      headers['x-service-api-key'] = process.env.SERVICE_API_KEY;
    }

    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/api/v1/payroll/payroll-source`, {
        headers,
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new BadGatewayException(
        'Tidak dapat menghubungi SIMPEG (HRIS) untuk mengambil data gaji pegawai. Pastikan layanan SIMPEG aktif.',
      );
    }

    if (!res.ok) {
      throw new BadGatewayException(
        `SIMPEG menolak permintaan data gaji (HTTP ${res.status}). Periksa kunci layanan SERVICE_API_KEY.`,
      );
    }

    const data = (await res.json()) as PayrollSource[];
    return Array.isArray(data) ? data : [];
  }
}
