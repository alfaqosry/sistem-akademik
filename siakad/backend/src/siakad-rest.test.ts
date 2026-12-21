import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { LmsAdapter } from './adapters/lms.adapter';
import { KrsService } from './academic/krs.service';
import { HrisRestClient } from './integrations/hris-rest.client';
import { KeuanganRestClient } from './integrations/keuangan-rest.client';

test('integrasi HTTP REST 3 aplikasi: SIAKAD cek lunas ke keuangan, cek multi-jabatan ke manajemen-pegawai, lalu kirim realisasi mengajar', async () => {
  let invoiceCleared = false;
  const recordedRealizations: unknown[] = [];

  const keuanganServer = http.createServer((req, res) => {
    if (req.headers['x-service-api-key'] !== 'test-key') {
      res.writeHead(401);
      res.end();
      return;
    }
    if (req.method === 'GET' && req.url?.startsWith('/api/v1/invoices/check-clearance')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          nim: '2026101001',
          semesterCode: '20261',
          isCleared: invoiceCleared,
          reason: invoiceCleared ? 'LUNAS' : 'TAGIHAN_BELUM_LUNAS',
        }),
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const hrisServer = http.createServer((req, res) => {
    if (req.headers['x-service-api-key'] !== 'test-key') {
      res.writeHead(401);
      res.end();
      return;
    }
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
        recordedRealizations.push(JSON.parse(body));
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
    const krs = new KrsService(keuanganClient, new LmsAdapter(), hrisClient);

    // 1. KRS ditolak karena REST API keuangan mengembalikan belum lunas
    await assert.rejects(
      () => krs.submitKrs('2026101001', 'prodi-ti', '20261', ['cls-if101-a']),
      /KRS terkunci/,
    );

    // 2. Setelah lunas di aplikasi keuangan, KRS dapat diajukan
    invoiceCleared = true;
    const submitted = await krs.submitKrs('2026101001', 'prodi-ti', '20261', [
      'cls-if101-a',
      'cls-if102-a',
    ]);
    assert.equal(submitted.totalSks, 6);

    // 3. Disetujui setelah cek Scoped RBAC ke REST API manajemen-pegawai + sinkron Google Classroom
    const approved = await krs.approveKrsWithHrisCheck('2026101001', 'emp-budi-001');
    assert.equal(approved.approvalStatus, 'DISETUJUI_PA');
    assert.equal(approved.lmsEnrollments.length, 2);

    // 4. Realisasi mengajar dikirim ke manajemen-pegawai via REST API
    const sent = await hrisClient.sendTeachingRealization({
      employeeId: 'emp-budi-001',
      semesterCode: '20261',
      courseCode: 'IF101',
      sks: 3,
      sessionsCompleted: 14,
    });
    assert.equal(sent, true);
    assert.equal(recordedRealizations.length, 1);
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
