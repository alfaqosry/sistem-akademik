import { BadRequestException, Injectable } from '@nestjs/common';
import { SalaryTransferRequest, SalaryTransferResult } from './payroll.types';

export type SalaryPaymentMode = 'MOCK' | 'BRI_SANDBOX' | 'BRI_PRODUCTION';

/**
 * Simulasi transfer gaji ke BRI.
 * Mode MOCK membuat nomor referensi BRI palsu yang deterministik untuk demo kampus.
 * Mode sandbox/production menolak dengan pesan jelas selama kredensial transfer belum diisi.
 */
@Injectable()
export class BriPayrollAdapter {
  getMode(): SalaryPaymentMode {
    return (process.env.PAYMENT_MODE as SalaryPaymentMode) ?? 'MOCK';
  }

  async transferSalary(req: SalaryTransferRequest): Promise<SalaryTransferResult> {
    const mode = this.getMode();

    if (mode === 'MOCK') {
      const seq = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
      return {
        referenceNo: `BRI-SAL/${req.periodMonth.replace('-', '')}/${seq}`,
        status: 'SUCCESS',
        paymentMode: 'MOCK',
        simulated: true,
        message: 'Transfer gaji disimulasikan ke BRI (mode MOCK).',
      };
    }

    const clientId = process.env.BRI_CLIENT_ID;
    const clientSecret = process.env.BRI_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new BadRequestException(
        `Mode ${mode} membutuhkan BRI_CLIENT_ID dan BRI_CLIENT_SECRET di .env. Gunakan PAYMENT_MODE=MOCK untuk simulasi.`,
      );
    }

    throw new BadRequestException(
      `Transfer gaji otomatis mode ${mode} belum diaktifkan. Lengkapi integrasi BRI Payroll/Disbursement terlebih dahulu atau gunakan mode MOCK untuk simulasi.`,
    );
  }
}
