import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { BriPaymentAdapter, PaymentMode } from '../adapters/bri-payment.adapter';
import { FinancePgRepository } from './finance.pg.repository';

export interface FeeComponentRecord {
  id: string;
  code: string;
  name: string;
  defaultAmount: number;
}

export interface InvoiceRecord {
  invoiceNumber: string;
  nim: string;
  customerName: string;
  semesterCode: string;
  invoiceKind: 'PMB_FORM' | 'DAFTAR_ULANG' | 'UKT_SPP' | 'SKS' | 'WISUDA' | 'LAINNYA';
  amount: number;
  paidAmount: number;
  status: 'UNPAID' | 'PAID';
  virtualAccountNo: string | null;
  paidAtIso: string | null;
}

export interface DispensationRecord {
  invoiceNumber: string;
  approvedBy: string;
  reason: string;
  allowKrs: boolean;
  validUntil: string;
}

export interface PaymentRecord {
  invoiceNumber: string;
  nim: string;
  customerName: string;
  semesterCode: string;
  invoiceKind: string;
  amount: number;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'EXPIRED';
  channel: string;
  virtualAccountNo: string;
  externalTrxId: string | null;
  paidAtIso: string | null;
  createdAtIso: string;
}

export interface HonorPayoutRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  semesterCode: string;
  totalAmount: number;
  status: 'PENDING' | 'PAID';
  requestedAtIso: string;
}

@Injectable()
export class FinanceService {
  private readonly feeComponents: FeeComponentRecord[] = [
    { id: 'fee-1', code: 'UKT_KELOMPOK_3', name: 'Uang Kuliah Tunggal Kelompok 3', defaultAmount: 4500000 },
    { id: 'fee-2', code: 'PMB_FORM_S1', name: 'Formulir Pendaftaran S1', defaultAmount: 250000 },
    { id: 'fee-3', code: 'WISUDA_S1', name: 'Biaya Wisuda dan Ijazah', defaultAmount: 1500000 },
  ];

  private readonly invoices = new Map<string, InvoiceRecord>([
    [
      'INV-20261-0001',
      {
        invoiceNumber: 'INV-20261-0001',
        nim: '2026101001',
        customerName: 'Siti Aminah',
        semesterCode: '20261',
        invoiceKind: 'UKT_SPP',
        amount: 4500000,
        paidAmount: 0,
        status: 'UNPAID',
        virtualAccountNo: null,
        paidAtIso: null,
      },
    ],
  ]);

  private readonly dispensations: DispensationRecord[] = [];
  private readonly processedIdempotencyKeys = new Set<string>();
  private readonly honorPayouts: HonorPayoutRequest[] = [];

  constructor(
    private readonly briAdapter: BriPaymentAdapter,
    @Optional() private readonly pgRepo?: FinancePgRepository,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  getPaymentMode(): PaymentMode {
    return this.briAdapter.getMode();
  }

  async listFeeComponents(): Promise<FeeComponentRecord[]> {
    if (this.usePg()) {
      return this.pgRepo!.listFeeComponents();
    }
    return [...this.feeComponents];
  }

  async createFeeComponent(input: {
    code: string;
    name: string;
    defaultAmount: number;
  }): Promise<FeeComponentRecord> {
    if (this.usePg()) {
      return this.pgRepo!.createFeeComponent(input);
    }
    const existing = this.feeComponents.find((f) => f.code === input.code);
    if (existing) {
      existing.name = input.name;
      existing.defaultAmount = input.defaultAmount;
      return existing;
    }
    const created: FeeComponentRecord = {
      id: `fee-${Date.now()}-${this.feeComponents.length + 1}`,
      ...input,
    };
    this.feeComponents.push(created);
    return created;
  }

  async listPayments(nim?: string): Promise<PaymentRecord[]> {
    if (this.usePg()) {
      return this.pgRepo!.listPaymentsByNim(nim);
    }
    return [];
  }

  async listInvoices(): Promise<InvoiceRecord[]> {
    if (this.usePg()) {
      return this.pgRepo!.listInvoices();
    }
    return Array.from(this.invoices.values());
  }

  async createInvoice(input: {
    invoiceNumber: string;
    nim: string;
    customerName: string;
    semesterCode: string;
    invoiceKind: InvoiceRecord['invoiceKind'];
    amount: number;
  }): Promise<InvoiceRecord> {
    if (this.usePg()) {
      return this.pgRepo!.createInvoice(input);
    }
    const record: InvoiceRecord = {
      ...input,
      paidAmount: 0,
      status: 'UNPAID',
      virtualAccountNo: null,
      paidAtIso: null,
    };
    this.invoices.set(record.invoiceNumber, record);
    return record;
  }

  async checkClearance(nim: string, semesterCode: string, asOfDate = new Date()) {
    if (this.usePg()) {
      return this.pgRepo!.checkClearance(nim, semesterCode, asOfDate);
    }

    const semesterInvoices = Array.from(this.invoices.values()).filter(
      (inv) => inv.nim === nim && inv.semesterCode === semesterCode,
    );

    if (semesterInvoices.length === 0) {
      return {
        nim,
        semesterCode,
        isCleared: false,
        reason: 'Belum ada tagihan UKT/registrasi pada semester aktif',
      };
    }

    const allPaid = semesterInvoices.every((inv) => inv.status === 'PAID');
    if (allPaid) {
      return {
        nim,
        semesterCode,
        isCleared: true,
        reason: 'LUNAS',
      };
    }

    const todayIso = asOfDate.toISOString().slice(0, 10);
    const hasValidDispensation = semesterInvoices.every(
      (inv) =>
        inv.status === 'PAID' ||
        this.dispensations.some(
          (d) =>
            d.invoiceNumber === inv.invoiceNumber &&
            d.allowKrs &&
            d.validUntil >= todayIso,
        ),
    );

    return {
      nim,
      semesterCode,
      isCleared: hasValidDispensation,
      reason: hasValidDispensation ? 'DISPENSASI_AKTIF' : 'TAGIHAN_BELUM_LUNAS',
    };
  }

  async listDispensations(): Promise<DispensationRecord[]> {
    if (this.usePg()) {
      return this.pgRepo!.listDispensations();
    }
    return [...this.dispensations];
  }

  async issueDispensation(input: DispensationRecord): Promise<DispensationRecord> {
    if (this.usePg()) {
      return this.pgRepo!.issueDispensation(input);
    }
    if (!this.invoices.has(input.invoiceNumber)) {
      throw new NotFoundException(`Tagihan ${input.invoiceNumber} tidak ditemukan`);
    }
    this.dispensations.push(input);
    return input;
  }

  async createBriva(invoiceNumber: string) {
    const inv = this.usePg()
      ? await this.pgRepo!.getInvoiceByNumber(invoiceNumber)
      : this.invoices.get(invoiceNumber) ?? null;

    if (!inv) {
      throw new NotFoundException(`Tagihan ${invoiceNumber} tidak ditemukan`);
    }

    const res = await this.briAdapter.createVirtualAccount({
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerName,
      amount: inv.amount,
      expiredAtIso: new Date(Date.now() + 7 * 86400_000).toISOString(),
    });

    if (this.usePg()) {
      const updated = await this.pgRepo!.saveBrivaCreation(
        invoiceNumber,
        res.virtualAccountNo,
        this.briAdapter.getMode(),
        res,
      );
      return { invoice: updated, gatewayResponse: res };
    }

    inv.virtualAccountNo = res.virtualAccountNo;
    return { invoice: inv, gatewayResponse: res };
  }

  async simulateMockPayment(invoiceNumber: string, idempotencyKey: string) {
    if (this.briAdapter.getMode() !== 'MOCK') {
      throw new BadRequestException('Simulasi bayar hanya diizinkan pada PAYMENT_MODE=MOCK');
    }

    if (this.usePg()) {
      const result = await this.pgRepo!.applyMockPayment(invoiceNumber, idempotencyKey);
      const webhookDelivered = result.idempotentReplay
        ? false
        : await this.notifyWebhooks(result.invoice);
      return { ...result, webhookDelivered };
    }

    const inv = this.invoices.get(invoiceNumber);
    if (!inv) {
      throw new NotFoundException(`Tagihan ${invoiceNumber} tidak ditemukan`);
    }

    if (this.processedIdempotencyKeys.has(idempotencyKey)) {
      return { idempotentReplay: true, invoice: inv, webhookDelivered: false };
    }

    if (inv.status === 'PAID') {
      this.processedIdempotencyKeys.add(idempotencyKey);
      return { idempotentReplay: true, invoice: inv, webhookDelivered: false };
    }

    this.processedIdempotencyKeys.add(idempotencyKey);
    inv.paidAmount = inv.amount;
    inv.status = 'PAID';
    inv.paidAtIso = new Date().toISOString();

    const webhookDelivered = await this.notifyWebhooks(inv);
    return { idempotentReplay: false, invoice: inv, webhookDelivered };
  }

  async recordHonorPayoutRequest(input: {
    employeeId: string;
    employeeName: string;
    semesterCode: string;
    totalAmount: number;
  }): Promise<HonorPayoutRequest> {
    if (this.usePg()) {
      return this.pgRepo!.recordHonorPayoutRequest(input);
    }
    const item: HonorPayoutRequest = {
      id: `HNR-${Date.now()}-${this.honorPayouts.length + 1}`,
      employeeId: input.employeeId,
      employeeName: input.employeeName,
      semesterCode: input.semesterCode,
      totalAmount: input.totalAmount,
      status: 'PENDING',
      requestedAtIso: new Date().toISOString(),
    };
    this.honorPayouts.push(item);
    return item;
  }

  async listHonorPayoutRequests(): Promise<HonorPayoutRequest[]> {
    if (this.usePg()) {
      return this.pgRepo!.listHonorPayoutRequests();
    }
    return [...this.honorPayouts];
  }

  async markHonorPayoutPaid(id: string): Promise<HonorPayoutRequest> {
    if (this.usePg()) {
      return this.pgRepo!.markHonorPayoutPaid(id);
    }
    const target = this.honorPayouts.find((h) => h.id === id);
    if (!target) {
      throw new NotFoundException(`Pengajuan honor ${id} tidak ditemukan`);
    }
    target.status = 'PAID';
    return target;
  }

  private async postWebhook(
    url: string | undefined,
    eventName: string,
    inv: InvoiceRecord,
  ): Promise<boolean> {
    if (!url) {
      return false;
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-api-key': process.env.SERVICE_API_KEY ?? 'kampus-internal-rest-key',
        },
        body: JSON.stringify({
          event: eventName,
          data: {
            invoiceNumber: inv.invoiceNumber,
            nim: inv.nim,
            semesterCode: inv.semesterCode,
            amount: inv.amount,
            status: inv.status,
          },
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  private async notifyWebhooks(inv: InvoiceRecord): Promise<boolean> {
    const eventName =
      inv.invoiceKind === 'PMB_FORM'
        ? 'pmb.formulir.lunas'
        : inv.invoiceKind === 'DAFTAR_ULANG'
          ? 'pmb.daftar_ulang.lunas'
          : 'keuangan.tagihan.terbayar';

    const siakadDelivered = await this.postWebhook(
      process.env.SIAKAD_WEBHOOK_URL,
      eventName,
      inv,
    );

    let pmbDelivered = false;
    if (inv.invoiceKind === 'PMB_FORM' || inv.invoiceKind === 'DAFTAR_ULANG') {
      pmbDelivered = await this.postWebhook(
        process.env.PMB_WEBHOOK_URL,
        eventName,
        inv,
      );
    }

    return siakadDelivered || pmbDelivered;
  }
}
