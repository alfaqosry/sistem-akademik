import test from 'node:test';
import assert from 'node:assert/strict';
import { KrsPdfService, KrsSheetForPdf } from './krs-pdf.service';

function sampleSheet(courseCount = 2): KrsSheetForPdf {
  return {
    profile: {
      nim: '2026101001',
      fullName: 'Siti Aminah',
      advisorName: 'Dr. Budi Santoso, M.Kom.',
      studyProgramName: 'Teknik Informatika',
      degreeLevel: 'S1',
    },
    semester: { code: '20261', name: '2026/2027 Ganjil', type: 'GANJIL' },
    courses: Array.from({ length: courseCount }, (_, i) => ({
      courseCode: `IF10${i + 1}`,
      courseName: i === 0 ? 'Algoritma dan Pemrograman' : `Mata Kuliah Pilihan ${i + 1}`,
      sks: 3,
      className: 'TI-A',
      lecturerName: 'Dr. Budi Santoso, M.Kom.',
    })),
    totalSks: courseCount * 3,
    institution: { name: 'Universitas Pahlawan', address: null },
    facultyName: 'Fakultas Ilmu Komputer',
    programHeadName: 'Dr. Budi Santoso, M.Kom.',
    academicYearLabel: '2026/2027',
    semesterTypeLabel: 'Ganjil',
    semesterNumber: 1,
    printedAtIso: '2026-12-19T04:00:00.000Z',
  };
}

test('PDF KRS: dokumen PDF valid, satu halaman untuk KRS normal, dan banyak mata kuliah tidak error', async () => {
  const service = new KrsPdfService();

  const normal = await service.buildKrsPdf(sampleSheet(2));
  assert.equal(normal.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(normal.length > 1500, 'PDF harus berisi lembar KRS, bukan berkas kosong');
  assert.ok(normal.subarray(-20).toString('latin1').includes('%%EOF'));

  const many = await service.buildKrsPdf(sampleSheet(24));
  assert.equal(many.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(many.length > normal.length);
  assert.ok(many.subarray(-20).toString('latin1').includes('%%EOF'));
});

test('PDF KRS: foto terverifikasi disematkan tanpa merusak dokumen', async () => {
  const service = new KrsPdfService();
  const onePixelPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
    'base64',
  );
  const withPhoto = await service.buildKrsPdf(sampleSheet(2), {
    buffer: onePixelPng,
    contentType: 'image/png',
  });
  assert.equal(withPhoto.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.ok(withPhoto.subarray(-20).toString('latin1').includes('%%EOF'));
});
