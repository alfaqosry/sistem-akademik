import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { HrisEmployeeProfile } from '../siakad.types';
import { buildRoleGrants, defaultRoleFamily } from './role-context';
import { StudentsService } from '../students/students.service';

function profile(
  employeeId: string,
  positions: Array<{ roleCode: string; scopeUnitId: string | null }>,
): HrisEmployeeProfile {
  return {
    employeeId,
    fullNameWithTitles: employeeId,
    nidnOrNip: '0401018501',
    employmentStatus: 'AKTIF',
    activePositions: positions.map((p) => ({
      roleCode: p.roleCode,
      positionCode: `JAB_${p.roleCode}`,
      positionName: p.roleCode,
      skNumber: 'SK/1/2026',
      scopeType: p.scopeUnitId ? 'PRODI' : 'UNIVERSITAS',
      scopeUnitId: p.scopeUnitId,
      scopeUnitName: p.scopeUnitId ?? 'Universitas',
    })),
  };
}

const profiles: Record<string, HrisEmployeeProfile> = {
  'emp-multi': profile('emp-multi', [
    { roleCode: 'DOSEN', scopeUnitId: 'prodi-ti' },
    { roleCode: 'KAPRODI', scopeUnitId: 'prodi-ti' },
  ]),
  'emp-staf': profile('emp-staf', [{ roleCode: 'STAF_PRODI', scopeUnitId: 'prodi-ti' }]),
  'emp-kabag': profile('emp-kabag', [{ roleCode: 'KABAG', scopeUnitId: null }]),
  'emp-super': profile('emp-super', [{ roleCode: 'SUPER_ADMIN', scopeUnitId: null }]),
  'emp-budi-001': profile('emp-budi-001', [{ roleCode: 'DOSEN', scopeUnitId: 'prodi-ti' }]),
};

let server: ReturnType<typeof createServer>;
let client: HrisRestClient;

before(async () => {
  server = createServer((req, res) => {
    const match = /^\/api\/v1\/employees\/([^/]+)\/roles$/.exec(req.url ?? '');
    const found = match ? profiles[decodeURIComponent(match[1])] : undefined;
    if (found) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(found));
      return;
    }
    res.writeHead(404);
    res.end('{}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  client = new HrisRestClient(`http://127.0.0.1:${port}/api/v1`, 'test-key');
});

after(() => {
  server.close();
});

test('pemeta peran menggabungkan SSO + SIMPEG menjadi grant per keluarga', () => {
  const grants = buildRoleGrants({
    ssoRoles: ['ADMIN_AKADEMIK'],
    positions: profiles['emp-multi'].activePositions,
  });
  assert.deepEqual(
    grants.map((g) => g.family).sort(),
    ['AKADEMIK', 'DOSEN', 'PRODI'],
  );
  const prodi = grants.find((g) => g.family === 'PRODI')!;
  assert.deepEqual(prodi.scopeUnitIds, ['prodi-ti']);
  assert.equal(defaultRoleFamily(grants), 'AKADEMIK');
});

test('data induk kampus hanya untuk konteks Super Admin/Akademik', async () => {
  await client.assertCampusAcademic({ employeeId: 'emp-kabag' }, 'mengubah fakultas');
  await client.assertCampusAcademic(
    { employeeId: 'emp-multi', roles: ['ADMIN_AKADEMIK'], activeRoleFamily: 'AKADEMIK' },
    'mengubah fakultas',
  );
  await assert.rejects(
    client.assertCampusAcademic({ employeeId: 'emp-multi', activeRoleFamily: 'PRODI' }, 'mengubah fakultas'),
    ForbiddenException,
  );
  await assert.rejects(
    client.assertCampusAcademic({ employeeId: 'emp-multi', activeRoleFamily: 'DOSEN' }, 'mengubah fakultas'),
    ForbiddenException,
  );
  await assert.rejects(
    client.assertCampusAcademic({ employeeId: 'emp-dosen-tanpa', activeRoleFamily: 'AKADEMIK' }, 'mengubah fakultas'),
    ForbiddenException,
  );
  // Mode demo tanpa login tetap lolos seperti perilaku lama.
  await client.assertCampusAcademic(undefined, 'mengubah fakultas');
});

test('akun multi peran: konteks menentukan hak kelola prodi, termasuk STAF_PRODI', async () => {
  await client.assertCanManageProgram(
    { employeeId: 'emp-multi', activeRoleFamily: 'PRODI' },
    'prodi-ti',
  );
  await assert.rejects(
    client.assertCanManageProgram(
      { employeeId: 'emp-multi', activeRoleFamily: 'PRODI' },
      'prodi-si',
    ),
    ForbiddenException,
  );
  // Sebagai konteks Dosen, Budi yang juga Kaprodi tetap ditolak.
  await assert.rejects(
    client.assertCanManageProgram(
      { employeeId: 'emp-multi', activeRoleFamily: 'DOSEN' },
      'prodi-ti',
    ),
    ForbiddenException,
  );
  await client.assertCanManageProgram(
    { employeeId: 'emp-staf', activeRoleFamily: 'PRODI' },
    'prodi-ti',
  );
  await assert.rejects(
    client.assertCanManageProgram(
      { employeeId: 'emp-staf', activeRoleFamily: 'PRODI' },
      'prodi-si',
    ),
    ForbiddenException,
  );
  await client.assertCanManageProgram(
    { employeeId: 'emp-multi', roles: ['ADMIN_AKADEMIK'], activeRoleFamily: 'AKADEMIK' },
    'prodi-si',
  );
});

test('konteks yang tidak dimiliki akun ditolak', async () => {
  await client.assertActiveRole(
    { employeeId: 'emp-multi', activeRoleFamily: 'DOSEN' },
    ['DOSEN'],
    'mengisi presensi',
  );
  await assert.rejects(
    client.assertActiveRole(
      { employeeId: 'emp-multi', activeRoleFamily: 'PRODI' },
      ['DOSEN'],
      'mengisi presensi',
    ),
    ForbiddenException,
  );
  await assert.rejects(
    client.assertActiveRole(
      { employeeId: 'emp-multi', activeRoleFamily: 'KEUANGAN' },
      ['KEUANGAN'],
      'melihat tagihan',
    ),
    ForbiddenException,
  );
});

test('profil kampus hanya untuk konteks Super Admin', async () => {
  await client.assertSuperAdmin({ employeeId: 'emp-super' });
  await client.assertSuperAdmin({ employeeId: 'emp-super', activeRoleFamily: 'SUPER_ADMIN' });
  await assert.rejects(
    client.assertSuperAdmin({ employeeId: 'emp-super', activeRoleFamily: 'DOSEN' }),
    ForbiddenException,
  );
  await assert.rejects(
    client.assertSuperAdmin({ employeeId: 'emp-multi', activeRoleFamily: 'PRODI' }),
    ForbiddenException,
  );
});

test('daftar mahasiswa tersaring menurut konteks aktif', async () => {
  const service = new StudentsService(undefined, client);
  const asProdi = await service.listStudents(
    { employeeId: 'emp-multi', activeRoleFamily: 'PRODI' },
  );
  assert.equal(asProdi.length, 1);
  assert.equal(asProdi[0].nim, '2026101001');

  const asDosenLain = await service.listStudents(
    { employeeId: 'emp-multi', activeRoleFamily: 'DOSEN' },
  );
  assert.equal(asDosenLain.length, 0);

  const asPa = await service.listStudents(
    { employeeId: 'emp-budi-001', activeRoleFamily: 'DOSEN' },
  );
  assert.equal(asPa.length, 1);

  const asMahasiswa = await service.listStudents({
    nim: '2026101001',
    roles: ['MAHASISWA'],
    activeRoleFamily: 'MAHASISWA',
  });
  assert.equal(asMahasiswa.length, 1);

  const asMahasiswaLain = await service.listStudents({
    nim: '9999999999',
    roles: ['MAHASISWA'],
    activeRoleFamily: 'MAHASISWA',
  });
  assert.equal(asMahasiswaLain.length, 0);

  const asAkademik = await service.listStudents({
    employeeId: 'emp-kabag',
    activeRoleFamily: 'AKADEMIK',
  });
  assert.equal(asAkademik.length, 1);
});
