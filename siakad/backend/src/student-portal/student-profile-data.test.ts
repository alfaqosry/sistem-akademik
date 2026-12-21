import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { SiakadDbProvider } from '../siakad-db.provider';
import {
  StudentProfileDataService,
  EDITABLE_PROFILE_FIELDS,
  VERIFIED_PROFILE_FIELDS,
} from './student-profile-data.service';
import type { SsoUserProfile } from '../auth/keycloak-auth.service';

function loadEnv() {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../.env')]) {
    if (existsSync(candidate) && typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(candidate);
      return;
    }
  }
}

const hasDb = Boolean(process.env.SIAKAD_DATABASE_URL);
if (!hasDb) loadEnv();

function makeCaller(nim: string, roles: string[] = ['MAHASISWA'], activeRoleFamily = 'MAHASISWA'): SsoUserProfile {
  return {
    sub: `test-${nim}`,
    username: nim,
    name: 'Uji Mahasiswa',
    roles,
    nim,
    activeRoleFamily,
    issuer: 'test',
    expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
  };
}

test('data diri: daftar field A-L lengkap dan field induk tidak bisa diubah mahasiswa', () => {
  const expected = [
    'kkNumber', 'nik', 'gender', 'placeOfBirth', 'dateOfBirth', 'religion',
    'whatsappNumber', 'mobileNumber', 'email', 'citizenship', 'bpjsKisNumber',
    'addressStreet', 'rt', 'rw', 'hamlet', 'village', 'district', 'city', 'province',
    'postalCode', 'residenceType', 'transportation', 'motherName', 'motherNik',
    'motherDateOfBirth', 'motherEducation', 'motherOccupation', 'motherIncome',
    'fatherName', 'fatherNik', 'fatherDateOfBirth', 'fatherEducation',
    'fatherOccupation', 'fatherIncome', 'familyContactPhone', 'nisn',
    'diplomaNumber', 'diplomaDate', 'highSchoolOrigin', 'isWorking',
    'workplaceName', 'monthlyTakehomePay', 'previousUniversity', 'previousFaculty',
    'previousStudyProgram', 'previousDegreeLevel', 'previousEntryStatus',
    'previousEntrySemester', 'previousEntryDate',
  ];
  assert.deepEqual([...EDITABLE_PROFILE_FIELDS], expected);
  assert.equal(EDITABLE_PROFILE_FIELDS.includes('fullName' as never), false);
  assert.ok(VERIFIED_PROFILE_FIELDS.includes('fullName'));
});

test('data diri: akses mahasiswa dibatasi hanya pada NIM sendiri', () => {
  const service = new StudentProfileDataService();
  const caller = makeCaller('2026101001');
  assert.doesNotThrow(() => service.assertAccess(caller, '2026101001', true));
  assert.throws(
    () => service.assertAccess(caller, '2026101002', false),
    /hanya boleh melihat data dirinya sendiri/,
  );
  assert.throws(
    () => service.assertAccess(caller, '2026101002', true),
    /hanya boleh mengubah data dirinya sendiri/,
  );
  assert.doesNotThrow(() => service.assertAccess(caller, '2026101001', true));
  const staff = makeCaller('', ['KASUBAG'], 'AKADEMIK');
  assert.doesNotThrow(() => service.assertAccess(staff, '2026101001', true));
});

test('data diri: NIK dan NISN divalidasi', async () => {
  if (!process.env.SIAKAD_DATABASE_URL) return; // dilewati tanpa database
  const provider = new SiakadDbProvider();
  const service = new StudentProfileDataService(provider);
  const caller = makeCaller('2026101001');
  await assert.rejects(
    () => service.saveData('2026101001', { nik: '123' }, caller),
    /NIK harus 16 digit/,
  );
  await assert.rejects(
    () => service.saveData('2026101001', { nisn: '123' }, caller),
    /NISN harus 10 digit/,
  );
});

test('data diri: simpan semua field lalu baca kembali (butuh database)', async () => {
  if (!process.env.SIAKAD_DATABASE_URL) return;
  const provider = new SiakadDbProvider();
  const service = new StudentProfileDataService(provider);
  const caller = makeCaller('2026101001');
  const input = {
    kkNumber: '3174010203040001',
    nik: '3174010203040002',
    gender: 'PEREMPUAN',
    placeOfBirth: 'Jakarta',
    dateOfBirth: '2004-05-06',
    religion: 'ISLAM',
    whatsappNumber: '081234567890',
    mobileNumber: '081234567891',
    email: 'siti@example.test',
    citizenship: 'INDONESIA',
    bpjsKisNumber: '0001234567890',
    addressStreet: 'Jl. Mawar No. 1',
    rt: '01', rw: '02', hamlet: 'Kebayoran', village: 'Kebayoran Baru',
    district: 'Kebayoran Baru', city: 'Jakarta Selatan', province: 'DKI Jakarta',
    postalCode: '12190', residenceType: 'Rumah Orang Tua', transportation: 'Angkutan Umum',
    motherName: 'Ibu Siti', motherNik: '3174010203040003', motherDateOfBirth: '1975-01-01',
    motherEducation: 'SMA', motherOccupation: 'Ibu Rumah Tangga', motherIncome: 0,
    fatherName: 'Ayah Siti', fatherNik: '3174010203040004', fatherDateOfBirth: '1972-01-01',
    fatherEducation: 'S1', fatherOccupation: 'Pegawai Swasta', fatherIncome: 5000000,
    familyContactPhone: '081234567892',
    nisn: '1234567890', diplomaNumber: 'DN-12345', diplomaDate: '2022-06-01',
    highSchoolOrigin: 'SMA Negeri 8 Jakarta',
    isWorking: false, workplaceName: '', monthlyTakehomePay: 0,
    previousUniversity: '', previousFaculty: '', previousStudyProgram: '',
    previousDegreeLevel: '', previousEntryStatus: '', previousEntrySemester: '',
    previousEntryDate: '',
  };
  const saved = await service.saveData('2026101001', input, caller);
  assert.equal(saved.data.nik, input.nik);
  assert.equal(saved.data.motherName, 'Ibu Siti');
  assert.equal(saved.data.addressStreet, 'Jl. Mawar No. 1');
  assert.equal(saved.data.isWorking, false);
  assert.equal(saved.data.nisn, '1234567890');
});

test('KTM: ditolak bila foto belum terverifikasi', async () => {
  if (!process.env.SIAKAD_DATABASE_URL) return;
  const provider = new SiakadDbProvider();
  const service = new StudentProfileDataService(provider);
  const caller = makeCaller('2026101001');
  const docs = await service.listDocuments('2026101001', caller);
  const photo = docs.find((d) => d.documentType === 'PHOTO');
  if (photo?.status === 'VERIFIED') return; // sudah diverifikasi di uji sebelumnya
  await assert.rejects(
    () => service.getCardData('2026101001', caller),
    /Foto profil belum terverifikasi/,
  );
});
