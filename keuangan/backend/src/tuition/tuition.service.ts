import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import {
  COMPONENT_CATEGORIES,
  ChargeType,
  ComponentCategory,
  ConditionType,
  DiscountType,
  TuitionAppliedDiscount,
  TuitionBillRecord,
  TuitionComponentRecord,
  TuitionDiscountRuleRecord,
  TuitionProgramRecord,
  calculateTuition,
  discountAmountFor,
  discountBase,
} from './tuition.helper';
import { TuitionPgRepository } from './tuition.pg.repository';

export interface PreviewInput {
  programId?: string;
  prodiCode?: string;
  semesterCode: string;
  semesterNo: number;
  sksTaken?: number | null;
  admissionYear?: number | null;
  admissionPath?: string | null;
  uktGroup?: number | null;
  gpa?: number | null;
  selectedComponentCodes?: string[];
  manualDiscountRuleIds?: string[];
}

export interface CreateBillInput extends PreviewInput {
  nim: string;
  customerName: string;
  dueDays?: number;
  notes?: string | null;
}

function slugCode(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function optString(v: unknown): string | null {
  if (v === undefined || v === null || v === '') return null;
  return String(v);
}

function optInt(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function optNumber(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

@Injectable()
export class TuitionService {
  // Fallback in-memory (tanpa database) — dipakai unit test.
  private readonly memPrograms: TuitionProgramRecord[] = [];
  private readonly memComponents: TuitionComponentRecord[] = [];
  private readonly memRules: TuitionDiscountRuleRecord[] = [];
  private readonly memBills: TuitionBillRecord[] = [];
  private seq = 0;

  constructor(@Optional() private readonly pgRepo?: TuitionPgRepository) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${Date.now()}-${this.seq}`;
  }

  // ---------- normalisasi input ----------
  normalizeProgram(body: Record<string, unknown>, existing?: TuitionProgramRecord): Omit<TuitionProgramRecord, 'id'> {
    const prodiCode = String(body.prodiCode ?? body.prodi_code ?? existing?.prodiCode ?? '').trim();
    const prodiName = String(body.prodiName ?? body.prodi_name ?? existing?.prodiName ?? '').trim();
    const packageName = String(body.packageName ?? body.package_name ?? existing?.packageName ?? '').trim();
    if (!prodiCode) throw new BadRequestException('Kode prodi wajib diisi (mis. 55201 untuk Teknik Informatika).');
    if (!prodiName) throw new BadRequestException('Nama prodi wajib diisi.');
    if (!packageName) throw new BadRequestException('Nama paket biaya wajib diisi (mis. TI Angkatan 2026).');
    return {
      prodiCode,
      prodiName,
      facultyName: optString(body.facultyName ?? body.faculty_name) ?? existing?.facultyName ?? null,
      degreeLevel: String(body.degreeLevel ?? body.degree_level ?? existing?.degreeLevel ?? 'S1'),
      packageName,
      admissionYear: optInt(body.admissionYear ?? body.admission_year) ?? existing?.admissionYear ?? null,
      validFromSemester: optString(body.validFromSemester ?? body.valid_from_semester) ?? existing?.validFromSemester ?? null,
      validToSemester: optString(body.validToSemester ?? body.valid_to_semester) ?? existing?.validToSemester ?? null,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : (existing?.isActive ?? true),
      notes: optString(body.notes) ?? existing?.notes ?? null,
    };
  }

  normalizeComponent(
    body: Record<string, unknown>,
    existing?: TuitionComponentRecord,
  ): Omit<TuitionComponentRecord, 'id' | 'programId'> {
    const code = slugCode(String(body.code ?? existing?.code ?? ''), slugCode(String(body.name ?? ''), 'BIAYA'));
    const name = String(body.name ?? existing?.name ?? '').trim();
    if (!name) throw new BadRequestException('Nama komponen tagihan wajib diisi (mis. Uang Pembangunan).');
    const categoryRaw = String(body.category ?? existing?.category ?? 'LAINNYA').toUpperCase();
    const category = (COMPONENT_CATEGORIES as string[]).includes(categoryRaw)
      ? (categoryRaw as ComponentCategory)
      : 'LAINNYA';
    const chargeRaw = String(body.chargeType ?? body.charge_type ?? existing?.chargeType ?? 'PER_SEMESTER').toUpperCase();
    const chargeType: ChargeType = (['PER_SEMESTER', 'PER_SKS', 'ONE_TIME'] as string[]).includes(chargeRaw)
      ? (chargeRaw as ChargeType)
      : 'PER_SEMESTER';
    const amount = Math.max(0, Math.trunc(Number(body.amount ?? existing?.amount ?? 0) || 0));
    return {
      code,
      name,
      category,
      chargeType,
      amount,
      isMandatory: body.isMandatory !== undefined ? Boolean(body.isMandatory) : (existing?.isMandatory ?? true),
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : (existing?.isActive ?? true),
      minSemesterNo: optInt(body.minSemesterNo ?? body.min_semester_no) ?? existing?.minSemesterNo ?? null,
      maxSemesterNo: optInt(body.maxSemesterNo ?? body.max_semester_no) ?? existing?.maxSemesterNo ?? null,
      sortOrder: optInt(body.sortOrder ?? body.sort_order) ?? existing?.sortOrder ?? 0,
      notes: optString(body.notes) ?? existing?.notes ?? null,
    };
  }

  normalizeRule(
    body: Record<string, unknown>,
    programIdFallback: string | null,
    existing?: TuitionDiscountRuleRecord,
  ): Omit<TuitionDiscountRuleRecord, 'id'> {
    const code = slugCode(String(body.code ?? existing?.code ?? ''), slugCode(String(body.name ?? ''), 'DISKON'));
    const name = String(body.name ?? existing?.name ?? '').trim();
    if (!name) throw new BadRequestException('Nama aturan diskon wajib diisi.');
    const discountTypeRaw = String(body.discountType ?? body.discount_type ?? existing?.discountType ?? 'PERCENT').toUpperCase();
    const discountType: DiscountType = discountTypeRaw === 'FIXED' ? 'FIXED' : 'PERCENT';
    const appliedRaw = String(body.appliesToType ?? body.applies_to_type ?? existing?.appliesToType ?? 'ALL').toUpperCase();
    const appliesToType = (['ALL', 'CATEGORY', 'COMPONENT'] as string[]).includes(appliedRaw)
      ? (appliedRaw as TuitionDiscountRuleRecord['appliesToType'])
      : 'ALL';
    const condRaw = String(body.conditionType ?? body.condition_type ?? existing?.conditionType ?? 'MANUAL').toUpperCase();
    const conditionType: ConditionType = (['MANUAL', 'GPA_MIN', 'ADMISSION_PATH', 'UKT_GROUP', 'ADMISSION_YEAR'] as string[]).includes(condRaw)
      ? (condRaw as ConditionType)
      : 'MANUAL';
    let appliesToValue = optString(body.appliesToValue ?? body.applies_to_value) ?? existing?.appliesToValue ?? null;
    if (appliesToType === 'CATEGORY' && appliesToValue) appliesToValue = appliesToValue.toUpperCase();
    if (appliesToType === 'COMPONENT' && appliesToValue) appliesToValue = appliesToValue.toUpperCase();
    return {
      programId: body.programId !== undefined ? optString(body.programId) : (existing?.programId ?? programIdFallback),
      code,
      name,
      discountType,
      discountValue: Math.max(0, Number(body.discountValue ?? body.discount_value ?? existing?.discountValue ?? 0) || 0),
      appliesToType,
      appliesToValue: appliesToType === 'ALL' ? null : appliesToValue,
      conditionType,
      conditionValue: optString(body.conditionValue ?? body.condition_value) ?? existing?.conditionValue ?? null,
      minGpa: optNumber(body.minGpa ?? body.min_gpa) ?? existing?.minGpa ?? null,
      isStackable: body.isStackable !== undefined ? Boolean(body.isStackable) : (existing?.isStackable ?? false),
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : (existing?.isActive ?? true),
      validFromSemester: optString(body.validFromSemester ?? body.valid_from_semester) ?? existing?.validFromSemester ?? null,
      validToSemester: optString(body.validToSemester ?? body.valid_to_semester) ?? existing?.validToSemester ?? null,
      notes: optString(body.notes) ?? existing?.notes ?? null,
    };
  }

  // ---------- paket prodi ----------
  async listPrograms(): Promise<TuitionProgramRecord[]> {
    if (this.usePg()) return this.pgRepo!.listPrograms();
    return [...this.memPrograms];
  }

  async createProgram(body: Record<string, unknown>): Promise<TuitionProgramRecord> {
    const input = this.normalizeProgram(body);
    if (this.usePg()) return this.pgRepo!.createProgram(input);
    const existing = this.memPrograms.find(
      (p) => p.prodiCode === input.prodiCode && p.packageName === input.packageName,
    );
    if (existing) {
      Object.assign(existing, input);
      return existing;
    }
    const created: TuitionProgramRecord = { id: this.nextId('prog'), ...input };
    this.memPrograms.push(created);
    return created;
  }

  async updateProgram(id: string, body: Record<string, unknown>): Promise<TuitionProgramRecord> {
    if (this.usePg()) {
      const current = await this.pgRepo!.getProgram(id);
      if (!current) throw new NotFoundException(`Paket biaya ${id} tidak ditemukan`);
      return this.pgRepo!.updateProgram(id, this.normalizeProgram(body, current));
    }
    const target = this.memPrograms.find((p) => p.id === id);
    if (!target) throw new NotFoundException(`Paket biaya ${id} tidak ditemukan`);
    Object.assign(target, this.normalizeProgram(body, target));
    return target;
  }

  async deleteProgram(id: string): Promise<{ deleted: boolean }> {
    if (this.usePg()) {
      await this.pgRepo!.deleteProgram(id);
      return { deleted: true };
    }
    const idx = this.memPrograms.findIndex((p) => p.id === id);
    if (idx < 0) throw new NotFoundException(`Paket biaya ${id} tidak ditemukan`);
    this.memPrograms.splice(idx, 1);
    for (let i = this.memComponents.length - 1; i >= 0; i--) {
      if (this.memComponents[i].programId === id) this.memComponents.splice(i, 1);
    }
    for (let i = this.memRules.length - 1; i >= 0; i--) {
      if (this.memRules[i].programId === id) this.memRules.splice(i, 1);
    }
    return { deleted: true };
  }

  // ---------- komponen tagihan ----------
  async listComponents(programId: string): Promise<TuitionComponentRecord[]> {
    if (this.usePg()) return this.pgRepo!.listComponents(programId);
    return this.memComponents.filter((c) => c.programId === programId);
  }

  async createComponent(programId: string, body: Record<string, unknown>): Promise<TuitionComponentRecord> {
    const programs = await this.listPrograms();
    if (!programs.some((p) => p.id === programId)) {
      throw new NotFoundException(`Paket biaya ${programId} tidak ditemukan`);
    }
    const input = this.normalizeComponent(body);
    if (this.usePg()) return this.pgRepo!.createComponent(programId, input);
    const existing = this.memComponents.find((c) => c.programId === programId && c.code === input.code);
    if (existing) {
      Object.assign(existing, input);
      return existing;
    }
    const created: TuitionComponentRecord = { id: this.nextId('comp'), programId, ...input };
    this.memComponents.push(created);
    return created;
  }

  async updateComponent(id: string, body: Record<string, unknown>): Promise<TuitionComponentRecord> {
    if (this.usePg()) return this.pgRepo!.updateComponent(id, this.normalizeComponent(body));
    const target = this.memComponents.find((c) => c.id === id);
    if (!target) throw new NotFoundException(`Komponen ${id} tidak ditemukan`);
    Object.assign(target, this.normalizeComponent(body, target));
    return target;
  }

  async deleteComponent(id: string): Promise<{ deleted: boolean }> {
    if (this.usePg()) {
      await this.pgRepo!.deleteComponent(id);
      return { deleted: true };
    }
    const idx = this.memComponents.findIndex((c) => c.id === id);
    if (idx < 0) throw new NotFoundException(`Komponen ${id} tidak ditemukan`);
    this.memComponents.splice(idx, 1);
    return { deleted: true };
  }

  // ---------- aturan diskon ----------
  async listRules(programId?: string | null): Promise<TuitionDiscountRuleRecord[]> {
    if (this.usePg()) return this.pgRepo!.listRules(programId ?? undefined);
    return this.memRules.filter(
      (r) => !programId || r.programId === programId || r.programId === null,
    );
  }

  async createRule(body: Record<string, unknown>): Promise<TuitionDiscountRuleRecord> {
    const programId = optString(body.programId ?? body.program_id);
    const input = this.normalizeRule(body, programId);
    if (this.usePg()) return this.pgRepo!.createRule(input);
    if (input.programId && !this.memPrograms.some((p) => p.id === input.programId)) {
      throw new NotFoundException(`Paket biaya ${input.programId} tidak ditemukan`);
    }
    const created: TuitionDiscountRuleRecord = { id: this.nextId('disc'), ...input };
    this.memRules.push(created);
    return created;
  }

  async updateRule(id: string, body: Record<string, unknown>): Promise<TuitionDiscountRuleRecord> {
    if (this.usePg()) return this.pgRepo!.updateRule(id, this.normalizeRule(body, null));
    const target = this.memRules.find((r) => r.id === id || r.code === id);
    if (!target) throw new NotFoundException(`Aturan diskon ${id} tidak ditemukan`);
    Object.assign(target, this.normalizeRule(body, target.programId, target));
    return target;
  }

  async deleteRule(id: string): Promise<{ deleted: boolean }> {
    if (this.usePg()) {
      await this.pgRepo!.deleteRule(id);
      return { deleted: true };
    }
    const idx = this.memRules.findIndex((r) => r.id === id || r.code === id);
    if (idx < 0) throw new NotFoundException(`Aturan diskon ${id} tidak ditemukan`);
    this.memRules.splice(idx, 1);
    return { deleted: true };
  }

  // ---------- preview & tagihan ----------
  private validateContext(input: PreviewInput) {
    if (!input.semesterCode?.trim()) throw new BadRequestException('Kode semester wajib diisi (mis. 20261).');
    const semesterNo = Math.trunc(Number(input.semesterNo ?? 1));
    if (!Number.isFinite(semesterNo) || semesterNo < 1) {
      throw new BadRequestException('Semester ke- (1-14) wajib diisi dengan benar.');
    }
    return semesterNo;
  }

  private async resolveProgram(input: PreviewInput): Promise<TuitionProgramRecord> {
    if (input.programId) {
      const programs = await this.listPrograms();
      const found = programs.find((p) => p.id === input.programId);
      if (!found) throw new NotFoundException(`Paket biaya ${input.programId} tidak ditemukan`);
      if (!found.isActive) throw new BadRequestException(`Paket "${found.packageName}" sedang tidak aktif.`);
      return found;
    }
    if (input.prodiCode) {
      if (this.usePg()) {
        const found = await this.pgRepo!.resolveProgramForProdi(
          input.prodiCode,
          input.admissionYear ?? null,
          input.semesterCode,
        );
        if (found) return found;
      } else {
        const candidates = this.memPrograms.filter(
          (p) =>
            p.prodiCode === input.prodiCode &&
            p.isActive &&
            (p.admissionYear == null || input.admissionYear == null || p.admissionYear === input.admissionYear) &&
            (!p.validFromSemester || p.validFromSemester <= input.semesterCode) &&
            (!p.validToSemester || p.validToSemester >= input.semesterCode),
        );
        candidates.sort((a, b) => Number(b.admissionYear === input.admissionYear) - Number(a.admissionYear === input.admissionYear));
        if (candidates[0]) return candidates[0];
      }
      throw new BadRequestException(
        `Belum ada paket biaya aktif untuk prodi ${input.prodiCode}. Buat paketnya dulu di menu Biaya Kuliah Prodi.`,
      );
    }
    throw new BadRequestException('Pilih paket biaya (programId) atau kode prodi (prodiCode) terlebih dahulu.');
  }

  async preview(input: PreviewInput) {
    const semesterNo = this.validateContext(input);
    const program = await this.resolveProgram(input);
    const components = await this.listComponents(program.id);
    const rules = await this.listRules(program.id);
    const calc = calculateTuition({
      components,
      rules,
      context: {
        semesterCode: input.semesterCode,
        semesterNo,
        sksTaken: input.sksTaken ?? null,
        admissionYear: input.admissionYear ?? null,
        admissionPath: input.admissionPath ?? null,
        uktGroup: input.uktGroup ?? null,
        gpa: input.gpa ?? null,
      },
      selectedComponentCodes: input.selectedComponentCodes ?? [],
      manualDiscountRuleIds: input.manualDiscountRuleIds ?? [],
    });
    return { program, ...calc };
  }

  async createBill(input: CreateBillInput): Promise<TuitionBillRecord> {
    this.validateContext(input);
    const nim = String(input.nim ?? '').trim();
    const customerName = String(input.customerName ?? '').trim();
    if (!nim) throw new BadRequestException('NIM mahasiswa wajib diisi.');
    if (!customerName) throw new BadRequestException('Nama mahasiswa wajib diisi.');
    const program = await this.resolveProgram(input);
    const dueDays = Math.max(1, Math.trunc(Number(input.dueDays ?? 14) || 14));

    if (this.usePg()) {
      return this.pgRepo!.createBill({
        nim,
        customerName,
        program,
        semesterCode: input.semesterCode,
        semesterNo: Math.trunc(Number(input.semesterNo ?? 1)),
        admissionYear: input.admissionYear ?? null,
        sksTaken: Math.max(0, Math.trunc(Number(input.sksTaken ?? 0) || 0)),
        admissionPath: input.admissionPath ?? null,
        uktGroup: input.uktGroup ?? null,
        gpa: input.gpa ?? null,
        selectedComponentCodes: input.selectedComponentCodes ?? [],
        manualDiscountRuleIds: input.manualDiscountRuleIds ?? [],
        dueDays,
        notes: input.notes ?? null,
      });
    }

    const dup = this.memBills.some(
      (b) => b.nim === nim && b.semesterCode === input.semesterCode && b.status !== 'CANCELLED',
    );
    if (dup) {
      throw new BadRequestException(
        `Mahasiswa ${nim} sudah punya tagihan kuliah pada semester ${input.semesterCode}.`,
      );
    }
    const calc = calculateTuition({
      components: await this.listComponents(program.id),
      rules: await this.listRules(program.id),
      context: {
        semesterCode: input.semesterCode,
        semesterNo: Math.trunc(Number(input.semesterNo ?? 1)),
        sksTaken: input.sksTaken ?? null,
        admissionYear: input.admissionYear ?? null,
        admissionPath: input.admissionPath ?? null,
        uktGroup: input.uktGroup ?? null,
        gpa: input.gpa ?? null,
      },
      selectedComponentCodes: input.selectedComponentCodes ?? [],
      manualDiscountRuleIds: input.manualDiscountRuleIds ?? [],
    });
    const bill: TuitionBillRecord = {
      id: this.nextId('bill'),
      billNumber: `TB-${input.semesterCode}-${nim}`,
      invoiceNumber: `INV-${input.semesterCode}-${nim}`,
      nim,
      customerName,
      prodiCode: program.prodiCode,
      prodiName: program.prodiName,
      programId: program.id,
      programName: program.packageName,
      semesterCode: input.semesterCode,
      semesterNo: Math.trunc(Number(input.semesterNo ?? 1)),
      admissionYear: input.admissionYear ?? null,
      sksTaken: Math.max(0, Math.trunc(Number(input.sksTaken ?? 0) || 0)),
      admissionPath: input.admissionPath ?? null,
      uktGroup: input.uktGroup ?? null,
      gpa: input.gpa ?? null,
      grossAmount: calc.grossAmount,
      discountAmount: calc.discountAmount,
      netAmount: calc.netAmount,
      status: 'UNPAID',
      invoiceStatus: 'UNPAID',
      dueAtIso: new Date(Date.now() + dueDays * 86400_000).toISOString(),
      notes: input.notes ?? null,
      createdAtIso: new Date().toISOString(),
      lines: calc.lines,
      discounts: calc.discounts.map((d) => ({ ...d, id: this.nextId('bdisc') })),
    };
    this.memBills.unshift(bill);
    return bill;
  }

  async listBills(filter: { nim?: string; semesterCode?: string }): Promise<TuitionBillRecord[]> {
    if (this.usePg()) return this.pgRepo!.listBills(filter);
    return this.memBills.filter(
      (b) =>
        (!filter.nim || b.nim === filter.nim) &&
        (!filter.semesterCode || b.semesterCode === filter.semesterCode),
    );
  }

  async getBill(id: string): Promise<TuitionBillRecord> {
    if (this.usePg()) {
      const bill = await this.pgRepo!.getBill(id);
      if (!bill) throw new NotFoundException(`Tagihan kuliah ${id} tidak ditemukan`);
      return bill;
    }
    const bill = this.memBills.find(
      (b) => b.id === id || b.billNumber === id || b.invoiceNumber === id,
    );
    if (!bill) throw new NotFoundException(`Tagihan kuliah ${id} tidak ditemukan`);
    return bill;
  }

  async addManualDiscount(
    billId: string,
    ruleId: string,
    notes: string | null,
  ): Promise<TuitionBillRecord> {
    if (this.usePg()) return this.pgRepo!.addManualDiscount(billId, ruleId, notes);
    const bill = await this.getBill(billId);
    if (bill.status === 'PAID') throw new BadRequestException('Tagihan sudah lunas, diskon tidak bisa ditambahkan lagi.');
    const rule = this.memRules.find((r) => r.id === ruleId || r.code === ruleId);
    if (!rule || !rule.isActive) throw new BadRequestException('Aturan diskon tidak ditemukan atau tidak aktif.');
    if (bill.discounts.some((d) => d.ruleId === rule.id)) {
      throw new BadRequestException(`Diskon "${rule.name}" sudah diterapkan pada tagihan ini.`);
    }
    const baseAmount = discountBase(rule, bill.lines);
    let amount = discountAmountFor(rule, baseAmount);
    amount = Math.min(amount, Math.max(0, bill.grossAmount - bill.discountAmount));
    if (amount <= 0) {
      throw new BadRequestException(`Diskon "${rule.name}" tidak menghasilkan potongan (dasar hitungnya Rp0 pada tagihan ini).`);
    }
    const applied: TuitionAppliedDiscount = {
      id: this.nextId('bdisc'),
      ruleId: rule.id,
      ruleCode: rule.code,
      ruleName: rule.name,
      discountType: rule.discountType,
      discountValue: rule.discountValue,
      appliesToType: rule.appliesToType,
      appliesToValue: rule.appliesToValue,
      conditionType: rule.conditionType,
      baseAmount,
      amount,
    };
    bill.discounts.push(applied);
    bill.discountAmount += amount;
    bill.netAmount = Math.max(0, bill.grossAmount - bill.discountAmount);
    return bill;
  }

  async removeDiscount(billId: string, discountId: string): Promise<TuitionBillRecord> {
    if (this.usePg()) return this.pgRepo!.removeDiscount(billId, discountId);
    const bill = await this.getBill(billId);
    if (bill.status === 'PAID') throw new BadRequestException('Tagihan sudah lunas, diskon tidak bisa diubah lagi.');
    const idx = bill.discounts.findIndex((d) => d.id === discountId || d.ruleId === discountId);
    if (idx < 0) throw new NotFoundException('Potongan diskon tidak ditemukan pada tagihan ini.');
    bill.discountAmount = Math.max(0, bill.discountAmount - bill.discounts[idx].amount);
    bill.discounts.splice(idx, 1);
    bill.netAmount = Math.max(0, bill.grossAmount - bill.discountAmount);
    return bill;
  }

  async cancelBill(id: string): Promise<TuitionBillRecord> {
    if (this.usePg()) return this.pgRepo!.cancelBill(id);
    const bill = await this.getBill(id);
    if (bill.status === 'PAID') throw new BadRequestException('Tagihan lunas tidak bisa dibatalkan.');
    bill.status = 'CANCELLED';
    bill.invoiceStatus = 'CANCELLED';
    return bill;
  }
}
