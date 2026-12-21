import test from 'node:test';
import assert from 'node:assert/strict';
import { BriPaymentAdapter } from '../adapters/bri-payment.adapter';
import { FinanceService } from './finance.service';

test('keuangan mandiri: BRIVA MOCK idempotent, dispensasi membuka KRS, dan pencairan honorarium tercatat', async () => {
  const service = new FinanceService(new BriPaymentAdapter());

  // 1. Belum lunas
  const before = await service.checkClearance('2026101001', '20261');
  assert.equal(before.isCleared, false);

  // 2. Buat tagihan baru & uji dispensasi
  await service.createInvoice({
    invoiceNumber: 'INV-20261-0002',
    nim: '2026101002',
    customerName: 'Andi Wijaya',
    semesterCode: '20261',
    invoiceKind: 'UKT_SPP',
    amount: 4500000,
  });
  await service.issueDispensation({
    invoiceNumber: 'INV-20261-0002',
    approvedBy: 'bauk-admin-01',
    reason: 'Cicilan tahap 1 disetujui',
    allowKrs: true,
    validUntil: '2099-12-31',
  });
  const dispensed = await service.checkClearance('2026101002', '20261', new Date('2026-12-14'));
  assert.equal(dispensed.isCleared, true);
  assert.equal(dispensed.reason, 'DISPENSASI_AKTIF');

  // 3. Pelunasan BRIVA MOCK & uji idempotency
  const va = await service.createBriva('INV-20261-0001');
  assert.match(va.gatewayResponse.virtualAccountNo, /^88088/);

  const pay1 = await service.simulateMockPayment('INV-20261-0001', 'idem-keu-01');
  assert.equal(pay1.idempotentReplay, false);
  assert.equal(pay1.invoice.status, 'PAID');

  const pay2 = await service.simulateMockPayment('INV-20261-0001', 'idem-keu-01');
  assert.equal(pay2.idempotentReplay, true);

  const after = await service.checkClearance('2026101001', '20261');
  assert.equal(after.isCleared, true);
  assert.equal(after.reason, 'LUNAS');

  // 4. Terima & cairkan pengajuan honorarium dari manajemen-pegawai
  const honor = await service.recordHonorPayoutRequest({
    employeeId: 'emp-budi-001',
    employeeName: 'Dr. Budi Santoso, M.Kom.',
    semesterCode: '20261',
    totalAmount: 3500000,
  });
  assert.equal(honor.status, 'PENDING');
  const paidHonor = await service.markHonorPayoutPaid(honor.id);
  assert.equal(paidHonor.status, 'PAID');
});
