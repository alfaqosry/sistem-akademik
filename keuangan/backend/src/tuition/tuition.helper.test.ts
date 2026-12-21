import test from 'node:test';
import assert from 'node:assert/strict';
import { TuitionService } from './tuition.service';
import {
  TuitionComponentRecord,
  TuitionDiscountRuleRecord,
  calculateTuition,
} from './tuition.helper';

const component = (
  partial: Partial<TuitionComponentRecord>,
): TuitionComponentRecord => ({
  id: `c-${partial.code}`,
  programId: 'prog-ti',
  code: 'UKT',
  name: 'UKT',
  category: 'UKT',
  chargeType: 'PER_SEMESTER',
  amount: 4500000,
  isMandatory: true,
  isActive: true,
  minSemesterNo: null,
  maxSemesterNo: null,
  sortOrder: 1,
  notes: null,
  ...partial,
});

const rule = (partial: Partial<TuitionDiscountRuleRecord>): TuitionDiscountRuleRecord => ({
  id: `r-${partial.code}`,
  programId: 'prog-ti',
  code: 'X',
  name: 'Diskon X',
  discountType: 'PERCENT',
  discountValue: 10,
  appliesToType: 'ALL',
  appliesToValue: null,
  conditionType: 'MANUAL',
  conditionValue: null,
  minGpa: null,
  isStackable: false,
  isActive: true,
  validFromSemester: null,
  validToSemester: null,
  notes: null,
  ...partial,
});

const TI_COMPONENTS: TuitionComponentRecord[] = [
  component({ code: 'UKT', name: 'Uang Kuliah Tunggal (UKT)', category: 'UKT', chargeType: 'PER_SEMESTER', amount: 4500000, sortOrder: 1 }),
  component({ code: 'PEMBANGUNAN', name: 'Uang Pembangunan', category: 'PEMBANGUNAN', chargeType: 'ONE_TIME', amount: 2500000, sortOrder: 2 }),
  component({ code: 'PRAKTIKUM', name: 'Biaya Praktikum', category: 'PRAKTIKUM', chargeType: 'PER_SEMESTER', amount: 750000, minSemesterNo: 3, sortOrder: 3 }),
  component({ code: 'UJIAN', name: 'Biaya Ujian (UTS/UAS)', category: 'UJIAN', chargeType: 'PER_SEMESTER', amount: 300000, sortOrder: 4 }),
  component({ code: 'KEMAHASISWAAN', name: 'Iuran Kemahasiswaan', category: 'LAYANAN', chargeType: 'PER_SEMESTER', amount: 150000, isMandatory: false, sortOrder: 5 }),
  component({ code: 'LAB', name: 'Sewa Lab per SKS', category: 'LAYANAN', chargeType: 'PER_SKS', amount: 50000, isMandatory: false, sortOrder: 6 }),
];

const PRESTASI = rule({
  id: 'r-prestasi',
  code: 'PRESTASI_IPK',
  name: 'Diskon Prestasi IPK',
  discountValue: 25,
  appliesToType: 'CATEGORY',
  appliesToValue: 'UKT',
  conditionType: 'GPA_MIN',
  minGpa: 3.5,
  isStackable: false,
});
const SNBT = rule({
  id: 'r-snbt',
  code: 'JALUR_SNBT',
  name: 'Diskon SNBT',
  discountValue: 10,
  appliesToType: 'ALL',
  conditionType: 'ADMISSION_PATH',
  conditionValue: 'SNBT',
  isStackable: true,
});
const MANUAL50 = rule({
  id: 'r-manual50',
  code: 'KHUSUS',
  name: 'Potongan Khusus Manual',
  discountValue: 50,
  appliesToType: 'CATEGORY',
  appliesToValue: 'UKT',
  conditionType: 'MANUAL',
  isStackable: false,
});

test('komponen fleksibel: uang pembangunan hanya semester 1, praktikum mulai semester 3, komponen opsional hanya jika dipilih, per-SKS dikali SKS', () => {
  const sem1 = calculateTuition({
    components: TI_COMPONENTS,
    rules: [],
    context: { semesterCode: '20261', semesterNo: 1, sksTaken: 20 },
  });
  assert.deepEqual(
    sem1.lines.map((l) => l.componentCode),
    ['UKT', 'PEMBANGUNAN', 'UJIAN'],
  );
  assert.equal(sem1.grossAmount, 4500000 + 2500000 + 300000);

  const sem3 = calculateTuition({
    components: TI_COMPONENTS,
    rules: [],
    context: { semesterCode: '20262', semesterNo: 3, sksTaken: 18 },
    selectedComponentCodes: ['KEMAHASISWAAN', 'LAB'],
  });
  assert.deepEqual(
    sem3.lines.map((l) => l.componentCode),
    ['UKT', 'PRAKTIKUM', 'UJIAN', 'KEMAHASISWAAN', 'LAB'],
  );
  const lab = sem3.lines.find((l) => l.componentCode === 'LAB')!;
  assert.equal(lab.qty, 18);
  assert.equal(lab.amount, 50000 * 18);
  assert.equal(sem3.grossAmount, 4500000 + 750000 + 300000 + 150000 + 900000);
});

test('diskon otomatis IPK + jalur masuk, dan diskon manual non-stackable terbesar menang', () => {
  const ctx = {
    semesterCode: '20262',
    semesterNo: 3,
    sksTaken: 20,
    gpa: 3.8,
    admissionPath: 'SNBT',
  };
  // Bruto semester 3 tanpa komponen opsional: UKT + Praktikum + Ujian = 5.550.000
  const auto = calculateTuition({
    components: TI_COMPONENTS,
    rules: [PRESTASI, SNBT, MANUAL50],
    context: ctx,
  });
  // Prestasi 25% UKT = 1.125.000; SNBT 10% semua = 555.000 (stackable)
  assert.equal(auto.discountAmount, 1125000 + 555000);
  assert.equal(auto.netAmount, 5550000 - 1680000);

  const withManual = calculateTuition({
    components: TI_COMPONENTS,
    rules: [PRESTASI, SNBT, MANUAL50],
    context: ctx,
    manualDiscountRuleIds: ['r-manual50'],
  });
  // Manual 50% UKT (2.250.000, non-stackable) mengalahkan Prestasi 25%;
  // SNBT yang stackable tetap ditambahkan.
  assert.deepEqual(
    withManual.discounts.map((d) => d.ruleCode).sort(),
    ['JALUR_SNBT', 'KHUSUS'],
  );
  assert.equal(withManual.discountAmount, 2250000 + 555000);
  assert.equal(withManual.netAmount, 5550000 - 2805000);
});

test('diskon nominal tetap dibatasi dasar hitungnya dan total tidak melebihi bruto', () => {
  const fixed = rule({
    id: 'r-fixed',
    code: 'POTONGAN_TETAP',
    name: 'Potongan tetap',
    discountType: 'FIXED',
    discountValue: 999999999,
    appliesToType: 'COMPONENT',
    appliesToValue: 'UJIAN',
    conditionType: 'MANUAL',
    isStackable: true,
  });
  const result = calculateTuition({
    components: TI_COMPONENTS,
    rules: [fixed],
    context: { semesterCode: '20261', semesterNo: 2 },
    manualDiscountRuleIds: ['r-fixed'],
  });
  assert.equal(result.discountAmount, 300000); // hanya sebesar komponen UJIAN
  assert.ok(result.netAmount >= 0);
});

test('service in-memory: buat paket + komponen + diskon, terbitkan tagihan, tolak duplikat, tambah & cabut diskon manual', async () => {
  const service = new TuitionService();
  const program = await service.createProgram({
    prodiCode: '55201',
    prodiName: 'Teknik Informatika',
    packageName: 'TI Angkatan 2026',
    admissionYear: 2026,
    validFromSemester: '20261',
  });
  await service.createComponent(program.id, {
    code: 'UKT',
    name: 'Uang Kuliah Tunggal (UKT)',
    category: 'UKT',
    chargeType: 'PER_SEMESTER',
    amount: 4500000,
  });
  await service.createComponent(program.id, {
    code: 'UJIAN',
    name: 'Biaya Ujian',
    category: 'UJIAN',
    chargeType: 'PER_SEMESTER',
    amount: 300000,
  });
  const manual = await service.createRule({
    programId: program.id,
    code: 'KHUSUS',
    name: 'Potongan Khusus',
    discountType: 'PERCENT',
    discountValue: 50,
    appliesToType: 'CATEGORY',
    appliesToValue: 'UKT',
    conditionType: 'MANUAL',
  });

  const preview = await service.preview({
    programId: program.id,
    semesterCode: '20261',
    semesterNo: 1,
  });
  assert.equal(preview.grossAmount, 4800000);
  assert.equal(preview.netAmount, 4800000);

  const bill = await service.createBill({
    programId: program.id,
    nim: '2026101001',
    customerName: 'Siti Aminah',
    semesterCode: '20261',
    semesterNo: 1,
  });
  assert.equal(bill.netAmount, 4800000);
  assert.equal(bill.invoiceNumber, 'INV-20261-2026101001');

  await assert.rejects(
    () =>
      service.createBill({
        programId: program.id,
        nim: '2026101001',
        customerName: 'Siti Aminah',
        semesterCode: '20261',
        semesterNo: 1,
      }),
    /sudah punya tagihan/,
  );

  const discounted = await service.addManualDiscount(bill.id, manual.id, 'Beasiswa khusus');
  assert.equal(discounted.discountAmount, 2250000);
  assert.equal(discounted.netAmount, 4800000 - 2250000);

  await assert.rejects(
    () => service.addManualDiscount(bill.id, manual.id, null),
    /sudah diterapkan/,
  );

  const restored = await service.removeDiscount(bill.id, discounted.discounts[0].id!);
  assert.equal(restored.discountAmount, 0);
  assert.equal(restored.netAmount, 4800000);
});
