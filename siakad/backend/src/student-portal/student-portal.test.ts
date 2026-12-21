import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { LmsAdapter } from '../adapters/lms.adapter';
import { AttendanceService } from '../academic/attendance.service';
import { GradingService } from '../academic/grading.service';
import { KrsService } from '../academic/krs.service';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { KeuanganRestClient } from '../integrations/keuangan-rest.client';
import { StudentsService } from '../students/students.service';
import { StudentPortalService } from './student-portal.service';

test('portal mahasiswa: profil, pengisian KRS, jadwal, presensi, nilai, tagihan & riwayat bayar', async () => {
  const keuanganServer = http.createServer((req, res) => {
    const url = req.url ?? '';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (url.startsWith('/api/v1/invoices/check-clearance')) {
      res.end(JSON.stringify({ nim: '2026101001', semesterCode: '20261', isCleared: true, reason: 'LUNAS' }));
      return;
    }
    if (url.startsWith('/api/v1/tuition/bills')) {
      res.end(JSON.stringify([]));
      return;
    }
    if (url.startsWith('/api/v1/payments')) {
      res.end(
        JSON.stringify([
          {
            invoiceNumber: 'INV-20261-0001',
            nim: '2026101001',
            customerName: 'Siti Aminah',
            semesterCode: '20261',
            invoiceKind: 'UKT_SPP',
            amount: 4500000,
            status: 'SUCCESS',
            channel: 'BRIVA',
            virtualAccountNo: '8808802610001',
            externalTrxId: 'MOCK-TRX-1',
            paidAtIso: '2026-12-15T07:38:23.000Z',
            createdAtIso: '2026-12-15T07:38:20.000Z',
          },
        ]),
      );
      return;
    }
    if (url.startsWith('/api/v1/invoices')) {
      res.end(
        JSON.stringify([
          {
            invoiceNumber: 'INV-20261-0001',
            nim: '2026101001',
            customerName: 'Siti Aminah',
            semesterCode: '20261',
            invoiceKind: 'UKT_SPP',
            amount: 4500000,
            paidAmount: 4500000,
            status: 'PAID',
            virtualAccountNo: '8808802610001',
            paidAtIso: '2026-12-15T07:38:23.000Z',
          },
          {
            invoiceNumber: 'INV-OTHER-1',
            nim: '9999999999',
            customerName: 'Orang Lain',
            semesterCode: '20261',
            invoiceKind: 'UKT_SPP',
            amount: 1000,
            paidAmount: 0,
            status: 'UNPAID',
            virtualAccountNo: null,
            paidAtIso: null,
          },
        ]),
      );
      return;
    }
    res.writeHead(404);
    res.end('{}');
  });
  const hrisServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url?.includes('/employees/emp-budi-001/roles')) {
      res.end(
        JSON.stringify({
          employeeId: 'emp-budi-001',
          fullNameWithTitles: 'Dr. Budi Santoso, M.Kom.',
          nidnOrNip: '0401018501',
          employmentStatus: 'AKTIF',
          activePositions: [
            {
              roleCode: 'DOSEN',
              positionCode: 'JAB_DOSEN',
              positionName: 'Dosen',
              skNumber: 'SK/REK/001/2020',
              scopeType: 'PRODI',
              scopeUnitId: 'prodi-ti',
              scopeUnitName: 'Teknik Informatika',
            },
          ],
        }),
      );
      return;
    }
    res.end(JSON.stringify({ status: 'RECORDED' }));
  });
  await Promise.all([
    new Promise<void>((resolve) => keuanganServer.listen(0, '127.0.0.1', resolve)),
    new Promise<void>((resolve) => hrisServer.listen(0, '127.0.0.1', resolve)),
  ]);
  const port = (keuanganServer.address() as AddressInfo).port;
  const hrisPort = (hrisServer.address() as AddressInfo).port;

  try {
    const keuanganClient = new KeuanganRestClient(`http://127.0.0.1:${port}/api/v1`, 'test-key');
    const hrisClient = new HrisRestClient(`http://127.0.0.1:${hrisPort}/api/v1`, 'test-key');
    const krs = new KrsService(keuanganClient, new LmsAdapter(), hrisClient);
    const attendance = new AttendanceService(hrisClient, krs);
    const grading = new GradingService(hrisClient, krs, attendance);
    const portal = new StudentPortalService(
      krs,
      grading,
      attendance,
      keuanganClient,
      undefined,
      new StudentsService(),
    );

    // Profil mahasiswa
    const profile = await portal.getProfileFull('2026101001');
    assert.equal(profile.profile.fullName, 'Siti Aminah');
    assert.equal(profile.profile.studyProgramName, 'Teknik Informatika');

    // Bundle KRS: dua kelas ditawarkan, belum dipilih
    const bundle = await portal.getKrsBundle('2026101001', '20261');
    assert.equal(bundle.offeredClasses.length, 2);
    assert.equal(bundle.offeredClasses[0].dayOfWeek, 'SENIN');
    assert.equal(bundle.krsOpen, true);
    assert.equal(bundle.clearance.isCleared, true);
    assert.equal(bundle.currentKrs, null);

    // Ajukan KRS untuk kedua kelas
    const submitted = await portal.submitKrsForStudent('2026101001', '20261', [
      'cls-if101-a',
      'cls-if102-a',
    ]);
    assert.equal(submitted.approvalStatus, 'DIAJUKAN');
    assert.equal(submitted.totalSks, 6);

    // Kirim ulang pilihan yang sama bersifat idempotent
    const again = await portal.submitKrsForStudent('2026101001', '20261', [
      'cls-if102-a',
      'cls-if101-a',
    ]);
    assert.equal(again.totalSks, 6);

    // Jadwal kuliah dari KRS terurut Senin lalu Rabu
    const schedule = await portal.getSchedule('2026101001', '20261');
    assert.deepEqual(
      schedule.schedule.map((c) => c.courseCode),
      ['IF101', 'IF102'],
    );
    assert.equal(schedule.schedule[0].room, 'Ruang 3.01');

    // Presensi: catat 1 pertemuan hadir untuk IF101
    await attendance.recordSession('cls-if101-a', {
      sessionNumber: 1,
      topic: 'Pertemuan 1',
      lecturerEmployeeId: 'emp-budi-001',
      attendances: [{ nim: '2026101001', status: 'HADIR' }],
    });
    const att = await portal.getAttendance('2026101001', '20261');
    const if101 = att.perClass.find((c) => c.courseCode === 'IF101')!;
    assert.equal(if101.percentage, 100);
    assert.equal(if101.counts.HADIR, 1);

    // Nilai/KHS (belum ada nilai): laporan tetap terbentuk untuk KRS ini
    const grades = await portal.getGrades('2026101001', '20261');
    assert.equal(grades.khs.nim, '2026101001');

    // Tagihan & riwayat pembayaran hanya milik NIM ini
    const billing = await portal.getBilling('2026101001');
    const invoices = billing.invoices as Array<{ invoiceNumber: string }>;
    assert.equal(invoices.length, 1);
    assert.equal(invoices[0].invoiceNumber, 'INV-20261-0001');
    const payments = billing.payments as Array<{ status: string; amount: number }>;
    assert.equal(payments.length, 1);
    assert.equal(payments[0].status, 'SUCCESS');
    assert.equal(payments[0].amount, 4500000);
    assert.equal(billing.clearances[0].isCleared, true);

    // Beranda agregat
    const overview = await portal.getOverview('2026101001', '20261');
    assert.equal(overview.billingSummary.paidCount, 1);
    assert.equal(overview.billingSummary.unpaidAmount, 0);
    assert.equal(overview.schedule.length, 2);
  } finally {
    keuanganServer.close();
    hrisServer.close();
  }
});


test('lembar KRS memuat kop kampus, fakultas, prodi, kaprodi, tahun akademik, dan nomor semester', async () => {
  const fakeKrs = {
    getKrs: async () => ({
      nim: '2026101001',
      studyProgramId: 'prodi-ti',
      semesterCode: '20271',
      classIds: ['cls-if101-a'],
      totalSks: 3,
      approvalStatus: 'DIAJUKAN',
      lmsEnrollments: [],
    }),
    listClasses: async () => [
      {
        id: 'cls-if101-a',
        courseCode: 'IF101',
        courseName: 'Algoritma dan Pemrograman',
        sks: 3,
        className: 'A',
        dayOfWeek: 'SENIN',
        startTime: '08:00',
        endTime: '10:30',
        room: 'R-101',
        lecturerName: 'Dr. Budi Santoso, M.Kom.',
        lecturerNidn: '0401018501',
      },
    ],
  };
  const fakeRepo = {
    isEnabled: () => true,
    getStudentDetail: async () => ({
      nim: '2026101001',
      fullName: 'Siti Aminah',
      email: 'siti.aminah@kampus.ac.id',
      registrationNo: null,
      admissionPath: 'SNBT',
      status: 'AKTIF',
      uktGroup: 3,
      isKipKuliah: false,
      advisorExternalEmployeeId: 'emp-budi-001',
      advisorName: 'Dr. Budi Santoso, M.Kom.',
      advisorNidn: '0401018501',
      studyProgramCode: '55201',
      studyProgramKey: 'prodi-ti',
      studyProgramName: 'Teknik Informatika',
      degreeLevel: 'S1',
      facultyName: 'Fakultas Ilmu Komputer',
      programHeadName: 'Dr. Budi Santoso, M.Kom.',
      admissionSemesterCode: '20261',
      admissionSemesterName: '2026/2027 Ganjil',
      enrolledAtIso: '2026-12-14T03:29:34.535Z',
    }),
    listSemesters: async () => [
      { code: '20271', name: '2027/2028 Ganjil', type: 'GANJIL', academicYearLabel: '2027/2028', krsStartAtIso: null, krsEndAtIso: null, gradeLockAtIso: null, isActive: true },
      { code: '20262', name: '2026/2027 Genap', type: 'GENAP', academicYearLabel: '2026/2027', krsStartAtIso: null, krsEndAtIso: null, gradeLockAtIso: null, isActive: false },
      { code: '20261', name: '2026/2027 Ganjil', type: 'GANJIL', academicYearLabel: '2026/2027', krsStartAtIso: null, krsEndAtIso: null, gradeLockAtIso: null, isActive: false },
    ],
    getStudentSemesterStatus: async () => ({
      semesterCode: '20271',
      status: 'AKTIF',
      ips: 3.5,
      ipk: 3.6,
      semesterSks: 0,
      cumulativeSks: 20,
      maxAllowedSks: 24,
    }),
    getInstitutionSummary: async () => ({ name: 'Universitas Pahlawan', address: null }),
  };
  const portal = new StudentPortalService(
    fakeKrs as unknown as KrsService,
    {} as GradingService,
    {} as AttendanceService,
    {} as KeuanganRestClient,
    fakeRepo as never,
  );
  const sheet = await portal.getKrsSheet('2026101001', '20271');
  assert.equal(sheet.institution?.name, 'Universitas Pahlawan');
  assert.equal(sheet.facultyName, 'Fakultas Ilmu Komputer');
  assert.equal(sheet.programHeadName, 'Dr. Budi Santoso, M.Kom.');
  assert.equal(sheet.academicYearLabel, '2027/2028');
  assert.equal(sheet.semesterTypeLabel, 'Ganjil');
  assert.equal(sheet.semesterNumber, 3);
  assert.equal(sheet.courses[0].lecturerName, 'Dr. Budi Santoso, M.Kom.');
  assert.equal(sheet.totalSks, 3);
});
