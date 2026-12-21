import { Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import {
  GeneratePayrollDto,
  PayrollBatchStatus,
  PayrollBreakdown,
  PayrollDisbursementBatch,
  PayrollSettings,
  PayrollSlip,
  PayrollSlipStatus,
  PayrollSource,
} from './payroll.types';

interface SlipRow {
  id: string;
  slip_number: string;
  employee_key: string;
  period_month: string;
  employee_name_snapshot: string;
  nidn_nip_snapshot: string;
  unit_name_snapshot: string | null;
  position_summary_snapshot: string | null;
  bank_name_snapshot: string | null;
  bank_account_snapshot: string | null;
  npwp_snapshot: string | null;
  base_salary: string;
  structural_allowance: string;
  functional_allowance: string;
  serdos_allowance: string;
  family_allowance: string;
  meal_transport_allowance: string;
  teaching_honor_amount: string;
  other_allowance: string;
  gross_amount: string;
  bpjs_health_deduction: string;
  bpjs_employment_deduction: string;
  pph21_deduction: string;
  other_deduction: string;
  total_deductions: string;
  net_amount: string;
  status: PayrollSlipStatus;
  notes: string | null;
  generated_at: string;
  approved_at: string | null;
  paid_at: string | null;
  disbursement_batch_id: string | null;
  bri_reference_no: string | null;
  disbursed_at: string | null;
}

interface BatchRow {
  id: string;
  batch_reference: string;
  period_month: string;
  payment_mode: string;
  trigger_source: 'MANUAL' | 'JADWAL';
  status: PayrollBatchStatus;
  total_employees: number;
  total_amount: string;
  notes: string | null;
  executed_at: string;
}

export function computePayrollBreakdown(params: {
  baseSalary: number;
  structuralAllowance: number;
  functionalAllowance: number;
  serdosAllowance: number;
  familyAllowance: number;
  mealTransportAllowance: number;
  teachingHonorAmount: number;
  otherAllowance: number;
  bpjsHealthDeduction: number;
  bpjsEmploymentDeduction: number;
  pph21RatePercent: number;
  otherDeduction: number;
}): PayrollBreakdown {
  const grossAmount =
    Number(params.baseSalary || 0) +
    Number(params.structuralAllowance || 0) +
    Number(params.functionalAllowance || 0) +
    Number(params.serdosAllowance || 0) +
    Number(params.familyAllowance || 0) +
    Number(params.mealTransportAllowance || 0) +
    Number(params.teachingHonorAmount || 0) +
    Number(params.otherAllowance || 0);

  const pph21Deduction = Math.round((grossAmount * Number(params.pph21RatePercent || 0)) / 100);
  const totalDeductions =
    Number(params.bpjsHealthDeduction || 0) +
    Number(params.bpjsEmploymentDeduction || 0) +
    pph21Deduction +
    Number(params.otherDeduction || 0);
  const netAmount = Math.max(0, grossAmount - totalDeductions);

  return { grossAmount, pph21Deduction, totalDeductions, netAmount };
}

export function formatSlipNumber(periodMonth: string, seq: number): string {
  const cleanPeriod = periodMonth.replace('-', '');
  return `SLIP/${cleanPeriod}/${String(seq).padStart(3, '0')}`;
}

@Injectable()
export class PayrollPgRepository implements OnModuleDestroy {
  private readonly pool: Pool | null;

  constructor() {
    const connectionString = process.env.KEUANGAN_DATABASE_URL;
    this.pool = connectionString ? new Pool({ connectionString }) : null;
  }

  isEnabled(): boolean {
    return this.pool !== null;
  }

  async onModuleDestroy() {
    if (this.pool) {
      await this.pool.end();
    }
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new Error('KEUANGAN_DATABASE_URL belum dikonfigurasi');
    }
    return this.pool;
  }

  async listSlips(periodMonth?: string): Promise<PayrollSlip[]> {
    const params: string[] = [];
    const where = periodMonth?.trim()
      ? (() => {
          params.push(periodMonth.trim());
          return 'WHERE period_month = $1';
        })()
      : '';

    const { rows } = await this.getPool().query<SlipRow>(
      `SELECT id::text, slip_number, employee_id::text AS employee_key, period_month,
              employee_name_snapshot, nidn_nip_snapshot, unit_name_snapshot,
              position_summary_snapshot, bank_name_snapshot, bank_account_snapshot, npwp_snapshot,
              base_salary::text, structural_allowance::text, functional_allowance::text,
              serdos_allowance::text, family_allowance::text, meal_transport_allowance::text,
              teaching_honor_amount::text, other_allowance::text, gross_amount::text,
              bpjs_health_deduction::text, bpjs_employment_deduction::text,
              pph21_deduction::text, other_deduction::text, total_deductions::text, net_amount::text,
              status, notes, generated_at::text, approved_at::text, paid_at::text,
              disbursement_batch_id::text, bri_reference_no, disbursed_at::text
       FROM finance.payroll_slips
       ${where}
       ORDER BY period_month DESC, employee_name_snapshot ASC`,
      params,
    );

    return rows.map((r) => this.toDto(r));
  }

  async generateSlips(
    sources: PayrollSource[],
    input: GeneratePayrollDto,
  ): Promise<PayrollSlip[]> {
    const periodMonth = input.periodMonth.trim();
    const existing = await this.listSlips(periodMonth);
    let seq = existing.length + 1;

    for (const src of sources) {
      const teachingHonorAmount = Number(src.teachingHonorAmount || 0);
      const otherAllowance = Number(input.otherAllowance ?? 0);
      const breakdown = computePayrollBreakdown({
        baseSalary: src.baseSalary,
        structuralAllowance: src.structuralAllowance,
        functionalAllowance: src.functionalAllowance,
        serdosAllowance: src.serdosAllowance,
        familyAllowance: src.familyAllowance,
        mealTransportAllowance: src.mealTransportAllowance,
        teachingHonorAmount,
        otherAllowance,
        bpjsHealthDeduction: src.bpjsHealthDeduction,
        bpjsEmploymentDeduction: src.bpjsEmploymentDeduction,
        pph21RatePercent: src.pph21RatePercent,
        otherDeduction: src.otherDeduction,
      });

      const existingSlip = existing.find((s) => s.employeeId === src.employeeId);
      const slipNumber = existingSlip?.slipNumber ?? formatSlipNumber(periodMonth, seq++);

      await this.getPool().query(
        `INSERT INTO finance.payroll_slips (
           slip_number, employee_id, period_month,
           employee_name_snapshot, nidn_nip_snapshot, unit_name_snapshot,
           position_summary_snapshot, bank_name_snapshot, bank_account_snapshot, npwp_snapshot,
           base_salary, structural_allowance, functional_allowance, serdos_allowance,
           family_allowance, meal_transport_allowance, teaching_honor_amount, other_allowance,
           gross_amount, bpjs_health_deduction, bpjs_employment_deduction, pph21_deduction,
           other_deduction, total_deductions, net_amount, status, notes
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
           $11, $12, $13, $14, $15, $16, $17, $18,
           $19, $20, $21, $22, $23, $24, $25, 'DRAFT', $26
         )
         ON CONFLICT (employee_id, period_month) DO UPDATE SET
           employee_name_snapshot = EXCLUDED.employee_name_snapshot,
           nidn_nip_snapshot = EXCLUDED.nidn_nip_snapshot,
           unit_name_snapshot = EXCLUDED.unit_name_snapshot,
           position_summary_snapshot = EXCLUDED.position_summary_snapshot,
           bank_name_snapshot = EXCLUDED.bank_name_snapshot,
           bank_account_snapshot = EXCLUDED.bank_account_snapshot,
           npwp_snapshot = EXCLUDED.npwp_snapshot,
           base_salary = EXCLUDED.base_salary,
           structural_allowance = EXCLUDED.structural_allowance,
           functional_allowance = EXCLUDED.functional_allowance,
           serdos_allowance = EXCLUDED.serdos_allowance,
           family_allowance = EXCLUDED.family_allowance,
           meal_transport_allowance = EXCLUDED.meal_transport_allowance,
           teaching_honor_amount = EXCLUDED.teaching_honor_amount,
           other_allowance = EXCLUDED.other_allowance,
           gross_amount = EXCLUDED.gross_amount,
           bpjs_health_deduction = EXCLUDED.bpjs_health_deduction,
           bpjs_employment_deduction = EXCLUDED.bpjs_employment_deduction,
           pph21_deduction = EXCLUDED.pph21_deduction,
           other_deduction = EXCLUDED.other_deduction,
           total_deductions = EXCLUDED.total_deductions,
           net_amount = EXCLUDED.net_amount,
           notes = COALESCE(EXCLUDED.notes, finance.payroll_slips.notes)
         WHERE finance.payroll_slips.status = 'DRAFT'`,
        [
          slipNumber,
          src.employeeId,
          periodMonth,
          src.employeeName,
          src.nidnOrNip,
          src.unitName ?? 'Universitas Nusantara',
          src.positionSummary,
          src.bankName,
          src.bankAccountNumber,
          src.npwp,
          src.baseSalary,
          src.structuralAllowance,
          src.functionalAllowance,
          src.serdosAllowance,
          src.familyAllowance,
          src.mealTransportAllowance,
          teachingHonorAmount,
          otherAllowance,
          breakdown.grossAmount,
          src.bpjsHealthDeduction,
          src.bpjsEmploymentDeduction,
          breakdown.pph21Deduction,
          src.otherDeduction,
          breakdown.totalDeductions,
          breakdown.netAmount,
          input.notes?.trim() || null,
        ],
      );
    }

    return this.listSlips(periodMonth);
  }

  async updateStatus(id: string, status: PayrollSlipStatus): Promise<PayrollSlip> {
    const { rowCount } = await this.getPool().query(
      `UPDATE finance.payroll_slips
       SET status = $2::varchar,
           approved_at = CASE
             WHEN $2::varchar IN ('DISETUJUI', 'DIBAYAR') THEN COALESCE(approved_at, NOW())
             ELSE approved_at
           END,
           paid_at = CASE WHEN $2::varchar = 'DIBAYAR' THEN COALESCE(paid_at, NOW()) ELSE paid_at END
       WHERE id = $1::uuid`,
      [id, status],
    );

    if (!rowCount) {
      throw new NotFoundException(`Slip gaji ${id} tidak ditemukan.`);
    }

    const slips = await this.listSlips();
    const found = slips.find((s) => s.id === id);
    if (!found) {
      throw new NotFoundException(`Slip gaji ${id} tidak ditemukan.`);
    }
    return found;
  }

  async deleteSlip(id: string): Promise<{ deleted: boolean; id: string }> {
    const { rows } = await this.getPool().query<{ status: PayrollSlipStatus }>(
      'SELECT status FROM finance.payroll_slips WHERE id = $1::uuid',
      [id],
    );
    if (rows.length === 0) {
      throw new NotFoundException(`Slip gaji ${id} tidak ditemukan.`);
    }
    if (rows[0].status !== 'DRAFT') {
      throw new NotFoundException('Hanya slip berstatus DRAFT yang boleh dihapus. Slip yang sudah disetujui tersimpan sebagai arsip keuangan.');
    }
    await this.getPool().query('DELETE FROM finance.payroll_slips WHERE id = $1::uuid', [id]);
    return { deleted: true, id };
  }

  private toDto(r: SlipRow): PayrollSlip {
    return {
      id: r.id,
      slipNumber: r.slip_number,
      employeeId: r.employee_key,
      periodMonth: r.period_month,
      employeeNameSnapshot: r.employee_name_snapshot,
      nidnNipSnapshot: r.nidn_nip_snapshot,
      unitNameSnapshot: r.unit_name_snapshot,
      positionSummarySnapshot: r.position_summary_snapshot,
      bankNameSnapshot: r.bank_name_snapshot,
      bankAccountSnapshot: r.bank_account_snapshot,
      npwpSnapshot: r.npwp_snapshot,
      baseSalary: Number(r.base_salary),
      structuralAllowance: Number(r.structural_allowance),
      functionalAllowance: Number(r.functional_allowance),
      serdosAllowance: Number(r.serdos_allowance),
      familyAllowance: Number(r.family_allowance),
      mealTransportAllowance: Number(r.meal_transport_allowance),
      teachingHonorAmount: Number(r.teaching_honor_amount),
      otherAllowance: Number(r.other_allowance),
      grossAmount: Number(r.gross_amount),
      bpjsHealthDeduction: Number(r.bpjs_health_deduction),
      bpjsEmploymentDeduction: Number(r.bpjs_employment_deduction),
      pph21Deduction: Number(r.pph21_deduction),
      otherDeduction: Number(r.other_deduction),
      totalDeductions: Number(r.total_deductions),
      netAmount: Number(r.net_amount),
      status: r.status,
      notes: r.notes,
      generatedAtIso: r.generated_at,
      approvedAtIso: r.approved_at,
      paidAtIso: r.paid_at,
      disbursementBatchId: r.disbursement_batch_id,
      briReferenceNo: r.bri_reference_no,
      disbursedAtIso: r.disbursed_at,
    };
  }

  async getSettings(): Promise<PayrollSettings> {
    const { rows } = await this.getPool().query<{
      auto_enabled: boolean;
      pay_day: number;
      pay_hour: number;
      payment_mode: string;
      last_run_period: string | null;
      updated_at: string;
    }>('SELECT * FROM finance.payroll_settings WHERE id = TRUE');

    const row = rows[0];
    if (!row) {
      return {
        autoEnabled: true,
        payDay: 25,
        payHour: 8,
        paymentMode: process.env.PAYMENT_MODE ?? 'MOCK',
        lastRunPeriod: null,
        updatedAtIso: new Date().toISOString(),
      };
    }
    return {
      autoEnabled: row.auto_enabled,
      payDay: row.pay_day,
      payHour: row.pay_hour,
      paymentMode: row.payment_mode,
      lastRunPeriod: row.last_run_period,
      updatedAtIso: row.updated_at,
    };
  }

  async updateSettings(input: {
    autoEnabled?: boolean;
    payDay?: number;
    payHour?: number;
    lastRunPeriod?: string | null;
  }): Promise<PayrollSettings> {
    const sets: string[] = [];
    const params: Array<boolean | number | string | null> = [];

    if (input.autoEnabled !== undefined) {
      params.push(input.autoEnabled);
      sets.push(`auto_enabled = $${params.length}`);
    }
    if (input.payDay !== undefined) {
      params.push(input.payDay);
      sets.push(`pay_day = $${params.length}`);
    }
    if (input.payHour !== undefined) {
      params.push(input.payHour);
      sets.push(`pay_hour = $${params.length}`);
    }
    if (input.lastRunPeriod !== undefined) {
      params.push(input.lastRunPeriod);
      sets.push(`last_run_period = $${params.length}`);
    }
    if (sets.length === 0) {
      return this.getSettings();
    }

    sets.push('updated_at = NOW()');
    await this.getPool().query(
      `UPDATE finance.payroll_settings SET ${sets.join(', ')} WHERE id = TRUE`,
      params,
    );
    return this.getSettings();
  }

  async listBatches(): Promise<PayrollDisbursementBatch[]> {
    const { rows } = await this.getPool().query<BatchRow>(
      `SELECT id::text, batch_reference, period_month, payment_mode, trigger_source,
              status, total_employees, total_amount::text, notes, executed_at::text
       FROM finance.payroll_disbursement_batches
       ORDER BY executed_at DESC
       LIMIT 24`,
    );
    return rows.map((r) => this.batchToDto(r));
  }

  async findSuccessfulBatch(periodMonth: string): Promise<PayrollDisbursementBatch | null> {
    const { rows } = await this.getPool().query<BatchRow>(
      `SELECT id::text, batch_reference, period_month, payment_mode, trigger_source,
              status, total_employees, total_amount::text, notes, executed_at::text
       FROM finance.payroll_disbursement_batches
       WHERE period_month = $1 AND status IN ('BERHASIL', 'SEBAGIAN')
       ORDER BY executed_at DESC
       LIMIT 1`,
      [periodMonth],
    );
    return rows[0] ? this.batchToDto(rows[0]) : null;
  }

  async createBatch(input: {
    batchReference: string;
    periodMonth: string;
    paymentMode: string;
    triggerSource: 'MANUAL' | 'JADWAL';
    notes?: string | null;
  }): Promise<PayrollDisbursementBatch> {
    const { rows } = await this.getPool().query<BatchRow>(
      `INSERT INTO finance.payroll_disbursement_batches
         (batch_reference, period_month, payment_mode, trigger_source, status, notes)
       VALUES ($1, $2, $3, $4, 'DIPROSES', $5)
       RETURNING id::text, batch_reference, period_month, payment_mode, trigger_source,
                 status, total_employees, total_amount::text, notes, executed_at::text`,
      [input.batchReference, input.periodMonth, input.paymentMode, input.triggerSource, input.notes ?? null],
    );
    return this.batchToDto(rows[0]);
  }

  async finishBatch(
    id: string,
    input: { status: PayrollBatchStatus; totalEmployees: number; totalAmount: number; notes?: string | null },
  ): Promise<PayrollDisbursementBatch> {
    const { rows } = await this.getPool().query<BatchRow>(
      `UPDATE finance.payroll_disbursement_batches
       SET status = $2, total_employees = $3, total_amount = $4, notes = COALESCE($5, notes)
       WHERE id = $1::uuid
       RETURNING id::text, batch_reference, period_month, payment_mode, trigger_source,
                 status, total_employees, total_amount::text, notes, executed_at::text`,
      [id, input.status, input.totalEmployees, input.totalAmount, input.notes ?? null],
    );
    return this.batchToDto(rows[0]);
  }

  async markSlipDisbursed(
    id: string,
    batchId: string,
    briReferenceNo: string,
  ): Promise<void> {
    await this.getPool().query(
      `UPDATE finance.payroll_slips
       SET status = 'DIBAYAR',
           disbursement_batch_id = $2::uuid,
           bri_reference_no = $3,
           disbursed_at = NOW(),
           approved_at = COALESCE(approved_at, NOW()),
           paid_at = COALESCE(paid_at, NOW())
       WHERE id = $1::uuid`,
      [id, batchId, briReferenceNo],
    );
  }

  private batchToDto(r: BatchRow): PayrollDisbursementBatch {
    return {
      id: r.id,
      batchReference: r.batch_reference,
      periodMonth: r.period_month,
      paymentMode: r.payment_mode,
      triggerSource: r.trigger_source,
      status: r.status,
      totalEmployees: r.total_employees,
      totalAmount: Number(r.total_amount),
      notes: r.notes,
      executedAtIso: r.executed_at,
    };
  }
}
