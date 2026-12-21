import { Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import {
  DispensationRecord,
  FeeComponentRecord,
  HonorPayoutRequest,
  InvoiceRecord,
  PaymentRecord,
} from './finance.service';

interface InvoiceRow {
  id: string;
  invoice_number: string;
  external_student_nim: string | null;
  external_applicant_reg_no: string | null;
  customer_name: string;
  semester_code: string;
  invoice_kind: InvoiceRecord['invoiceKind'];
  total_amount: string;
  paid_amount: string;
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'EXPIRED' | 'CANCELLED';
  paid_at: Date | null;
  virtual_account_no: string | null;
}

@Injectable()
export class FinancePgRepository implements OnModuleDestroy {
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

  async listFeeComponents(): Promise<FeeComponentRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string;
      code: string;
      name: string;
      default_amount: string;
    }>('SELECT id, code, name, default_amount FROM finance.fee_components ORDER BY code');

    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      defaultAmount: Number(r.default_amount),
    }));
  }

  async createFeeComponent(input: {
    code: string;
    name: string;
    defaultAmount: number;
  }): Promise<FeeComponentRecord> {
    const { rows } = await this.getPool().query<{
      id: string;
      code: string;
      name: string;
      default_amount: string;
    }>(
      `INSERT INTO finance.fee_components (code, name, default_amount)
       VALUES ($1, $2, $3)
       ON CONFLICT (code) DO UPDATE
         SET name = EXCLUDED.name, default_amount = EXCLUDED.default_amount
       RETURNING id, code, name, default_amount`,
      [input.code, input.name, input.defaultAmount],
    );

    return {
      id: rows[0].id,
      code: rows[0].code,
      name: rows[0].name,
      defaultAmount: Number(rows[0].default_amount),
    };
  }

  async listInvoices(): Promise<InvoiceRecord[]> {
    const { rows } = await this.getPool().query<InvoiceRow>(
      `SELECT i.id, i.invoice_number, i.external_student_nim, i.external_applicant_reg_no,
              i.customer_name, i.semester_code, i.invoice_kind, i.total_amount,
              i.paid_amount, i.status, i.paid_at,
              (
                SELECT pt.virtual_account_no
                FROM finance.payment_transactions pt
                WHERE pt.invoice_id = i.id
                ORDER BY pt.created_at DESC
                LIMIT 1
              ) AS virtual_account_no
       FROM finance.invoices i
       ORDER BY i.created_at DESC`,
    );

    return rows.map((r) => this.mapInvoiceRow(r));
  }

  async listPaymentsByNim(nim?: string): Promise<PaymentRecord[]> {
    const { rows } = await this.getPool().query<{
      invoice_number: string;
      nim: string;
      customer_name: string;
      semester_code: string;
      invoice_kind: string;
      amount: string;
      status: PaymentRecord['status'];
      channel: string;
      virtual_account_no: string;
      external_trx_id: string | null;
      paid_at: Date | null;
      created_at: Date;
    }>(
      `SELECT i.invoice_number,
              COALESCE(i.external_student_nim, i.external_applicant_reg_no, '') AS nim,
              i.customer_name, i.semester_code, i.invoice_kind,
              pt.amount, pt.status, pt.channel, pt.virtual_account_no,
              pt.external_trx_id, pt.paid_at, pt.created_at
       FROM finance.payment_transactions pt
       JOIN finance.invoices i ON i.id = pt.invoice_id
       WHERE ($1::varchar IS NULL OR i.external_student_nim = $1 OR i.external_applicant_reg_no = $1)
       ORDER BY pt.created_at DESC`,
      [nim ?? null],
    );
    return rows.map((r) => ({
      invoiceNumber: r.invoice_number,
      nim: r.nim,
      customerName: r.customer_name,
      semesterCode: r.semester_code,
      invoiceKind: r.invoice_kind,
      amount: Number(r.amount),
      status: r.status,
      channel: r.channel,
      virtualAccountNo: r.virtual_account_no,
      externalTrxId: r.external_trx_id,
      paidAtIso: r.paid_at ? r.paid_at.toISOString() : null,
      createdAtIso: r.created_at.toISOString(),
    }));
  }

  async getInvoiceByNumber(invoiceNumber: string): Promise<InvoiceRecord | null> {
    const { rows } = await this.getPool().query<InvoiceRow>(
      `SELECT i.id, i.invoice_number, i.external_student_nim, i.external_applicant_reg_no,
              i.customer_name, i.semester_code, i.invoice_kind, i.total_amount,
              i.paid_amount, i.status, i.paid_at,
              (
                SELECT pt.virtual_account_no
                FROM finance.payment_transactions pt
                WHERE pt.invoice_id = i.id
                ORDER BY pt.created_at DESC
                LIMIT 1
              ) AS virtual_account_no
       FROM finance.invoices i
       WHERE i.invoice_number = $1
       LIMIT 1`,
      [invoiceNumber],
    );

    return rows[0] ? this.mapInvoiceRow(rows[0]) : null;
  }

  async createInvoice(input: {
    invoiceNumber: string;
    nim: string;
    customerName: string;
    semesterCode: string;
    invoiceKind: InvoiceRecord['invoiceKind'];
    amount: number;
  }): Promise<InvoiceRecord> {
    const isPmb = input.invoiceKind === 'PMB_FORM' || input.invoiceKind === 'DAFTAR_ULANG';
    const studentNim = isPmb ? null : input.nim;
    const regNo = isPmb ? input.nim : null;

    const { rows } = await this.getPool().query<InvoiceRow>(
      `INSERT INTO finance.invoices (
         invoice_number, external_student_nim, external_applicant_reg_no,
         customer_name, semester_code, invoice_kind, total_amount, paid_amount, status, due_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 'UNPAID', NOW() + INTERVAL '14 days')
       ON CONFLICT (invoice_number) DO UPDATE
         SET customer_name = EXCLUDED.customer_name,
             total_amount = EXCLUDED.total_amount
       RETURNING id, invoice_number, external_student_nim, external_applicant_reg_no,
                 customer_name, semester_code, invoice_kind, total_amount, paid_amount, status, paid_at,
                 NULL::varchar AS virtual_account_no`,
      [
        input.invoiceNumber,
        studentNim,
        regNo,
        input.customerName,
        input.semesterCode,
        input.invoiceKind,
        input.amount,
      ],
    );

    return this.mapInvoiceRow(rows[0]);
  }

  async checkClearance(nimOrRegNo: string, semesterCode: string, asOfDate = new Date()) {
    const { rows } = await this.getPool().query<{
      id: string;
      status: string;
    }>(
      `SELECT id, status
       FROM finance.invoices
       WHERE (external_student_nim = $1 OR external_applicant_reg_no = $1)
         AND semester_code = $2`,
      [nimOrRegNo, semesterCode],
    );

    if (rows.length === 0) {
      return {
        nim: nimOrRegNo,
        semesterCode,
        isCleared: false,
        reason: 'Belum ada tagihan UKT/registrasi pada semester aktif',
      };
    }

    if (rows.every((r) => r.status === 'PAID')) {
      return {
        nim: nimOrRegNo,
        semesterCode,
        isCleared: true,
        reason: 'LUNAS',
      };
    }

    const todayIso = asOfDate.toISOString().slice(0, 10);
    const unpaidIds = rows.filter((r) => r.status !== 'PAID').map((r) => r.id);
    const dispRes = await this.getPool().query<{ invoice_id: string }>(
      `SELECT DISTINCT invoice_id
       FROM finance.dispensations
       WHERE invoice_id = ANY($1::uuid[])
         AND allow_krs = TRUE
         AND valid_until >= $2::date`,
      [unpaidIds, todayIso],
    );

    const coveredIds = new Set(dispRes.rows.map((d) => d.invoice_id));
    const allCovered = unpaidIds.every((id) => coveredIds.has(id));

    return {
      nim: nimOrRegNo,
      semesterCode,
      isCleared: allCovered,
      reason: allCovered ? 'DISPENSASI_AKTIF' : 'TAGIHAN_BELUM_LUNAS',
    };
  }

  async listDispensations(): Promise<DispensationRecord[]> {
    const { rows } = await this.getPool().query<{
      invoice_number: string;
      approved_by_sso_subject: string;
      reason: string;
      allow_krs: boolean;
      valid_until: Date;
    }>(
      `SELECT i.invoice_number, d.approved_by_sso_subject, d.reason, d.allow_krs, d.valid_until
       FROM finance.dispensations d
       JOIN finance.invoices i ON i.id = d.invoice_id
       ORDER BY d.created_at DESC`,
    );

    return rows.map((r) => ({
      invoiceNumber: r.invoice_number,
      approvedBy: r.approved_by_sso_subject,
      reason: r.reason,
      allowKrs: r.allow_krs,
      validUntil: r.valid_until.toISOString().slice(0, 10),
    }));
  }

  async issueDispensation(input: DispensationRecord): Promise<DispensationRecord> {
    const invRes = await this.getPool().query<{ id: string }>(
      'SELECT id FROM finance.invoices WHERE invoice_number = $1 LIMIT 1',
      [input.invoiceNumber],
    );
    if (!invRes.rows[0]) {
      throw new NotFoundException(`Tagihan ${input.invoiceNumber} tidak ditemukan`);
    }

    await this.getPool().query(
      `INSERT INTO finance.dispensations (
         invoice_id, approved_by_sso_subject, reason, allow_krs, valid_until
       )
       VALUES ($1, $2, $3, $4, $5::date)`,
      [invRes.rows[0].id, input.approvedBy, input.reason, input.allowKrs, input.validUntil],
    );

    return input;
  }

  async saveBrivaCreation(
    invoiceNumber: string,
    virtualAccountNo: string,
    paymentMode: string,
    gatewayResponse: unknown,
  ): Promise<InvoiceRecord> {
    const invRes = await this.getPool().query<{ id: string; total_amount: string }>(
      'SELECT id, total_amount FROM finance.invoices WHERE invoice_number = $1 LIMIT 1',
      [invoiceNumber],
    );
    if (!invRes.rows[0]) {
      throw new NotFoundException(`Tagihan ${invoiceNumber} tidak ditemukan`);
    }

    const trxRes = await this.getPool().query<{ id: string }>(
      `INSERT INTO finance.payment_transactions (
         invoice_id, payment_mode, channel, virtual_account_no,
         idempotency_key, amount, status
       )
       VALUES ($1, $2, 'BRIVA', $3, $4, $5, 'PENDING')
       RETURNING id`,
      [
        invRes.rows[0].id,
        paymentMode,
        virtualAccountNo,
        `va-init-${invoiceNumber}-${Date.now()}`,
        Number(invRes.rows[0].total_amount),
      ],
    );

    await this.getPool().query(
      `INSERT INTO finance.payment_gateway_logs (
         payment_transaction_id, payment_mode, direction, endpoint, http_status, response_payload
       )
       VALUES ($1, $2, 'OUTBOUND', '/briva/create', 201, $3::jsonb)`,
      [trxRes.rows[0].id, paymentMode, JSON.stringify(gatewayResponse)],
    );

    const updated = await this.getInvoiceByNumber(invoiceNumber);
    return updated!;
  }

  async applyMockPayment(
    invoiceNumber: string,
    idempotencyKey: string,
  ): Promise<{ idempotentReplay: boolean; invoice: InvoiceRecord }> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');

      const existingIdem = await client.query<{ id: string }>(
        'SELECT id FROM finance.payment_transactions WHERE idempotency_key = $1 LIMIT 1',
        [idempotencyKey],
      );
      if (existingIdem.rows[0]) {
        await client.query('COMMIT');
        const inv = await this.getInvoiceByNumber(invoiceNumber);
        if (!inv) {
          throw new NotFoundException(`Tagihan ${invoiceNumber} tidak ditemukan`);
        }
        return { idempotentReplay: true, invoice: inv };
      }

      const invRes = await client.query<InvoiceRow>(
        `SELECT id, invoice_number, external_student_nim, external_applicant_reg_no,
                customer_name, semester_code, invoice_kind, total_amount,
                paid_amount, status, paid_at, NULL::varchar AS virtual_account_no
         FROM finance.invoices
         WHERE invoice_number = $1
         FOR UPDATE`,
        [invoiceNumber],
      );
      const invRow = invRes.rows[0];
      if (!invRow) {
        throw new NotFoundException(`Tagihan ${invoiceNumber} tidak ditemukan`);
      }

      if (invRow.status === 'PAID') {
        await client.query('COMMIT');
        const fullInv = await this.getInvoiceByNumber(invoiceNumber);
        return { idempotentReplay: true, invoice: fullInv! };
      }

      const vaRes = await client.query<{ virtual_account_no: string }>(
        `SELECT virtual_account_no
         FROM finance.payment_transactions
         WHERE invoice_id = $1
         ORDER BY created_at DESC
         LIMIT 1`,
        [invRow.id],
      );
      const virtualAccountNo =
        vaRes.rows[0]?.virtual_account_no ?? `88088${invoiceNumber.replace(/\D/g, '').slice(-10).padStart(10, '0')}`;

      await client.query(
        `UPDATE finance.invoices
         SET paid_amount = total_amount, status = 'PAID', paid_at = NOW()
         WHERE id = $1`,
        [invRow.id],
      );

      const trxInsert = await client.query<{ id: string }>(
        `INSERT INTO finance.payment_transactions (
           invoice_id, payment_mode, channel, virtual_account_no,
           idempotency_key, external_trx_id, amount, status, paid_at
         )
         VALUES ($1, 'MOCK', 'BRIVA', $2, $3, $4, $5, 'SUCCESS', NOW())
         RETURNING id`,
        [
          invRow.id,
          virtualAccountNo,
          idempotencyKey,
          `MOCK-TRX-${Date.now()}`,
          Number(invRow.total_amount),
        ],
      );

      await client.query(
        `INSERT INTO finance.payment_gateway_logs (
           payment_transaction_id, payment_mode, direction, endpoint, http_status, request_payload
         )
         VALUES ($1, 'MOCK', 'WEBHOOK', '/mock/pay', 200, $2::jsonb)`,
        [trxInsert.rows[0].id, JSON.stringify({ invoiceNumber, idempotencyKey })],
      );

      await client.query('COMMIT');
      const updated = await this.getInvoiceByNumber(invoiceNumber);
      return { idempotentReplay: false, invoice: updated! };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async recordHonorPayoutRequest(input: {
    employeeId: string;
    employeeName: string;
    semesterCode: string;
    totalAmount: number;
  }): Promise<HonorPayoutRequest> {
    const { rows } = await this.getPool().query<{
      id: string;
      external_employee_id: string;
      employee_name: string;
      semester_code: string;
      total_amount: string;
      status: 'PENDING' | 'PAID';
      requested_at: Date;
    }>(
      `INSERT INTO finance.honor_payout_requests (
         external_employee_id, employee_name, semester_code, total_amount, status
       )
       VALUES ($1, $2, $3, $4, 'PENDING')
       RETURNING id, external_employee_id, employee_name, semester_code, total_amount, status, requested_at`,
      [input.employeeId, input.employeeName, input.semesterCode, input.totalAmount],
    );

    const r = rows[0];
    return {
      id: r.id,
      employeeId: r.external_employee_id,
      employeeName: r.employee_name,
      semesterCode: r.semester_code,
      totalAmount: Number(r.total_amount),
      status: r.status,
      requestedAtIso: r.requested_at.toISOString(),
    };
  }

  async listHonorPayoutRequests(): Promise<HonorPayoutRequest[]> {
    const { rows } = await this.getPool().query<{
      id: string;
      external_employee_id: string;
      employee_name: string;
      semester_code: string;
      total_amount: string;
      status: 'PENDING' | 'PAID';
      requested_at: Date;
    }>(
      `SELECT id, external_employee_id, employee_name, semester_code, total_amount, status, requested_at
       FROM finance.honor_payout_requests
       ORDER BY requested_at DESC`,
    );

    return rows.map((r) => ({
      id: r.id,
      employeeId: r.external_employee_id,
      employeeName: r.employee_name,
      semesterCode: r.semester_code,
      totalAmount: Number(r.total_amount),
      status: r.status,
      requestedAtIso: r.requested_at.toISOString(),
    }));
  }

  async markHonorPayoutPaid(id: string): Promise<HonorPayoutRequest> {
    const { rows } = await this.getPool().query<{
      id: string;
      external_employee_id: string;
      employee_name: string;
      semester_code: string;
      total_amount: string;
      status: 'PENDING' | 'PAID';
      requested_at: Date;
    }>(
      `UPDATE finance.honor_payout_requests
       SET status = 'PAID', paid_at = NOW()
       WHERE id::text = $1
       RETURNING id, external_employee_id, employee_name, semester_code, total_amount, status, requested_at`,
      [id],
    );

    if (!rows[0]) {
      throw new NotFoundException(`Pengajuan honor ${id} tidak ditemukan`);
    }

    const r = rows[0];
    return {
      id: r.id,
      employeeId: r.external_employee_id,
      employeeName: r.employee_name,
      semesterCode: r.semester_code,
      totalAmount: Number(r.total_amount),
      status: r.status,
      requestedAtIso: r.requested_at.toISOString(),
    };
  }

  private mapInvoiceRow(r: InvoiceRow): InvoiceRecord {
    return {
      invoiceNumber: r.invoice_number,
      nim: r.external_student_nim ?? r.external_applicant_reg_no ?? '',
      customerName: r.customer_name,
      semesterCode: r.semester_code,
      invoiceKind: r.invoice_kind,
      amount: Number(r.total_amount),
      paidAmount: Number(r.paid_amount),
      status: r.status === 'PAID' ? 'PAID' : 'UNPAID',
      virtualAccountNo: r.virtual_account_no,
      paidAtIso: r.paid_at ? r.paid_at.toISOString() : null,
    };
  }
}
