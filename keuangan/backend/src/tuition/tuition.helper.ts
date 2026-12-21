// Mesin hitung biaya kuliah per prodi (murni, mudah diuji tanpa database).
// Komponen tagihan fleksibel per paket prodi; diskon bisa otomatis
// (IPK / jalur masuk / kelompok UKT / angkatan) atau manual per mahasiswa.

export type ComponentCategory =
  | 'UKT'
  | 'PEMBANGUNAN'
  | 'PRAKTIKUM'
  | 'UJIAN'
  | 'LAYANAN'
  | 'WISUDA'
  | 'LAINNYA';

export type ChargeType = 'PER_SEMESTER' | 'PER_SKS' | 'ONE_TIME';
export type DiscountType = 'PERCENT' | 'FIXED';
export type AppliesToType = 'ALL' | 'CATEGORY' | 'COMPONENT';
export type ConditionType = 'MANUAL' | 'GPA_MIN' | 'ADMISSION_PATH' | 'UKT_GROUP' | 'ADMISSION_YEAR';

export interface TuitionProgramRecord {
  id: string;
  prodiCode: string;
  prodiName: string;
  facultyName: string | null;
  degreeLevel: string;
  packageName: string;
  admissionYear: number | null;
  validFromSemester: string | null;
  validToSemester: string | null;
  isActive: boolean;
  notes: string | null;
}

export interface TuitionComponentRecord {
  id: string;
  programId: string;
  code: string;
  name: string;
  category: ComponentCategory;
  chargeType: ChargeType;
  amount: number;
  isMandatory: boolean;
  isActive: boolean;
  minSemesterNo: number | null;
  maxSemesterNo: number | null;
  sortOrder: number;
  notes: string | null;
}

export interface TuitionDiscountRuleRecord {
  id: string;
  programId: string | null;
  code: string;
  name: string;
  discountType: DiscountType;
  discountValue: number;
  appliesToType: AppliesToType;
  appliesToValue: string | null;
  conditionType: ConditionType;
  conditionValue: string | null;
  minGpa: number | null;
  isStackable: boolean;
  isActive: boolean;
  validFromSemester: string | null;
  validToSemester: string | null;
  notes: string | null;
}

export interface TuitionBillLine {
  componentCode: string;
  componentName: string;
  category: string;
  chargeType: string;
  qty: number;
  unitAmount: number;
  amount: number;
  sortOrder: number;
}

export interface TuitionAppliedDiscount {
  id?: string;
  ruleId: string | null;
  ruleCode: string;
  ruleName: string;
  discountType: DiscountType;
  discountValue: number;
  appliesToType: AppliesToType;
  appliesToValue: string | null;
  conditionType: ConditionType | null;
  baseAmount: number;
  amount: number;
}

export interface TuitionBillRecord {
  id: string;
  billNumber: string;
  invoiceNumber: string;
  nim: string;
  customerName: string;
  prodiCode: string;
  prodiName: string;
  programId: string | null;
  programName: string | null;
  semesterCode: string;
  semesterNo: number;
  admissionYear: number | null;
  sksTaken: number;
  admissionPath: string | null;
  uktGroup: number | null;
  gpa: number | null;
  grossAmount: number;
  discountAmount: number;
  netAmount: number;
  status: 'UNPAID' | 'PAID' | 'CANCELLED';
  invoiceStatus: string | null;
  dueAtIso: string | null;
  notes: string | null;
  createdAtIso: string;
  lines: TuitionBillLine[];
  discounts: TuitionAppliedDiscount[];
}

export interface BillContext {
  semesterCode: string;
  semesterNo: number;
  sksTaken?: number | null;
  admissionYear?: number | null;
  admissionPath?: string | null;
  uktGroup?: number | null;
  gpa?: number | null;
}

export interface TuitionCalculation {
  lines: TuitionBillLine[];
  grossAmount: number;
  discounts: TuitionAppliedDiscount[];
  discountAmount: number;
  netAmount: number;
}

export const COMPONENT_CATEGORIES: ComponentCategory[] = [
  'UKT',
  'PEMBANGUNAN',
  'PRAKTIKUM',
  'UJIAN',
  'LAYANAN',
  'WISUDA',
  'LAINNYA',
];

export const CATEGORY_LABEL: Record<ComponentCategory, string> = {
  UKT: 'UKT / SPP',
  PEMBANGUNAN: 'Uang Pembangunan',
  PRAKTIKUM: 'Praktikum',
  UJIAN: 'Ujian',
  LAYANAN: 'Layanan / Kemahasiswaan',
  WISUDA: 'Wisuda',
  LAINNYA: 'Lainnya',
};

export function componentApplies(
  component: TuitionComponentRecord,
  ctx: BillContext,
  selectedOptionalCodes: Set<string>,
): boolean {
  if (!component.isActive) return false;
  if (component.minSemesterNo != null && ctx.semesterNo < component.minSemesterNo) return false;
  if (component.maxSemesterNo != null && ctx.semesterNo > component.maxSemesterNo) return false;
  if (component.chargeType === 'ONE_TIME' && ctx.semesterNo !== 1) return false;
  if (!component.isMandatory && !selectedOptionalCodes.has(component.code)) return false;
  return true;
}

export function buildLines(
  components: TuitionComponentRecord[],
  ctx: BillContext,
  selectedOptionalCodes: string[] = [],
): TuitionBillLine[] {
  const selected = new Set(selectedOptionalCodes.map((c) => c.toUpperCase()));
  const sks = Math.max(0, Number(ctx.sksTaken ?? 0) || 0);
  return [...components]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .filter((c) => componentApplies(c, ctx, selected))
    .map((c) => {
      const qty = c.chargeType === 'PER_SKS' ? sks : 1;
      return {
        componentCode: c.code,
        componentName: c.name,
        category: c.category,
        chargeType: c.chargeType,
        qty,
        unitAmount: c.amount,
        amount: c.amount * qty,
        sortOrder: c.sortOrder,
      };
    })
    .filter((l) => l.amount > 0 || l.qty > 0);
}

export function discountBase(rule: TuitionDiscountRuleRecord, lines: TuitionBillLine[]): number {
  if (rule.appliesToType === 'CATEGORY') {
    return lines
      .filter((l) => l.category === rule.appliesToValue)
      .reduce((acc, l) => acc + l.amount, 0);
  }
  if (rule.appliesToType === 'COMPONENT') {
    return lines
      .filter((l) => l.componentCode === rule.appliesToValue)
      .reduce((acc, l) => acc + l.amount, 0);
  }
  return lines.reduce((acc, l) => acc + l.amount, 0);
}

export function discountAmountFor(rule: TuitionDiscountRuleRecord, baseAmount: number): number {
  if (baseAmount <= 0) return 0;
  if (rule.discountType === 'PERCENT') {
    return Math.round((baseAmount * Number(rule.discountValue)) / 100);
  }
  return Math.min(Math.round(Number(rule.discountValue)), baseAmount);
}

export function ruleMatches(
  rule: TuitionDiscountRuleRecord,
  ctx: BillContext,
  manualRuleIds: Set<string>,
): boolean {
  if (!rule.isActive) return false;
  if (rule.validFromSemester && ctx.semesterCode < rule.validFromSemester) return false;
  if (rule.validToSemester && ctx.semesterCode > rule.validToSemester) return false;
  switch (rule.conditionType) {
    case 'MANUAL':
      return manualRuleIds.has(rule.id) || manualRuleIds.has(rule.code.toUpperCase());
    case 'GPA_MIN':
      return ctx.gpa != null && rule.minGpa != null && Number(ctx.gpa) >= Number(rule.minGpa);
    case 'ADMISSION_PATH':
      return (
        !!ctx.admissionPath &&
        !!rule.conditionValue &&
        ctx.admissionPath.trim().toUpperCase() === rule.conditionValue.trim().toUpperCase()
      );
    case 'UKT_GROUP':
      return ctx.uktGroup != null && rule.conditionValue != null && String(ctx.uktGroup) === String(rule.conditionValue);
    case 'ADMISSION_YEAR':
      return ctx.admissionYear != null && rule.conditionValue != null && String(ctx.admissionYear) === String(rule.conditionValue);
    default:
      return false;
  }
}

export function evaluateDiscounts(
  rules: TuitionDiscountRuleRecord[],
  lines: TuitionBillLine[],
  ctx: BillContext,
  manualDiscountRuleIds: string[] = [],
): TuitionAppliedDiscount[] {
  const gross = lines.reduce((acc, l) => acc + l.amount, 0);
  const manualIds = new Set(manualDiscountRuleIds.map((v) => String(v)));
  const manualCodes = new Set(
    manualDiscountRuleIds.map((v) => String(v).toUpperCase()),
  );
  const manualSet = new Set<string>([...manualIds, ...manualCodes]);

  const candidates = rules
    .filter((r) => ruleMatches(r, ctx, manualSet))
    .map((rule) => {
      const baseAmount = discountBase(rule, lines);
      return { rule, baseAmount, amount: discountAmountFor(rule, baseAmount) };
    })
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const applied: TuitionAppliedDiscount[] = [];
  let usedNonStackable = false;
  let total = 0;

  for (const cand of candidates) {
    if (!cand.rule.isStackable && usedNonStackable) continue;
    const remaining = gross - total;
    if (remaining <= 0) break;
    const amount = Math.min(cand.amount, remaining);
    if (amount <= 0) continue;
    applied.push({
      ruleId: cand.rule.id,
      ruleCode: cand.rule.code,
      ruleName: cand.rule.name,
      discountType: cand.rule.discountType,
      discountValue: Number(cand.rule.discountValue),
      appliesToType: cand.rule.appliesToType,
      appliesToValue: cand.rule.appliesToValue,
      conditionType: cand.rule.conditionType,
      baseAmount: cand.baseAmount,
      amount,
    });
    total += amount;
    if (!cand.rule.isStackable) usedNonStackable = true;
  }
  return applied;
}

export function calculateTuition(input: {
  components: TuitionComponentRecord[];
  rules: TuitionDiscountRuleRecord[];
  context: BillContext;
  selectedComponentCodes?: string[];
  manualDiscountRuleIds?: string[];
}): TuitionCalculation {
  const lines = buildLines(input.components, input.context, input.selectedComponentCodes ?? []);
  const grossAmount = lines.reduce((acc, l) => acc + l.amount, 0);
  const discounts = evaluateDiscounts(input.rules, lines, input.context, input.manualDiscountRuleIds ?? []);
  const discountAmount = discounts.reduce((acc, d) => acc + d.amount, 0);
  return {
    lines,
    grossAmount,
    discounts,
    discountAmount,
    netAmount: Math.max(0, grossAmount - discountAmount),
  };
}
