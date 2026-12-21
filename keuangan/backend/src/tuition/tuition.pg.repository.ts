import { BadRequestException, Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import {
  TuitionAppliedDiscount,
  TuitionBillRecord,
  TuitionComponentRecord,
  TuitionDiscountRuleRecord,
  TuitionProgramRecord,
  calculateTuition,
  discountAmountFor,
  discountBase,
} from './tuition.helper';

type ProgramRow = {
  id: string;
  prodi_code: string;
  prodi_name: string;
  faculty_name: string | null;
  degree_level: string;
  package_name: string;
  admission_year: number | null;
  valid_from_semester: string | null;
  valid_to_semester: string | null;
  is_active: boolean;
  notes: string | null;
};

type ComponentRow = {
  id: string;
  program_id: string;
  code: string;
  name: string;
  category: TuitionComponentRecord['category'];
  charge_type: TuitionComponentRecord['chargeType'];
  amount: string;
  is_mandatory: boolean;
  is_active: boolean;
  min_semester_no: number | null;
  max_semester_no: number | null;
  sort_order: number;
  notes: string | null;
};

type RuleRow = {
  id: string;
  program_id: string | null;
  code: string;
  name: string;
  discount_type: TuitionDiscountRuleRecord['discountType'];
  discount_value: string;
  applies_to_type: TuitionDiscountRuleRecord['appliesToType'];
  applies_to_value: string | null;
  condition_type: TuitionDiscountRuleRecord['conditionType'];
  condition_value: string | null;
  min_gpa: string | null;
  is_stackable: boolean;
  is_active: boolean;
  valid_from_semester: string | null;
  valid_to_semester: string | null;
  notes: string | null;
};

type BillRow = {
  id: string;
  bill_number: string;
  invoice_number: string;
  nim: string;
  customer_name: string;
  prodi_code: string;
  prodi_name: string;
  program_id: string | null;
  program_name: string | null;
  semester_code: string;
  semester_no: number;
  admission_year: number | null;
  sks_taken: number;
  admission_path: string | null;
  ukt_group: number | null;
  gpa: string | null;
  gross_amount: string;
  discount_amount: string;
  net_amount: string;
  status: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CANCELLED';
  due_at: Date | null;
  notes: string | null;
  created_at: Date;
  invoice_status: string | null;
};

const mapProgram = (r: ProgramRow): TuitionProgramRecord => ({
  id: r.id,
  prodiCode: r.prodi_code,
  prodiName: r.prodi_name,
  facultyName: r.faculty_name,
  degreeLevel: r.degree_level,
  packageName: r.package_name,
  admissionYear: r.admission_year,
  validFromSemester: r.valid_from_semester,
  validToSemester: r.valid_to_semester,
  isActive: r.is_active,
  notes: r.notes,
});

const mapComponent = (r: ComponentRow): TuitionComponentRecord => ({
  id: r.id,
  programId: r.program_id,
  code: r.code,
  name: r.name,
  category: r.category,
  chargeType: r.charge_type,
  amount: Number(r.amount),
  isMandatory: r.is_mandatory,
  isActive: r.is_active,
  minSemesterNo: r.min_semester_no,
  maxSemesterNo: r.max_semester_no,
  sortOrder: r.sort_order,
  notes: r.notes,
});

const mapRule = (r: RuleRow): TuitionDiscountRuleRecord => ({
  id: r.id,
  programId: r.program_id,
  code: r.code,
  name: r.name,
  discountType: r.discount_type,
  discountValue: Number(r.discount_value),
  appliesToType: r.applies_to_type,
  appliesToValue: r.applies_to_value,
  conditionType: r.condition_type,
  conditionValue: r.condition_value,
  minGpa: r.min_gpa != null ? Number(r.min_gpa) : null,
  isStackable: r.is_stackable,
  isActive: r.is_active,
  validFromSemester: r.valid_from_semester,
  validToSemester: r.valid_to_semester,
  notes: r.notes,
});

@Injectable()
export class TuitionPgRepository implements OnModuleDestroy {
  private readonly pool: Pool | null;

  constructor() {
    const connectionString = process.env.KEUANGAN_DATABASE_URL;
    this.pool = connectionString ? new Pool({ connectionString }) : null;
  }

  isEnabled(): boolean {
    return this.pool !== null;
  }

  async onModuleDestroy() {
    if (this.pool) await this.pool.end();
  }

  private getPool(): Pool {
    if (!this.pool) throw new Error('KEUANGAN_DATABASE_URL belum dikonfigurasi');
    return this.pool;
  }

  async listPrograms(): Promise<TuitionProgramRecord[]> {
    const { rows } = await this.getPool().query<ProgramRow>(
      'SELECT * FROM finance.tuition_programs ORDER BY prodi_name, admission_year NULLS LAST, package_name',
    );
    return rows.map(mapProgram);
  }

  async createProgram(input: Omit<TuitionProgramRecord, 'id'>): Promise<TuitionProgramRecord> {
    const { rows } = await this.getPool().query<ProgramRow>(
      `INSERT INTO finance.tuition_programs
         (prodi_code, prodi_name, faculty_name, degree_level, package_name, admission_year,
          valid_from_semester, valid_to_semester, is_active, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (prodi_code, package_name) DO UPDATE SET
         prodi_name = EXCLUDED.prodi_name, faculty_name = EXCLUDED.faculty_name,
         degree_level = EXCLUDED.degree_level, admission_year = EXCLUDED.admission_year,
         valid_from_semester = EXCLUDED.valid_from_semester,
         valid_to_semester = EXCLUDED.valid_to_semester,
         is_active = EXCLUDED.is_active, notes = EXCLUDED.notes,
         updated_at = NOW()
       RETURNING *`,
      [
        input.prodiCode, input.prodiName, input.facultyName, input.degreeLevel, input.packageName,
        input.admissionYear, input.validFromSemester, input.validToSemester, input.isActive, input.notes,
      ],
    );
    return mapProgram(rows[0]);
  }

  async updateProgram(id: string, input: Partial<Omit<TuitionProgramRecord, 'id'>>): Promise<TuitionProgramRecord> {
    const current = await this.getProgram(id);
    if (!current) throw new NotFoundException(`Paket biaya ${id} tidak ditemukan`);
    const merged = { ...current, ...input };
    const { rows } = await this.getPool().query<ProgramRow>(
      `UPDATE finance.tuition_programs SET
         prodi_code=$2, prodi_name=$3, faculty_name=$4, degree_level=$5, package_name=$6,
         admission_year=$7, valid_from_semester=$8, valid_to_semester=$9, is_active=$10, notes=$11,
         updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [
        id, merged.prodiCode, merged.prodiName, merged.facultyName, merged.degreeLevel, merged.packageName,
        merged.admissionYear, merged.validFromSemester, merged.validToSemester, merged.isActive, merged.notes,
      ],
    );
    return mapProgram(rows[0]);
  }

  async deleteProgram(id: string): Promise<void> {
    const res = await this.getPool().query('DELETE FROM finance.tuition_programs WHERE id=$1', [id]);
    if (res.rowCount === 0) throw new NotFoundException(`Paket biaya ${id} tidak ditemukan`);
  }

  async getProgram(id: string): Promise<TuitionProgramRecord | null> {
    const { rows } = await this.getPool().query<ProgramRow>('SELECT * FROM finance.tuition_programs WHERE id=$1', [id]);
    return rows[0] ? mapProgram(rows[0]) : null;
  }

  async listComponents(programId: string): Promise<TuitionComponentRecord[]> {
    const { rows } = await this.getPool().query<ComponentRow>(
      'SELECT * FROM finance.tuition_components WHERE program_id=$1 ORDER BY sort_order, name',
      [programId],
    );
    return rows.map(mapComponent);
  }

  async createComponent(
    programId: string,
    input: Omit<TuitionComponentRecord, 'id' | 'programId'>,
  ): Promise<TuitionComponentRecord> {
    const { rows } = await this.getPool().query<ComponentRow>(
      `INSERT INTO finance.tuition_components
         (program_id, code, name, category, charge_type, amount, is_mandatory, is_active,
          min_semester_no, max_semester_no, sort_order, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       ON CONFLICT (program_id, code) DO UPDATE SET
         name=EXCLUDED.name, category=EXCLUDED.category, charge_type=EXCLUDED.charge_type,
         amount=EXCLUDED.amount, is_mandatory=EXCLUDED.is_mandatory, is_active=EXCLUDED.is_active,
         min_semester_no=EXCLUDED.min_semester_no, max_semester_no=EXCLUDED.max_semester_no,
         sort_order=EXCLUDED.sort_order, notes=EXCLUDED.notes, updated_at=NOW()
       RETURNING *`,
      [
        programId, input.code, input.name, input.category, input.chargeType, input.amount,
        input.isMandatory, input.isActive, input.minSemesterNo, input.maxSemesterNo,
        input.sortOrder, input.notes,
      ],
    );
    return mapComponent(rows[0]);
  }

  async updateComponent(id: string, input: Partial<TuitionComponentRecord>): Promise<TuitionComponentRecord> {
    const { rows } = await this.getPool().query<ComponentRow>('SELECT * FROM finance.tuition_components WHERE id=$1', [id]);
    if (!rows[0]) throw new NotFoundException(`Komponen ${id} tidak ditemukan`);
    const cur = mapComponent(rows[0]);
    const m = { ...cur, ...input, id: cur.id, programId: cur.programId };
    const updated = await this.getPool().query<ComponentRow>(
      `UPDATE finance.tuition_components SET code=$2, name=$3, category=$4, charge_type=$5, amount=$6,
         is_mandatory=$7, is_active=$8, min_semester_no=$9, max_semester_no=$10, sort_order=$11, notes=$12,
         updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [
        id, m.code, m.name, m.category, m.chargeType, m.amount, m.isMandatory, m.isActive,
        m.minSemesterNo, m.maxSemesterNo, m.sortOrder, m.notes,
      ],
    );
    return mapComponent(updated.rows[0]);
  }

  async deleteComponent(id: string): Promise<void> {
    const res = await this.getPool().query('DELETE FROM finance.tuition_components WHERE id=$1', [id]);
    if (res.rowCount === 0) throw new NotFoundException(`Komponen ${id} tidak ditemukan`);
  }

  async listRules(programId?: string | null): Promise<TuitionDiscountRuleRecord[]> {
    if (programId) {
      const { rows } = await this.getPool().query<RuleRow>(
        `SELECT * FROM finance.tuition_discount_rules
         WHERE program_id = $1 OR program_id IS NULL ORDER BY program_id NULLS LAST, code`,
        [programId],
      );
      return rows.map(mapRule);
    }
    const { rows } = await this.getPool().query<RuleRow>(
      'SELECT * FROM finance.tuition_discount_rules ORDER BY code',
    );
    return rows.map(mapRule);
  }

  async getRule(id: string): Promise<TuitionDiscountRuleRecord | null> {
    const { rows } = await this.getPool().query<RuleRow>(
      'SELECT * FROM finance.tuition_discount_rules WHERE id::text = $1 OR code = $1 LIMIT 1',
      [id],
    );
    return rows[0] ? mapRule(rows[0]) : null;
  }

  async createRule(input: Omit<TuitionDiscountRuleRecord, 'id'>): Promise<TuitionDiscountRuleRecord> {
    const { rows } = await this.getPool().query<RuleRow>(
      `INSERT INTO finance.tuition_discount_rules
         (program_id, code, name, discount_type, discount_value, applies_to_type, applies_to_value,
          condition_type, condition_value, min_gpa, is_stackable, is_active,
          valid_from_semester, valid_to_semester, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       RETURNING *`,
      [
        input.programId, input.code, input.name, input.discountType, input.discountValue,
        input.appliesToType, input.appliesToValue, input.conditionType, input.conditionValue,
        input.minGpa, input.isStackable, input.isActive, input.validFromSemester,
        input.validToSemester, input.notes,
      ],
    );
    return mapRule(rows[0]);
  }

  async updateRule(id: string, input: Partial<TuitionDiscountRuleRecord>): Promise<TuitionDiscountRuleRecord> {
    const current = await this.getRule(id);
    if (!current) throw new NotFoundException(`Aturan diskon ${id} tidak ditemukan`);
    const m = { ...current, ...input, id: current.id };
    const { rows } = await this.getPool().query<RuleRow>(
      `UPDATE finance.tuition_discount_rules SET program_id=$2, code=$3, name=$4, discount_type=$5,
         discount_value=$6, applies_to_type=$7, applies_to_value=$8, condition_type=$9,
         condition_value=$10, min_gpa=$11, is_stackable=$12, is_active=$13,
         valid_from_semester=$14, valid_to_semester=$15, notes=$16, updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [
        current.id, m.programId, m.code, m.name, m.discountType, m.discountValue, m.appliesToType,
        m.appliesToValue, m.conditionType, m.conditionValue, m.minGpa, m.isStackable, m.isActive,
        m.validFromSemester, m.validToSemester, m.notes,
      ],
    );
    return mapRule(rows[0]);
  }

  async deleteRule(id: string): Promise<void> {
    const res = await this.getPool().query('DELETE FROM finance.tuition_discount_rules WHERE id=$1', [id]);
    if (res.rowCount === 0) throw new NotFoundException(`Aturan diskon ${id} tidak ditemukan`);
  }

  async resolveProgramForProdi(prodiCode: string, admissionYear: number | null, semesterCode: string) {
    const { rows } = await this.getPool().query<ProgramRow>(
      `SELECT * FROM finance.tuition_programs
       WHERE prodi_code = $1 AND is_active = TRUE
         AND (admission_year IS NULL OR $2::int IS NULL OR admission_year = $2)
         AND (valid_from_semester IS NULL OR valid_from_semester <= $3)
         AND (valid_to_semester IS NULL OR valid_to_semester >= $3)
       ORDER BY (admission_year = $2) DESC NULLS LAST, valid_from_semester DESC NULLS LAST
       LIMIT 1`,
      [prodiCode, admissionYear, semesterCode],
    );
    return rows[0] ? mapProgram(rows[0]) : null;
  }

  async createBill(input: {
    nim: string;
    customerName: string;
    program: TuitionProgramRecord;
    semesterCode: string;
    semesterNo: number;
    admissionYear: number | null;
    sksTaken: number;
    admissionPath: string | null;
    uktGroup: number | null;
    gpa: number | null;
    selectedComponentCodes: string[];
    manualDiscountRuleIds: string[];
    dueDays: number;
    notes: string | null;
  }): Promise<TuitionBillRecord> {
    const components = await this.listComponents(input.program.id);
    const rules = await this.listRules(input.program.id);
    const calc = calculateTuition({
      components,
      rules,
      context: {
        semesterCode: input.semesterCode,
        semesterNo: input.semesterNo,
        sksTaken: input.sksTaken,
        admissionYear: input.admissionYear,
        admissionPath: input.admissionPath,
        uktGroup: input.uktGroup,
        gpa: input.gpa,
      },
      selectedComponentCodes: input.selectedComponentCodes,
      manualDiscountRuleIds: input.manualDiscountRuleIds,
    });

    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const dup = await client.query<{ id: string }>(
        `SELECT id FROM finance.tuition_bills
         WHERE nim=$1 AND semester_code=$2 AND status <> 'CANCELLED' LIMIT 1`,
        [input.nim, input.semesterCode],
      );
      if (dup.rows[0]) {
        throw new BadRequestException(
          `Mahasiswa ${input.nim} sudah punya tagihan kuliah pada semester ${input.semesterCode}. Hapus/batalkan tagihan lama dulu, atau gunakan semester lain.`,
        );
      }

      const billNumber = `TB-${input.semesterCode}-${input.nim}`;
      let invoiceNumber = `INV-${input.semesterCode}-${input.nim}`;
      const invCheck = await client.query<{ id: string }>(
        'SELECT id FROM finance.invoices WHERE invoice_number=$1 LIMIT 1',
        [invoiceNumber],
      );
      if (invCheck.rows[0]) invoiceNumber = `${invoiceNumber}-${Date.now().toString().slice(-6)}`;

      const dueAt = new Date(Date.now() + Math.max(1, input.dueDays) * 86400_000).toISOString();

      const billRes = await client.query<{ id: string }>(
        `INSERT INTO finance.tuition_bills
           (bill_number, invoice_number, nim, customer_name, prodi_code, prodi_name, program_id, program_name,
            semester_code, semester_no, admission_year, sks_taken, admission_path, ukt_group, gpa,
            gross_amount, discount_amount, net_amount, status, due_at, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,'UNPAID',$19,$20)
         RETURNING id`,
        [
          billNumber, invoiceNumber, input.nim, input.customerName, input.program.prodiCode,
          input.program.prodiName, input.program.id, input.program.packageName, input.semesterCode,
          input.semesterNo, input.admissionYear, input.sksTaken, input.admissionPath,
          input.uktGroup, input.gpa, calc.grossAmount, calc.discountAmount, calc.netAmount,
          dueAt, input.notes,
        ],
      );
      const billId = billRes.rows[0].id;

      for (const line of calc.lines) {
        await client.query(
          `INSERT INTO finance.tuition_bill_lines
             (bill_id, component_code, component_name, category, charge_type, qty, unit_amount, amount, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            billId, line.componentCode, line.componentName, line.category, line.chargeType,
            line.qty, line.unitAmount, line.amount, line.sortOrder,
          ],
        );
      }
      for (const d of calc.discounts) {
        await client.query(
          `INSERT INTO finance.tuition_bill_discounts
             (bill_id, rule_id, rule_code, rule_name, discount_type, discount_value,
              applies_to_type, applies_to_value, condition_type, base_amount, amount)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            billId, d.ruleId, d.ruleCode, d.ruleName, d.discountType, d.discountValue,
            d.appliesToType, d.appliesToValue, d.conditionType, d.baseAmount, d.amount,
          ],
        );
      }

      await client.query(
        `INSERT INTO finance.invoices
           (invoice_number, external_student_nim, customer_name, semester_code, invoice_kind,
            total_amount, paid_amount, status, due_at)
         VALUES ($1,$2,$3,$4,'UKT_SPP',$5,0,'UNPAID',$6::timestamptz)`,
        [invoiceNumber, input.nim, input.customerName, input.semesterCode, calc.netAmount, dueAt],
      );

      await client.query('COMMIT');
      const bill = await this.getBill(billId);
      if (!bill) throw new Error('Tagihan kuliah gagal dibuat');
      return bill;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async listBills(filter: { nim?: string; semesterCode?: string }): Promise<TuitionBillRecord[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (filter.nim) { params.push(filter.nim); where.push(`b.nim = $${params.length}`); }
    if (filter.semesterCode) { params.push(filter.semesterCode); where.push(`b.semester_code = $${params.length}`); }
    const { rows } = await this.getPool().query<BillRow>(
      `SELECT b.*, i.status AS invoice_status
       FROM finance.tuition_bills b
       LEFT JOIN finance.invoices i ON i.invoice_number = b.invoice_number
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY b.created_at DESC`,
      params,
    );
    const bills: TuitionBillRecord[] = [];
    for (const r of rows) bills.push(await this.mapBill(r));
    return bills;
  }

  async getBill(id: string): Promise<TuitionBillRecord | null> {
    const { rows } = await this.getPool().query<BillRow>(
      `SELECT b.*, i.status AS invoice_status
       FROM finance.tuition_bills b
       LEFT JOIN finance.invoices i ON i.invoice_number = b.invoice_number
       WHERE b.id::text = $1 OR b.bill_number = $1 OR b.invoice_number = $1
       LIMIT 1`,
      [id],
    );
    return rows[0] ? this.mapBill(rows[0]) : null;
  }

  private async mapBill(r: BillRow): Promise<TuitionBillRecord> {
    const linesRes = await this.getPool().query<{
      component_code: string; component_name: string; category: string; charge_type: string;
      qty: string; unit_amount: string; amount: string; sort_order: number;
    }>(
      'SELECT * FROM finance.tuition_bill_lines WHERE bill_id=$1 ORDER BY sort_order',
      [r.id],
    );
    const discRes = await this.getPool().query<{
      id: string; rule_id: string | null; rule_code: string; rule_name: string;
      discount_type: TuitionAppliedDiscount['discountType']; discount_value: string;
      applies_to_type: TuitionAppliedDiscount['appliesToType']; applies_to_value: string | null;
      condition_type: string | null; base_amount: string; amount: string;
    }>(
      'SELECT * FROM finance.tuition_bill_discounts WHERE bill_id=$1 ORDER BY created_at, id',
      [r.id],
    );
    const paid = r.invoice_status === 'PAID' || r.status === 'PAID';
    return {
      id: r.id,
      billNumber: r.bill_number,
      invoiceNumber: r.invoice_number,
      nim: r.nim,
      customerName: r.customer_name,
      prodiCode: r.prodi_code,
      prodiName: r.prodi_name,
      programId: r.program_id,
      programName: r.program_name,
      semesterCode: r.semester_code,
      semesterNo: r.semester_no,
      admissionYear: r.admission_year,
      sksTaken: r.sks_taken,
      admissionPath: r.admission_path,
      uktGroup: r.ukt_group,
      gpa: r.gpa != null ? Number(r.gpa) : null,
      grossAmount: Number(r.gross_amount),
      discountAmount: Number(r.discount_amount),
      netAmount: Number(r.net_amount),
      status: r.status === 'CANCELLED' ? 'CANCELLED' : paid ? 'PAID' : 'UNPAID',
      invoiceStatus: r.invoice_status,
      dueAtIso: r.due_at ? new Date(r.due_at).toISOString() : null,
      notes: r.notes,
      createdAtIso: new Date(r.created_at).toISOString(),
      lines: linesRes.rows.map((l) => ({
        componentCode: l.component_code,
        componentName: l.component_name,
        category: l.category,
        chargeType: l.charge_type,
        qty: Number(l.qty),
        unitAmount: Number(l.unit_amount),
        amount: Number(l.amount),
        sortOrder: l.sort_order,
      })),
      discounts: discRes.rows.map((d) => ({
        id: d.id,
        ruleId: d.rule_id,
        ruleCode: d.rule_code,
        ruleName: d.rule_name,
        discountType: d.discount_type,
        discountValue: Number(d.discount_value),
        appliesToType: d.applies_to_type,
        appliesToValue: d.applies_to_value,
        conditionType: (d.condition_type as TuitionAppliedDiscount['conditionType']) ?? null,
        baseAmount: Number(d.base_amount),
        amount: Number(d.amount),
      })),
    };
  }

  async addManualDiscount(billId: string, ruleId: string, notes: string | null): Promise<TuitionBillRecord> {
    const bill = await this.getBill(billId);
    if (!bill) throw new NotFoundException(`Tagihan kuliah ${billId} tidak ditemukan`);
    if (bill.status === 'PAID' || bill.invoiceStatus === 'PAID') {
      throw new BadRequestException('Tagihan sudah lunas, diskon tidak bisa ditambahkan lagi.');
    }
    if (bill.status === 'CANCELLED') throw new BadRequestException('Tagihan sudah dibatalkan.');
    const rule = await this.getRule(ruleId);
    if (!rule || !rule.isActive) throw new BadRequestException('Aturan diskon tidak ditemukan atau tidak aktif.');
    if (bill.discounts.some((d) => d.ruleId === rule.id)) {
      throw new BadRequestException(`Diskon "${rule.name}" sudah diterapkan pada tagihan ini.`);
    }
    const baseAmount = discountBase(
      rule,
      bill.lines.map((l) => ({ ...l })),
    );
    let amount = discountAmountFor(rule, baseAmount);
    const remaining = bill.grossAmount - bill.discountAmount;
    amount = Math.min(amount, Math.max(0, remaining));
    if (amount <= 0) {
      throw new BadRequestException(
        `Diskon "${rule.name}" tidak menghasilkan potongan (dasar hitungnya Rp0 pada tagihan ini).`,
      );
    }

    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `INSERT INTO finance.tuition_bill_discounts
           (bill_id, rule_id, rule_code, rule_name, discount_type, discount_value,
            applies_to_type, applies_to_value, condition_type, base_amount, amount, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          bill.id, rule.id, rule.code, rule.name, rule.discountType, rule.discountValue,
          rule.appliesToType, rule.appliesToValue, rule.conditionType, baseAmount, amount, notes,
        ],
      );
      const newDiscount = bill.discountAmount + amount;
      const newNet = Math.max(0, bill.grossAmount - newDiscount);
      await client.query(
        'UPDATE finance.tuition_bills SET discount_amount=$2, net_amount=$3 WHERE id=$1',
        [bill.id, newDiscount, newNet],
      );
      await client.query(
        `UPDATE finance.invoices SET total_amount=$2
         WHERE invoice_number=$1 AND status='UNPAID'`,
        [bill.invoiceNumber, newNet],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    const updated = await this.getBill(bill.id);
    return updated!;
  }

  async removeDiscount(billId: string, discountId: string): Promise<TuitionBillRecord> {
    const bill = await this.getBill(billId);
    if (!bill) throw new NotFoundException(`Tagihan kuliah ${billId} tidak ditemukan`);
    if (bill.invoiceStatus === 'PAID') {
      throw new BadRequestException('Tagihan sudah lunas, diskon tidak bisa diubah lagi.');
    }
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const del = await client.query(
        'DELETE FROM finance.tuition_bill_discounts WHERE bill_id=$1 AND id::text=$2 RETURNING amount',
        [bill.id, discountId],
      );
      if (del.rowCount === 0) throw new NotFoundException('Potongan diskon tidak ditemukan pada tagihan ini.');
      const removed = Number(del.rows[0].amount);
      const newDiscount = Math.max(0, bill.discountAmount - removed);
      const newNet = Math.max(0, bill.grossAmount - newDiscount);
      await client.query(
        'UPDATE finance.tuition_bills SET discount_amount=$2, net_amount=$3 WHERE id=$1',
        [bill.id, newDiscount, newNet],
      );
      await client.query(
        `UPDATE finance.invoices SET total_amount=$2 WHERE invoice_number=$1 AND status='UNPAID'`,
        [bill.invoiceNumber, newNet],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    const updated = await this.getBill(bill.id);
    return updated!;
  }

  async cancelBill(id: string): Promise<TuitionBillRecord> {
    const bill = await this.getBill(id);
    if (!bill) throw new NotFoundException(`Tagihan kuliah ${id} tidak ditemukan`);
    if (bill.invoiceStatus === 'PAID') throw new BadRequestException('Tagihan lunas tidak bisa dibatalkan.');
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE finance.tuition_bills SET status='CANCELLED' WHERE id=$1`,
        [bill.id],
      );
      await client.query(
        `UPDATE finance.invoices SET status='CANCELLED' WHERE invoice_number=$1 AND status='UNPAID'`,
        [bill.invoiceNumber],
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    const updated = await this.getBill(bill.id);
    return updated!;
  }
}
