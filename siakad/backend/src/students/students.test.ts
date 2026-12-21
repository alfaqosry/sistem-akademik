import test from 'node:test';
import assert from 'node:assert/strict';
import { StudentsService } from './students.service';

test('penerbitan NIM dari PMB bersifat idempoten dan memvalidasi data wajib PDDikti', async () => {
  const service = new StudentsService();

  await assert.rejects(
    () =>
      service.enrollFromPmb({
        registrationNo: 'PMB-2026-0099',
        admissionPath: 'MANDIRI',
        academicSemesterCode: '20261',
        targetProdiCode: '55201',
        targetProdiName: 'Teknik Informatika',
        nik: '',
        fullName: 'Test Mahasiswa',
        email: 'test@example.com',
        motherMaidenName: 'Ibu Test',
      }),
    /Data wajib PDDikti/,
  );

  const first = await service.enrollFromPmb({
    registrationNo: 'PMB-2026-0001',
    admissionPath: 'MANDIRI',
    academicSemesterCode: '20261',
    targetProdiCode: '55201',
    targetProdiName: 'Teknik Informatika',
    nik: '3201031508080003',
    nisn: '0089876543',
    fullName: 'Rizky Pratama',
    email: 'rizky.pratama@example.com',
    motherMaidenName: 'Dewi Lestari',
  });

  assert.match(first.nim, /^202655201\d{3}$/);

  const replay = await service.enrollFromPmb({
    registrationNo: 'PMB-2026-0001',
    admissionPath: 'MANDIRI',
    academicSemesterCode: '20261',
    targetProdiCode: '55201',
    targetProdiName: 'Teknik Informatika',
    nik: '3201031508080003',
    nisn: '0089876543',
    fullName: 'Rizky Pratama',
    email: 'rizky.pratama@example.com',
    motherMaidenName: 'Dewi Lestari',
  });

  assert.equal(replay.nim, first.nim);
});
