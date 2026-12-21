import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { HrisService } from './hris.service';
import { KeuanganRestClient } from '../integrations/keuangan-rest.client';

test('satu dosen dapat memiliki banyak jabatan aktif, jabatan kedaluwarsa gugur, dan pengajuan honor terkirim ke REST API keuangan', async () => {
  const service = new HrisService();

  const initial = await service.getEmployeeRoles('emp-budi-001', new Date('2026-12-14'));
  assert.equal(initial.activePositions.length, 2);
  assert.deepEqual(
    initial.activePositions.map((p) => p.roleCode),
    ['DOSEN', 'KAPRODI'],
  );

  await service.assignPosition('emp-budi-001', {
    positionCode: 'JAB_TIM_PMB',
    positionName: 'Panitia PMB',
    roleCode: 'PANITIA_PMB',
    skNumber: 'SK/REK/099/2025',
    scopeType: 'UNIVERSITAS',
    scopeUnitId: null,
    scopeUnitName: 'Universitas',
    startDate: '2025-01-01',
    endDate: '2025-12-31',
  });

  const stillTwo = await service.getEmployeeRoles('emp-budi-001', new Date('2026-12-14'));
  assert.equal(stillTwo.activePositions.length, 2);

  // Tambah pegawai baru + nonaktifkan jabatan
  const created = await service.createEmployee({
    externalCode: 'emp-sari-002',
    nik: '3201020202900002',
    nidnOrNip: '0402029001',
    fullNameWithTitles: 'Sari Wulandari, M.T.',
    email: 'sari@kampus.ac.id',
    employeeKind: 'DOSEN',
    homebaseUnitCode: 'prodi-ti',
  });
  assert.equal(created.employmentStatus, 'AKTIF');

  // Uji kirim pengajuan honorarium mengajar ke REST API aplikasi keuangan
  const receivedRequests: unknown[] = [];
  const keuanganServer = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/api/v1/payrolls/honor-request') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        receivedRequests.push(JSON.parse(body));
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'PENDING' }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => keuanganServer.listen(0, '127.0.0.1', resolve));
  const port = (keuanganServer.address() as AddressInfo).port;

  try {
    const client = new KeuanganRestClient(`http://127.0.0.1:${port}/api/v1`, 'test-key');
    const ok = await client.submitHonorRequest({
      employeeId: initial.employeeId,
      employeeName: initial.fullNameWithTitles,
      semesterCode: '20261',
      totalAmount: 3500000,
    });
    assert.equal(ok, true);
    assert.equal(receivedRequests.length, 1);
  } finally {
    await new Promise<void>((resolve, reject) =>
      keuanganServer.close((err) => (err ? reject(err) : resolve())),
    );
  }
});

test('manajemen profil lengkap pegawai, tupoksi SK jabatan, dan arsip berkas (foto, KTP, NPWP, ijazah)', async () => {
  const service = new HrisService();

  const updated = await service.updateEmployeeProfile('emp-budi-001', {
    npwp: '09.254.294.3-424.000',
    serdosNumber: 'SERDOS-2024-999',
    bpjsKesehatan: '0001234567890',
    bankName: 'BNI',
    bankAccountNumber: '1234567890',
  });
  assert.equal(updated.npwp, '09.254.294.3-424.000');
  assert.equal(updated.serdosNumber, 'SERDOS-2024-999');

  const tupoksiUpdated = await service.updateAssignmentTupoksi('emp-budi-001', 'assign-2', {
    tupoksi: ['Mengesahkan KRS Prodi', 'Menyusun Jadwal Kuliah Semester'],
    signerName: 'Prof. Dr. Rektor Contoh',
  });
  const kaprodi = tupoksiUpdated.activePositions.find((p) => p.assignmentId === 'assign-2');
  assert.equal(kaprodi?.tupoksi?.length, 2);
  assert.equal(kaprodi?.signerName, 'Prof. Dr. Rektor Contoh');

  const photoUpload = await service.uploadEmployeeDocument('emp-budi-001', {
    docType: 'PAS_FOTO',
    title: 'Pas Foto Resmi 4x6',
    fileName: 'foto-budi.png',
    contentType: 'image/png',
    contentBase64: Buffer.from('fake-png-bytes').toString('base64'),
  });
  assert.equal(photoUpload.document.docType, 'PAS_FOTO');

  const ijazahUpload = await service.uploadEmployeeDocument('emp-budi-001', {
    docType: 'IJAZAH_S3',
    title: 'Ijazah S3 Ilmu Komputer',
    documentNumber: 'IJZ-S3-2019-01',
    issuer: 'Institut Teknologi Bandung',
    fileName: 'ijazah-s3.pdf',
    contentType: 'application/pdf',
    contentBase64: Buffer.from('%PDF-1.4 sample').toString('base64'),
  });
  assert.equal(ijazahUpload.document.documentNumber, 'IJZ-S3-2019-01');

  const docs = await service.listEmployeeDocuments('emp-budi-001');
  assert.equal(docs.length, 2);

  const fileRes = await service.getEmployeeDocumentFile('emp-budi-001', ijazahUpload.document.id);
  assert.equal(fileRes.buffer.toString('utf8'), '%PDF-1.4 sample');

  const verified = await service.verifyEmployeeDocument(
    'emp-budi-001',
    ijazahUpload.document.id,
    'TERVERIFIKASI',
    'Sesuai asli',
  );
  assert.equal(verified.verificationStatus, 'TERVERIFIKASI');

  const del = await service.deleteEmployeeDocument('emp-budi-001', photoUpload.document.id);
  assert.equal(del.deleted, true);
  assert.equal((await service.listEmployeeDocuments('emp-budi-001')).length, 1);
});

test('manajemen struktur organisasi kampus (rektor, warek, biro, kabag, kasubag, unit, kaprodi, sekprodi)', async () => {
  const service = new HrisService();

  const units = await service.listOrgUnits();
  assert.ok(units.some((u) => u.unitType === 'REKTORAT'));
  assert.ok(units.some((u) => u.unitType === 'BIRO'));
  assert.ok(units.some((u) => u.unitType === 'BAGIAN'));
  assert.ok(units.some((u) => u.unitType === 'SUBBAGIAN'));

  const positions = await service.listPositions();
  for (const code of [
    'JAB_REKTOR',
    'JAB_WAREK_1',
    'JAB_KABIRO',
    'JAB_KABAG',
    'JAB_KASUBAG',
    'JAB_DEKAN',
    'JAB_KAPRODI',
    'JAB_SEKPRODI',
    'JAB_KEPALA_UNIT',
  ]) {
    assert.ok(
      positions.some((p) => p.code === code),
      `Master jabatan ${code} harus tersedia`,
    );
  }

  // Tambah unit Biro -> Bagian -> Subbagian baru
  const createdBag = await service.upsertOrgUnit({
    code: 'BAG-HKM',
    name: 'Bagian Hukum & Kerjasama',
    unitType: 'BAGIAN',
    parentCode: 'BAUK',
    description: 'Menangani legal drafting dan MoU kampus',
  });
  assert.equal(createdBag.parentCode, 'BAUK');

  const createdSub = await service.upsertOrgUnit({
    code: 'SUB-MOU',
    name: 'Subbagian Kerjasama Industri',
    unitType: 'SUBBAGIAN',
    parentCode: 'BAG-HKM',
  });
  assert.equal(createdSub.parentCode, 'BAG-HKM');

  // Unit induk yang masih punya sub-unit tidak boleh dihapus
  await assert.rejects(() => service.deleteOrgUnit('BAG-HKM'));

  // Tugaskan Kasubag pada subbagian baru
  const tendik = await service.createEmployee({
    externalCode: 'emp-andi-003',
    nik: '3201030303920003',
    nidnOrNip: '199203032020011001',
    fullNameWithTitles: 'Andi Wijaya, S.H.',
    email: 'andi@kampus.ac.id',
    employeeKind: 'TENDIK',
    homebaseUnitCode: 'SUB-MOU',
  });

  const assigned = await service.assignPosition(tendik.employeeId, {
    positionCode: 'JAB_KASUBAG',
    positionName: 'Kepala Subbagian (Kasubag)',
    roleCode: 'KASUBAG',
    skNumber: 'SK/REK/2026/777',
    scopeType: 'SUBBAGIAN',
    scopeUnitId: 'SUB-MOU',
    scopeUnitName: 'Subbagian Kerjasama Industri',
    startDate: '2026-01-01',
  });
  assert.ok(
    assigned.profile.activePositions.some(
      (p) => p.roleCode === 'KASUBAG' && p.scopeUnitId === 'SUB-MOU',
    ),
  );

  // Unit dengan SK aktif tidak boleh dihapus
  await assert.rejects(() => service.deleteOrgUnit('SUB-MOU'));

  // Cabut SK, pindahkan homebase, lalu hapus unit
  const assignId = assigned.profile.activePositions[0].assignmentId!;
  await service.revokePosition(tendik.employeeId, assignId);
  await service.updateEmployeeProfile(tendik.employeeId, { homebaseUnitCode: 'BAUK' });
  const delSub = await service.deleteOrgUnit('SUB-MOU');
  assert.equal(delSub.deleted, true);
  const delBag = await service.deleteOrgUnit('BAG-HKM');
  assert.equal(delBag.deleted, true);
});

test('generator struktur organisasi otomatis (standar kampus, fakultas+prodi, biro+bagian+subbagian)', async () => {
  const service = new HrisService();

  // 1. Lengkapi unit standar kampus yang belum ada tanpa menduplikasi unit lama
  const std = await service.autoGenerateOrgStructure({ mode: 'STANDARD_KAMPUS' });
  assert.ok(std.createdCount > 0);
  assert.ok(std.skippedCount > 0);
  assert.ok(std.allUnits.some((u) => u.code === 'LPPM'));
  assert.ok(std.allUnits.some((u) => u.code === 'UPT-PERPUS'));

  // 2. Buat Fakultas + daftar Prodi sekaligus
  const fak = await service.autoGenerateOrgStructure({
    mode: 'FAKULTAS_PRODI',
    facultyCode: 'FEB',
    facultyName: 'Fakultas Ekonomi & Bisnis',
    prodiNames: ['Manajemen', 'Akuntansi'],
  });
  assert.equal(fak.createdCount, 3);
  assert.ok(fak.allUnits.some((u) => u.code === 'FEB' && u.parentCode === 'UNIV'));
  assert.ok(
    fak.allUnits.some((u) => u.code === 'prodi-manajemen' && u.parentCode === 'FEB'),
  );
  assert.ok(
    fak.allUnits.some((u) => u.code === 'prodi-akuntansi' && u.parentCode === 'FEB'),
  );

  // 3. Buat Biro + Bagian + Subbagian sekaligus
  const biro = await service.autoGenerateOrgStructure({
    mode: 'BIRO_BAGIAN',
    bureauCode: 'BKA',
    bureauName: 'Biro Kerjasama & Humas',
    bagianList: [
      {
        name: 'Kerjasama Dalam & Luar Negeri',
        subbagianNames: ['MoU Industri', 'Mobilitas Mahasiswa'],
      },
    ],
  });
  assert.equal(biro.createdCount, 4);
  assert.ok(biro.allUnits.some((u) => u.code === 'BKA' && u.unitType === 'BIRO'));
  assert.ok(biro.allUnits.some((u) => u.parentCode === 'BKA' && u.unitType === 'BAGIAN'));
});

test('gaji awal dapat diinput Biro Kepegawaian saat rekrutmen dan tunjangan lain terisi otomatis', async () => {
  const service = new HrisService();

  const created = await service.createEmployee({
    externalCode: 'emp-rekrut-003',
    nik: '3201030303950003',
    nidnOrNip: '0403039501',
    fullNameWithTitles: 'Rina Pratiwi, S.Kom.',
    email: 'rina@kampus.ac.id',
    employeeKind: 'TENDIK',
    homebaseUnitCode: 'prodi-ti',
    baseSalary: 6_500_000,
    structuralAllowance: 2_000_000,
  });

  const comps = await service.listEmployeeCompensations();
  const comp = comps.find((c) => c.employeeId === created.employeeId);
  assert.ok(comp);
  assert.equal(comp.baseSalary, 6_500_000);
  assert.equal(comp.structuralAllowance, 2_000_000);
  assert.equal(comp.pph21RatePercent, 5);
  assert.ok(comp.familyAllowance > 0);
  assert.ok(comp.mealTransportAllowance > 0);
  assert.equal(
    comp.notes,
    'Gaji awal ditetapkan saat rekrutmen',
  );
});

test('gaji per SK: SK utama menjadi gaji pokok dan SK tambahan menambah tunjangan', async () => {
  const service = new HrisService();

  const initialProfile = await service.getEmployeeRoles('emp-budi-001');
  const primary = initialProfile.activePositions.find((p) => p.isPrimarySalary);
  assert.ok(primary, 'SK pertama Budi harus menjadi SK utama');
  assert.equal(primary.effectiveBaseSalaryAmount, 5000000);
  assert.equal(primary.effectiveMonthlySalaryAmount, 5000000);
  const kaprodi = initialProfile.activePositions.find((p) => p.assignmentId === 'assign-2');
  assert.ok(kaprodi);
  assert.equal(kaprodi.isPrimarySalary, false);
  assert.equal(kaprodi.effectiveAllowanceAmount, 2750000);

  let comps = await service.listEmployeeCompensations();
  let comp = comps.find((c) => c.employeeId === 'emp-budi-001');
  assert.ok(comp);
  assert.equal(comp.baseSalary, 5000000);
  assert.equal(comp.structuralAllowance, 2750000);
  assert.equal(comp.skSalaries.length, 2);

  // Ubah tunjangan SK Kaprodi: total tunjangan ikut bertambah.
  await service.updateAssignmentSalary('emp-budi-001', 'assign-2', {
    allowanceAmount: 3000000,
  });
  comps = await service.listEmployeeCompensations();
  comp = comps.find((c) => c.employeeId === 'emp-budi-001');
  assert.ok(comp);
  assert.equal(comp.baseSalary, 5000000);
  assert.equal(comp.structuralAllowance, 3000000);

  // Tambah SK tambahan baru dengan gaji sendiri.
  const added = await service.assignPosition('emp-budi-001', {
    positionCode: 'JAB_KETUA_LPM',
    positionName: 'Ketua Lembaga Penjaminan Mutu (LPM)',
    roleCode: 'LPM',
    skNumber: 'SK/REK/LPM/2026-99',
    scopeType: 'UNIVERSITAS',
    scopeUnitId: 'UNIV',
    scopeUnitName: 'Universitas',
    startDate: '2026-01-01',
    isPrimarySalary: false,
    allowanceAmount: 4000000,
  });
  const lpm = added.profile.activePositions.find((p) => p.skNumber === 'SK/REK/LPM/2026-99');
  assert.ok(lpm);
  assert.equal(lpm.effectiveAllowanceAmount, 4000000);

  comps = await service.listEmployeeCompensations();
  comp = comps.find((c) => c.employeeId === 'emp-budi-001');
  assert.ok(comp);
  assert.equal(comp.baseSalary, 5000000);
  assert.equal(comp.structuralAllowance, 7000000);
  assert.equal(comp.skSalaries.length, 3);

  // SK utama tidak dapat diturunkan sebelum SK lain ditetapkan utama.
  await assert.rejects(() =>
    service.updateAssignmentSalary('emp-budi-001', primary.assignmentId!, {
      isPrimarySalary: false,
    }),
  );

  // Pindahkan SK utama ke Kaprodi dengan gaji pokok dari SK tersebut.
  await service.updateAssignmentSalary('emp-budi-001', 'assign-2', {
    isPrimarySalary: true,
    baseSalaryAmount: 4500000,
    allowanceAmount: 2750000,
  });
  comps = await service.listEmployeeCompensations();
  comp = comps.find((c) => c.employeeId === 'emp-budi-001');
  assert.ok(comp);
  assert.equal(comp.baseSalary, 4500000);
  assert.equal(comp.structuralAllowance, 6750000);
  assert.equal(comp.skSalaries.find((s) => s.assignmentId === 'assign-2')?.monthlySalaryAmount, 7250000);
});
