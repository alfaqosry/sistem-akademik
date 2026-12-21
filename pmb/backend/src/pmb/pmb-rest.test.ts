import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { KeuanganRestClient } from '../integrations/keuangan-rest.client';
import { SiakadRestClient } from '../integrations/siakad-rest.client';
import { PmbService } from './pmb.service';

test('integrasi HTTP REST PMB: daftar -> tagihan formulir ke Keuangan -> lulus & tagihan daftar ulang -> validasi lunas -> terbit NIM di SIAKAD', async () => {
  const createdInvoices: Array<{ invoiceNumber: string; invoiceKind: string; nim: string }> = [];
  let reregCleared = false;
  const enrolledInSiakad: unknown[] = [];

  const keuanganServer = http.createServer((req, res) => {
    if (req.headers['x-service-api-key'] !== 'test-key') {
      res.writeHead(401);
      res.end();
      return;
    }

    if (req.method === 'POST' && req.url === '/api/v1/invoices') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        const parsed = JSON.parse(body) as {
          invoiceNumber: string;
          invoiceKind: string;
          nim: string;
        };
        createdInvoices.push(parsed);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ...parsed, status: 'UNPAID' }));
      });
      return;
    }

    if (req.method === 'POST' && req.url?.endsWith('/briva')) {
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          gatewayResponse: { virtualAccountNo: '8808820260002' },
        }),
      );
      return;
    }

    if (req.method === 'GET' && req.url?.startsWith('/api/v1/invoices/check-clearance')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          nim: 'PMB-2026-0002',
          semesterCode: '20261',
          isCleared: reregCleared,
          reason: reregCleared ? 'LUNAS' : 'TAGIHAN_BELUM_LUNAS',
        }),
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });

  const siakadServer = http.createServer((req, res) => {
    if (req.headers['x-service-api-key'] !== 'test-key') {
      res.writeHead(401);
      res.end();
      return;
    }

    if (req.method === 'POST' && req.url === '/api/v1/students/enroll-from-pmb') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        const parsed = JSON.parse(body) as {
          fullName: string;
          targetProdiCode: string;
          academicSemesterCode: string;
        };
        enrolledInSiakad.push(parsed);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            nim: '202655201002',
            fullName: parsed.fullName,
            studyProgramCode: parsed.targetProdiCode,
            academicSemesterCode: parsed.academicSemesterCode,
            enrolledAtIso: '2026-12-14T10:30:00.000Z',
          }),
        );
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await Promise.all([
    new Promise<void>((resolve) => keuanganServer.listen(0, '127.0.0.1', resolve)),
    new Promise<void>((resolve) => siakadServer.listen(0, '127.0.0.1', resolve)),
  ]);

  const keuanganPort = (keuanganServer.address() as AddressInfo).port;
  const siakadPort = (siakadServer.address() as AddressInfo).port;

  try {
    const pmb = new PmbService(
      new KeuanganRestClient(`http://127.0.0.1:${keuanganPort}/api/v1`, 'test-key'),
      new SiakadRestClient(`http://127.0.0.1:${siakadPort}/api/v1`, 'test-key'),
    );

    // 1. Pendaftaran calon mahasiswa baru otomatis membuat tagihan formulir di Keuangan
    const registered = await pmb.registerApplicant({
      admissionPath: 'MANDIRI',
      targetProdiCode: '55201',
      targetProdiName: 'Teknik Informatika',
      nik: '3201031508080009',
      nisn: '0089876599',
      fullName: 'Nadia Putri',
      email: 'nadia.putri@example.com',
      motherMaidenName: 'Siti Rahma',
    });

    assert.equal(registered.applicant.registrationNo, 'PMB-2026-0002');
    assert.equal(registered.financeInvoice.synced, true);
    assert.equal(registered.financeInvoice.virtualAccountNo, '8808820260002');
    assert.equal(createdInvoices[0]?.invoiceKind, 'PMB_FORM');

    // 2. Unggah & verifikasi berkas wajib
    await pmb.uploadAndVerifyDocument('PMB-2026-0002', {
      docType: 'IJAZAH_SKL',
      verificationStatus: 'VALID',
    });

    // 3. Lulus seleksi otomatis membuat tagihan daftar ulang di Keuangan
    const selection = await pmb.decideSelection('PMB-2026-0002', 'LULUS_SELEKSI');
    assert.equal(selection.applicant.selectionStatus, 'MENUNGGU_DAFTAR_ULANG');
    assert.equal(selection.reregistrationInvoice?.synced, true);
    assert.equal(createdInvoices[1]?.invoiceKind, 'DAFTAR_ULANG');

    // 4. Penerbitan NIM ditolak bila daftar ulang belum lunas
    await assert.rejects(
      () => pmb.finalizeNimToSiakad('PMB-2026-0002'),
      /Daftar ulang belum lunas/,
    );

    // 5. Setelah lunas di Keuangan, NIM diterbitkan oleh REST API SIAKAD
    reregCleared = true;
    const finalized = await pmb.finalizeNimToSiakad('PMB-2026-0002');
    assert.equal(finalized.applicant.assignedNim, '202655201002');
    assert.equal(finalized.applicant.selectionStatus, 'TERDAFTAR_NIM');
    assert.equal(enrolledInSiakad.length, 1);
  } finally {
    await Promise.all([
      new Promise<void>((resolve, reject) =>
        keuanganServer.close((err) => (err ? reject(err) : resolve())),
      ),
      new Promise<void>((resolve, reject) =>
        siakadServer.close((err) => (err ? reject(err) : resolve())),
      ),
    ]);
  }
});
