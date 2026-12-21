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
import { LecturerPortalService } from './lecturer-portal.service';

test('portal dosen: kelas ampu, jadwal, bimbingan PA, profil SIMPEG, dan kunci pengampu kelas', async () => {
  const keuanganServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url?.startsWith('/api/v1/invoices/check-clearance')) {
      res.end(JSON.stringify({ nim: '2026101001', semesterCode: '20261', isCleared: true, reason: 'LUNAS' }));
      return;
    }
    res.end('[]');
  });
  const hrisServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url?.includes('/employees/emp-budi-001/roles')) {
      res.end(
        JSON.stringify({
          employeeId: 'emp-budi-001',
          fullNameWithTitles: 'Dr. Budi Santoso, M.Kom.',
          nidnOrNip: '0401018501',
          email: 'budi.santoso@kampus.ac.id',
          employmentStatus: 'AKTIF',
          photoDocumentId: 'doc-foto-budi',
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
            {
              roleCode: 'KAPRODI',
              positionCode: 'JAB_KAPRODI',
              positionName: 'Ketua Program Studi',
              skNumber: 'SK/REK/045/2026',
              scopeType: 'PRODI',
              scopeUnitId: 'prodi-ti',
              scopeUnitName: 'Teknik Informatika',
            },
          ],
        }),
      );
      return;
    }
    if (req.url?.startsWith('/api/v1/teaching-realizations')) {
      res.end(
        JSON.stringify([
          {
            employeeId: 'emp-budi-001',
            semesterCode: '20261',
            courseCode: 'IF101',
            sks: 3,
            sessionsCompleted: 4,
          },
          { employeeId: 'emp-lain-001', semesterCode: '20261', courseCode: 'XX', sks: 2, sessionsCompleted: 1 },
        ]),
      );
      return;
    }
    res.end(JSON.stringify({ status: 'RECORDED' }));
  });
  await Promise.all([
    new Promise<void>((r) => keuanganServer.listen(0, '127.0.0.1', r)),
    new Promise<void>((r) => hrisServer.listen(0, '127.0.0.1', r)),
  ]);
  const keuanganPort = (keuanganServer.address() as AddressInfo).port;
  const hrisPort = (hrisServer.address() as AddressInfo).port;

  try {
    const keuanganClient = new KeuanganRestClient(`http://127.0.0.1:${keuanganPort}/api/v1`, 'test-key');
    const hrisClient = new HrisRestClient(`http://127.0.0.1:${hrisPort}/api/v1`, 'test-key');
    const krs = new KrsService(keuanganClient, new LmsAdapter(), hrisClient);
    const attendance = new AttendanceService(hrisClient, krs);
    const grading = new GradingService(hrisClient, krs, attendance);
    const portal = new LecturerPortalService(krs, attendance, grading, hrisClient, new StudentsService());

    // Siti (anak bimbingan Budi) mengajukan KRS kedua kelas Budi
    await krs.submitKrs('2026101001', 'prodi-ti', '20261', ['cls-if101-a', 'cls-if102-a']);

    const dosenCaller = {
      employeeId: 'emp-budi-001',
      roles: ['DOSEN'],
      activeRoleFamily: 'DOSEN',
    };

    const overview = await portal.getOverview(dosenCaller, undefined, '20261');
    assert.equal(overview.counts.teachingClasses, 2);
    assert.equal(overview.counts.participants, 1);
    assert.equal(overview.counts.teachingSks, 6);
    assert.equal(overview.counts.advisees, 1);
    assert.equal(overview.counts.pendingKrsApprovals, 1);
    assert.equal(overview.tasks.pendingKrs[0].nim, '2026101001');
    assert.equal(overview.classes[0].participants[0].nim, '2026101001');
    assert.equal(overview.classes[0].myRole, 'KOORDINATOR');

    const schedule = await portal.getSchedule(dosenCaller, undefined, '20261');
    assert.deepEqual(
      schedule.schedule.map((c) => c.courseCode),
      ['IF101', 'IF102'],
    );

    const advisees = await portal.getAdvisees(dosenCaller, undefined, '20261');
    assert.equal(advisees.advisees[0].fullName, 'Siti Aminah');
    assert.equal(advisees.advisees[0].krsPendingApproval, true);

    const profile = await portal.getProfile(dosenCaller);
    assert.match(profile.profile.photoUrl ?? '', /\/documents\/doc-foto-budi\/file$/);
    assert.equal(profile.bkdRealizations.length, 1);
    assert.equal(profile.teachingSks, 6);

    // Konteks Prodi tidak boleh membuka Portal Dosen
    await assert.rejects(
      portal.getOverview({ ...dosenCaller, activeRoleFamily: 'PRODI' }, undefined, '20261'),
      /konteks peran aktif PRODI tidak boleh/,
    );
    // Tidak boleh membuka portal dosen lain atas nama akun yang login
    await assert.rejects(
      portal.getOverview(dosenCaller, 'emp-andi-001', '20261'),
      /hanya boleh dibuka untuk dosen yang login/,
    );

    // Bukan pengampu kelas: presensi dan nilai ditolak server
    await assert.rejects(
      attendance.recordSession('cls-if101-a', {
        sessionNumber: 1,
        topic: 'Percobaan',
        lecturerEmployeeId: 'emp-andi-001',
        attendances: [{ nim: '2026101001', status: 'HADIR' }],
      }),
      /hanya boleh diisi pengampu kelasnya/,
    );
    await assert.rejects(
      grading.inputGrade({
        nim: '2026101001',
        semesterCode: '20261',
        classId: 'cls-if101-a',
        numericScore: 80,
        lecturerEmployeeId: 'emp-andi-001',
      }),
      /hanya boleh dilakukan pengampu kelasnya/,
    );
  } finally {
    keuanganServer.close();
    hrisServer.close();
  }
});
