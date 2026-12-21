import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { BriPayrollAdapter } from './bri-payroll.adapter';
import { HrisPayrollClient } from './hris-payroll.client';
import { PayrollPgRepository } from './payroll.pg.repository';
import {
  GeneratePayrollDto,
  PayrollDisbursementBatch,
  PayrollRunResult,
  PayrollSettings,
  PayrollSlip,
  PayrollSlipStatus,
} from './payroll.types';

@Injectable()
export class PayrollService {
  constructor(
    private readonly hrisClient: HrisPayrollClient,
    private readonly briPayroll: BriPayrollAdapter,
    @Optional() private readonly pgRepo?: PayrollPgRepository,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  async listSlips(periodMonth?: string): Promise<PayrollSlip[]> {
    if (!this.usePg()) return [];
    return this.pgRepo!.listSlips(periodMonth);
  }

  async generateSlips(input: GeneratePayrollDto): Promise<PayrollSlip[]> {
    const periodMonth = (input.periodMonth ?? '').trim();
    if (!/^\d{4}-\d{2}$/.test(periodMonth)) {
      throw new BadRequestException('Format periode harus YYYY-MM, misalnya 2026-12.');
    }
    if (!this.usePg()) {
      throw new BadRequestException('Database keuangan belum dikonfigurasi.');
    }

    const sources = await this.hrisClient.fetchPayrollSources();
    const targets = input.employeeId
      ? sources.filter((s) => s.employeeId === input.employeeId)
      : sources;

    if (targets.length === 0) {
      throw new NotFoundException(
        'Tidak ada pegawai aktif dengan data gaji di SIMPEG. Lengkapi komponen gaji pegawai terlebih dahulu di SIMPEG.',
      );
    }

    return this.pgRepo!.generateSlips(targets, { ...input, periodMonth });
  }

  async updateStatus(id: string, status: PayrollSlipStatus): Promise<PayrollSlip> {
    const allowed: PayrollSlipStatus[] = ['DRAFT', 'DISETUJUI', 'DIBAYAR'];
    if (!allowed.includes(status)) {
      throw new BadRequestException('Status slip tidak dikenal.');
    }
    if (!this.usePg()) {
      throw new BadRequestException('Database keuangan belum dikonfigurasi.');
    }
    return this.pgRepo!.updateStatus(id, status);
  }

  async deleteSlip(id: string): Promise<{ deleted: boolean; id: string }> {
    if (!this.usePg()) {
      throw new BadRequestException('Database keuangan belum dikonfigurasi.');
    }
    return this.pgRepo!.deleteSlip(id);
  }

  async getSettings(): Promise<PayrollSettings> {
    if (!this.usePg()) {
      return {
        autoEnabled: false,
        payDay: 25,
        payHour: 8,
        paymentMode: this.briPayroll.getMode(),
        lastRunPeriod: null,
        updatedAtIso: new Date().toISOString(),
      };
    }
    const settings = await this.pgRepo!.getSettings();
    return { ...settings, paymentMode: this.briPayroll.getMode() };
  }

  async updateSettings(input: {
    autoEnabled?: boolean;
    payDay?: number;
    payHour?: number;
  }): Promise<PayrollSettings> {
    if (input.payDay !== undefined && (input.payDay < 1 || input.payDay > 28)) {
      throw new BadRequestException('Tanggal pembayaran gaji harus antara 1 dan 28.');
    }
    if (input.payHour !== undefined && (input.payHour < 0 || input.payHour > 23)) {
      throw new BadRequestException('Jam pembayaran gaji harus antara 0 dan 23.');
    }
    if (!this.usePg()) {
      throw new BadRequestException('Database keuangan belum dikonfigurasi.');
    }
    await this.pgRepo!.updateSettings(input);
    return this.getSettings();
  }

  async listBatches(): Promise<PayrollDisbursementBatch[]> {
    if (!this.usePg()) return [];
    return this.pgRepo!.listBatches();
  }

  /**
   * Terbitkan slip periode (jika belum ada) lalu transfer semua gaji ke BRI.
   * Dipakai tombol "Jalankan Sekarang" maupun penjadwal bulanan.
   */
  async runAutomaticPayroll(input: {
    periodMonth?: string;
    triggerSource?: 'MANUAL' | 'JADWAL';
    force?: boolean;
    notes?: string;
  }): Promise<PayrollRunResult> {
    if (!this.usePg()) {
      throw new BadRequestException('Database keuangan belum dikonfigurasi.');
    }

    const periodMonth = (input.periodMonth ?? new Date().toISOString().slice(0, 7)).trim();
    if (!/^\d{4}-\d{2}$/.test(periodMonth)) {
      throw new BadRequestException('Format periode harus YYYY-MM, misalnya 2026-12.');
    }

    const existingBatch = await this.pgRepo!.findSuccessfulBatch(periodMonth);
    if (existingBatch && !input.force) {
      return {
        periodMonth,
        batch: existingBatch,
        paidCount: 0,
        failedCount: 0,
        totalAmount: 0,
        message: `Gaji periode ${periodMonth} sudah dibayarkan otomatis ke BRI pada ${new Date(existingBatch.executedAtIso).toLocaleString('id-ID')}.`,
      };
    }

    let slips = await this.pgRepo!.listSlips(periodMonth);
    if (slips.length === 0) {
      slips = await this.generateSlips({ periodMonth });
    }

    const payable = slips.filter((s) => s.status !== 'DIBAYAR');
    if (payable.length === 0) {
      await this.pgRepo!.updateSettings({ lastRunPeriod: periodMonth });
      return {
        periodMonth,
        batch: null,
        paidCount: 0,
        failedCount: 0,
        totalAmount: 0,
        message: `Semua slip gaji periode ${periodMonth} sudah berstatus DIBAYAR. Tidak ada transfer baru.`,
      };
    }

    const paymentMode = this.briPayroll.getMode();
    const batchReference = `GAJI-${periodMonth.replace('-', '')}-${Date.now().toString().slice(-6)}`;
    const batch = await this.pgRepo!.createBatch({
      batchReference,
      periodMonth,
      paymentMode,
      triggerSource: input.triggerSource ?? 'MANUAL',
      notes: input.notes ?? null,
    });

    let paidCount = 0;
    let failedCount = 0;
    let totalAmount = 0;
    const failures: string[] = [];

    for (const slip of payable) {
      try {
        const transfer = await this.briPayroll.transferSalary({
          batchReference,
          periodMonth,
          employeeId: slip.employeeId,
          employeeName: slip.employeeNameSnapshot,
          bankName: slip.bankNameSnapshot,
          bankAccountNumber: slip.bankAccountSnapshot,
          amount: slip.netAmount,
        });

        if (transfer.status !== 'SUCCESS') {
          failedCount += 1;
          failures.push(`${slip.employeeNameSnapshot}: ${transfer.message ?? 'transfer gagal'}`);
          continue;
        }

        await this.pgRepo!.markSlipDisbursed(slip.id, batch.id, transfer.referenceNo);
        paidCount += 1;
        totalAmount += slip.netAmount;
      } catch (error) {
        failedCount += 1;
        failures.push(
          `${slip.employeeNameSnapshot}: ${error instanceof Error ? error.message : 'transfer gagal'}`,
        );
      }
    }

    const status = paidCount === 0 ? 'GAGAL' : failedCount > 0 ? 'SEBAGIAN' : 'BERHASIL';
    const finished = await this.pgRepo!.finishBatch(batch.id, {
      status,
      totalEmployees: paidCount,
      totalAmount,
      notes: failures.length > 0 ? failures.join('; ') : input.notes ?? null,
    });
    await this.pgRepo!.updateSettings({ lastRunPeriod: periodMonth });

    return {
      periodMonth,
      batch: finished,
      paidCount,
      failedCount,
      totalAmount,
      message:
        status === 'BERHASIL'
          ? `Gaji periode ${periodMonth} dibayarkan ke ${paidCount} pegawai melalui simulasi BRI (${finished.batchReference}).`
          : `Pembayaran periode ${periodMonth} selesai dengan ${paidCount} berhasil dan ${failedCount} gagal.`,
    };
  }
}
