import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ForbiddenException } from '@nestjs/common';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { HrisEmployeeProfile } from '../siakad.types';
import {
  computeTotalSks,
  convertScoreWithBands,
  MasterDataService,
  validateGradeBands,
} from './master-data.service';

const defaultBands = [
  { letterGrade: 'A', minScore: 85, maxScore: 100, gradePoint: 4.0 },
  { letterGrade: 'B', minScore: 70, maxScore: 84.99, gradePoint: 3.0 },
  { letterGrade: 'E', minScore: 0, maxScore: 69.99, gradePoint: 0 },
];

test('total SKS mata kuliah adalah jumlah teori, praktikum, dan lapangan', () => {
  assert.equal(computeTotalSks({ theorySks: 2, practicumSks: 1, fieldSks: 0 }), 3);
  assert.equal(computeTotalSks({ theorySks: 1, practicumSks: 1, fieldSks: 2 }), 4);
  assert.equal(computeTotalSks({}), 0);
});

test('validasi skala nilai menolak rentang tumpang tindih dan huruf ganda', () => {
  assert.doesNotThrow(() => validateGradeBands(defaultBands));

  assert.throws(
    () =>
      validateGradeBands([
        ...defaultBands,
        { letterGrade: 'A', minScore: 0, maxScore: 10, gradePoint: 0 },
      ]),
    /ganda/,
  );

  assert.throws(
    () =>
      validateGradeBands([
        { letterGrade: 'A', minScore: 80, maxScore: 100, gradePoint: 4 },
        { letterGrade: 'B', minScore: 70, maxScore: 80, gradePoint: 3 },
      ]),
    /tumpang tindih/,
  );

  assert.throws(
    () => validateGradeBands([{ letterGrade: 'A', minScore: 90, maxScore: 80, gradePoint: 4 }]),
    /minimum tidak melebihi maksimum/,
  );
});

function simpegProfile(employeeId: string, roleCode: string): HrisEmployeeProfile {
  return {
    employeeId,
    fullNameWithTitles: employeeId,
    nidnOrNip: '0401018501',
    employmentStatus: 'AKTIF',
    activePositions: [
      {
        roleCode,
        positionCode: `JAB_${roleCode}`,
        positionName: roleCode,
        skNumber: 'SK/1/2026',
        scopeType: 'UNIVERSITAS',
        scopeUnitId: null,
        scopeUnitName: 'Universitas',
      },
    ],
  };
}

const simpegProfiles: Record<string, HrisEmployeeProfile> = {
  'emp-super': simpegProfile('emp-super', 'SUPER_ADMIN'),
  'emp-kaprodi': simpegProfile('emp-kaprodi', 'KAPRODI'),
};

let simpegServer: ReturnType<typeof createServer>;
let simpegClient: HrisRestClient;

before(async () => {
  simpegServer = createServer((req, res) => {
    const match = /^\/api\/v1\/employees\/([^/]+)\/roles$/.exec(req.url ?? '');
    const found = match ? simpegProfiles[decodeURIComponent(match[1])] : undefined;
    if (found) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(found));
      return;
    }
    res.writeHead(404);
    res.end('{}');
  });
  await new Promise<void>((resolve) => simpegServer.listen(0, '127.0.0.1', resolve));
  const port = (simpegServer.address() as AddressInfo).port;
  simpegClient = new HrisRestClient(`http://127.0.0.1:${port}/api/v1`, 'test-key');
});

after(() => {
  simpegServer.close();
});

test('profil kampus hanya boleh diubah Super Admin (SSO atau jabatan SIMPEG)', async () => {
  let upserts = 0;
  const repoStub = {
    isEnabled: () => true,
    upsertInstitution: async (input: Record<string, unknown>) => {
      upserts += 1;
      return { name: 'Kampus Uji', ...input };
    },
  };
  const service = new MasterDataService(repoStub as never, simpegClient);

  // Peran SSO SUPER_ADMIN dan jabatan SIMPEG SUPER_ADMIN lolos.
  await service.upsertInstitution({ name: 'Kampus Uji' }, { employeeId: 'emp-kaprodi', roles: ['SUPER_ADMIN'] });
  await service.upsertInstitution({ name: 'Kampus Uji' }, { employeeId: 'emp-super', roles: ['DOSEN'] });
  assert.equal(upserts, 2);

  // Kaprodi/dosen dan pemanggil tanpa login ditolak, data tidak tersimpan.
  await assert.rejects(
    service.upsertInstitution({ name: 'Kampus Uji' }, { employeeId: 'emp-kaprodi', roles: ['KAPRODI'] }),
    ForbiddenException,
  );
  await assert.rejects(service.upsertInstitution({ name: 'Kampus Uji' }), ForbiddenException);
  assert.equal(upserts, 2);
});

test('konversi nilai memakai skala nilai kampus yang diatur', () => {
  assert.deepEqual(convertScoreWithBands(88, defaultBands), { letterGrade: 'A', gradePoint: 4 });
  assert.deepEqual(convertScoreWithBands(72, defaultBands), { letterGrade: 'B', gradePoint: 3 });
  assert.deepEqual(convertScoreWithBands(50, defaultBands), { letterGrade: 'E', gradePoint: 0 });
  assert.equal(convertScoreWithBands(101, defaultBands), null);
});
