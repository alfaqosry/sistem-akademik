import test from 'node:test';
import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { LmsAdapter } from '../adapters/lms.adapter';
import { SlimsAdapter } from '../adapters/slims.adapter';
import { KeycloakAuthService } from '../auth/keycloak-auth.service';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { KeuanganRestClient } from '../integrations/keuangan-rest.client';
import { AttendanceService } from './attendance.service';
import { GradingService } from './grading.service';
import { GraduationService } from './graduation.service';
import { KrsService } from './krs.service';
import { PddiktiService } from './pddikti.service';

test('siklus akademik penuh: presensi >= 75%, realisasi HRIS, nilai & KHS, yudisium SLiMS, PDDikti, dan verifikasi JWT Keycloak', async () => {
  const teachingRealizations: unknown[] = [];
  let financeCleared = true;

  const keuanganServer = http.createServer((req, res) => {
    if (req.url?.startsWith('/api/v1/invoices/check-clearance')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          nim: '2026101001',
          semesterCode: '20261',
          isCleared: financeCleared,
          reason: financeCleared ? 'LUNAS' : 'TAGIHAN_BELUM_LUNAS',
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const hrisServer = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/api/v1/employees/emp-budi-001/roles') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          employeeId: 'emp-budi-001',
          fullNameWithTitles: 'Dr. Budi Santoso, M.Kom.',
          nidnOrNip: '0401018501',
          employmentStatus: 'AKTIF',
          activePositions: [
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
    if (req.method === 'POST' && req.url === '/api/v1/teaching-realizations') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        teachingRealizations.push(JSON.parse(body));
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'RECORDED' }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await Promise.all([
    new Promise<void>((resolve) => keuanganServer.listen(0, '127.0.0.1', resolve)),
    new Promise<void>((resolve) => hrisServer.listen(0, '127.0.0.1', resolve)),
  ]);

  const keuanganPort = (keuanganServer.address() as AddressInfo).port;
  const hrisPort = (hrisServer.address() as AddressInfo).port;

  try {
    const keuanganClient = new KeuanganRestClient(
      `http://127.0.0.1:${keuanganPort}/api/v1`,
      'test-key',
    );
    const hrisClient = new HrisRestClient(
      `http://127.0.0.1:${hrisPort}/api/v1`,
      'test-key',
    );
    const slimsAdapter = new SlimsAdapter();
    const krs = new KrsService(keuanganClient, new LmsAdapter(), hrisClient);
    const attendance = new AttendanceService(hrisClient, krs);
    const grading = new GradingService(hrisClient, krs, attendance);
    const graduation = new GraduationService(slimsAdapter, keuanganClient, hrisClient, grading);
    const pddikti = new PddiktiService(hrisClient);

    // 1. Ajukan & setujui KRS
    await krs.submitKrs('2026101001', 'prodi-ti', '20261', ['cls-if101-a']);
    await krs.approveKrsWithHrisCheck('2026101001', 'emp-budi-001');

    // 2. Presensi: 2 pertemuan (1 HADIR, 1 ALPHA = 50% -> ditolak input nilai)
    await attendance.recordSession('cls-if101-a', {
      sessionNumber: 1,
      topic: 'Pertemuan 1',
      lecturerEmployeeId: 'emp-budi-001',
      attendances: [{ nim: '2026101001', status: 'HADIR' }],
    });
    await attendance.recordSession('cls-if101-a', {
      sessionNumber: 2,
      topic: 'Pertemuan 2',
      lecturerEmployeeId: 'emp-budi-001',
      attendances: [{ nim: '2026101001', status: 'ALPHA' }],
    });
    assert.equal(teachingRealizations.length, 2);

    await assert.rejects(
      () =>
        grading.inputGrade({
          nim: '2026101001',
          semesterCode: '20261',
          classId: 'cls-if101-a',
          numericScore: 88,
          lecturerEmployeeId: 'emp-budi-001',
        }),
      /75% syarat ujian/,
    );

    // Tambah 2 pertemuan HADIR (3/4 = 75% -> lolos syarat ujian)
    await attendance.recordSession('cls-if101-a', {
      sessionNumber: 3,
      topic: 'Pertemuan 3',
      lecturerEmployeeId: 'emp-budi-001',
      attendances: [{ nim: '2026101001', status: 'HADIR' }],
    });
    const sess4 = await attendance.recordSession('cls-if101-a', {
      sessionNumber: 4,
      topic: 'Pertemuan 4',
      lecturerEmployeeId: 'emp-budi-001',
      attendances: [{ nim: '2026101001', status: 'HADIR' }],
    });
    assert.equal(sess4.hrisSynced, true);
    assert.equal(sess4.totalCompletedSessions, 4);

    // 3. Input nilai & kunci nilai untuk menghasilkan KHS
    const grade = await grading.inputGrade({
      nim: '2026101001',
      semesterCode: '20261',
      classId: 'cls-if101-a',
      numericScore: 88,
      lecturerEmployeeId: 'emp-budi-001',
    });
    assert.equal(grade.letterGrade, 'A');
    assert.equal(grade.gradePoint, 4.0);
    assert.equal(grade.attendancePercentage, 75);

    const khs = await grading.lockGrades('2026101001', '20261', 'emp-budi-001');
    assert.equal(khs.ips, 4.0);
    assert.equal(khs.maxAllowedSks, 24);

    // 4. Yudisium ditolak jika SLiMS belum bebas pustaka
    slimsAdapter.setMockStatus('2026101001', 1, 20000);
    await assert.rejects(
      () =>
        graduation.processYudisium({
          nim: '2026101001',
          semesterCode: '20261',
          yudisiumDecreeNumber: 'SK/YUD/2026/001',
          approverEmployeeId: 'emp-budi-001',
          minTotalSks: 3,
        }),
      /Yudisium ditolak SLiMS/,
    );

    // Setelah bebas pustaka & lunas keuangan, yudisium berhasil menerbitkan PISN
    slimsAdapter.setMockStatus('2026101001', 0, 0);
    const grad = await graduation.processYudisium({
      nim: '2026101001',
      semesterCode: '20261',
      yudisiumDecreeNumber: 'SK/YUD/2026/001',
      yudisiumDate: '2026-12-14',
      approverEmployeeId: 'emp-budi-001',
      minTotalSks: 3,
    });
    assert.equal(grad.pisnNumber, 'PISN-2026-2026101001');
    assert.equal(grad.isSlimsCleared, true);

    // 5. Antrean Neo Feeder PDDikti: validasi NIK 16 digit
    await pddikti.enqueueMemoryItem({
      semesterCode: '20261',
      entityType: 'KRS',
      entityId: 'krs-invalid',
      checkpoint: 1,
      payload: { nim: '2026101001', nik: '12345', motherMaidenName: 'Sri' },
    });
    await pddikti.enqueueMemoryItem({
      semesterCode: '20261',
      entityType: 'LULUSAN',
      entityId: 'grad-valid',
      checkpoint: 2,
      payload: { nim: '2026101001', nik: '3201025205070002', motherMaidenName: 'Sri Wahyuni' },
    });
    const syncRes = await pddikti.syncQueue('emp-budi-001', '20261');
    assert.equal(syncRes.syncedCount, 1);
    assert.equal(syncRes.errorCount, 1);

    // 6. Verifikasi JWT RS256 Keycloak dengan JWK
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pubJwk = publicKey.export({ format: 'jwk' }) as Record<string, string>;
    const authService = new KeycloakAuthService('http://localhost:8081', 'kampus', 'kampus-portal');
    authService.setStaticJwksForTest([{ ...pubJwk, kid: 'test-kid', kty: 'RSA', alg: 'RS256' }]);

    const signJwt = (payloadObj: Record<string, unknown>) => {
      const h = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'test-kid' })).toString(
        'base64url',
      );
      const p = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
      const signer = createSign('RSA-SHA256');
      signer.update(`${h}.${p}`);
      const sig = signer.sign(privateKey, 'base64url');
      return `${h}.${p}.${sig}`;
    };

    const validJwt = signJwt({
      sub: 'user-budi',
      preferred_username: 'budi.santoso',
      name: 'Dr. Budi Santoso',
      realm_access: { roles: ['DOSEN', 'KAPRODI'] },
      employeeId: 'emp-budi-001',
      iss: 'http://localhost:8081/realms/kampus',
      exp: Math.floor(Date.now() / 1000) + 300,
    });
    const verified = await authService.verifyBearerToken(`Bearer ${validJwt}`);
    assert.equal(verified.username, 'budi.santoso');
    assert.equal(verified.employeeId, 'emp-budi-001');
    assert.deepEqual(verified.roles, ['DOSEN', 'KAPRODI']);

    const expiredJwt = signJwt({
      sub: 'user-budi',
      iss: 'http://localhost:8081/realms/kampus',
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    await assert.rejects(() => authService.verifyBearerToken(expiredJwt), /kedaluwarsa/);
  } finally {
    await Promise.all([
      new Promise<void>((resolve, reject) =>
        keuanganServer.close((err) => (err ? reject(err) : resolve())),
      ),
      new Promise<void>((resolve, reject) =>
        hrisServer.close((err) => (err ? reject(err) : resolve())),
      ),
    ]);
  }
});
