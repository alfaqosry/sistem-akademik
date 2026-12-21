import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PayrollService } from './payroll.service';

/**
 * Penjadwal pembayaran gaji bulanan.
 * Berjalan tiap menit dan mengeksekusi payroll otomatis pada tanggal & jam yang disetel
 * di menu Slip Gaji Pegawai (default tanggal 25 pukul 08.00 waktu server).
 */
@Injectable()
export class PayrollAutoScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PayrollAutoScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private bootTimer: NodeJS.Timeout | null = null;
  private running = false;
  private lastAttemptKey: string | null = null;

  constructor(private readonly payrollService: PayrollService) {}

  onModuleInit() {
    if (process.env.PAYROLL_AUTO_SCHEDULE === 'false') {
      this.logger.log('Penjadwal payroll otomatis dimatikan lewat PAYROLL_AUTO_SCHEDULE=false.');
      return;
    }

    this.timer = setInterval(() => void this.tick(), 60_000);
    this.bootTimer = setTimeout(() => void this.tick(), 10_000);
    this.logger.log('Penjadwal payroll otomatis aktif (cek tiap menit).');
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.bootTimer) clearTimeout(this.bootTimer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;

    try {
      const settings = await this.payrollService.getSettings();
      if (!settings.autoEnabled) return;

      const now = new Date();
      const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      if (now.getDate() !== settings.payDay) return;
      if (now.getHours() < settings.payHour) return;
      if (settings.lastRunPeriod === period) return;

      const attemptKey = `${period}-${now.getHours()}`;
      if (this.lastAttemptKey === attemptKey) return;
      this.lastAttemptKey = attemptKey;

      this.running = true;
      const result = await this.payrollService.runAutomaticPayroll({
        periodMonth: period,
        triggerSource: 'JADWAL',
      });
      this.logger.log(result.message);
    } catch (error) {
      this.logger.warn(
        `Payroll otomatis belum berjalan: ${error instanceof Error ? error.message : 'kesalahan tidak dikenal'}`,
      );
    } finally {
      this.running = false;
    }
  }
}
