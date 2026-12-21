import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { ForbiddenException } from '@nestjs/common';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { HrisEmployeeProfile } from '../siakad.types';

function profile(employeeId: string, roleCode: string, scopeUnitId: string | null): HrisEmployeeProfile {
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
        scopeType: scopeUnitId ? 'PRODI' : 'UNIVERSITAS',
        scopeUnitId,
        scopeUnitName: scopeUnitId ?? 'Universitas',
      },
    ],
  };
}

const profiles: Record<string, HrisEmployeeProfile> = {
  'emp-kaprodi-ti': profile('emp-kaprodi-ti', 'KAPRODI', 'prodi-ti'),
  'emp-sekprodi-ti': profile('emp-sekprodi-ti', 'SEKPRODI', 'prodi-ti'),
  'emp-dosen-ti': profile('emp-dosen-ti', 'DOSEN', 'prodi-ti'),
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

test('Kaprodi dan Sekretaris Prodi boleh mengelola prodinya sendiri, tidak prodi lain', async () => {
  await client.assertCanManageProgram({ employeeId: 'emp-kaprodi-ti' }, 'prodi-ti');
  await client.assertCanManageProgram({ employeeId: 'emp-sekprodi-ti' }, 'prodi-ti');
  await assert.rejects(
    client.assertCanManageProgram({ employeeId: 'emp-sekprodi-ti' }, 'prodi-si'),
    ForbiddenException,
  );
  await assert.rejects(
    client.assertCanManageProgram({ employeeId: 'emp-dosen-ti' }, 'prodi-ti'),
    ForbiddenException,
  );
  // Admin Akademik dan mode tanpa login SSO tetap lolos.
  await client.assertCanManageProgram({ employeeId: 'emp-dosen-ti', roles: ['ADMIN_AKADEMIK'] }, 'prodi-si');
  await client.assertCanManageProgram(undefined, 'prodi-si');
  await client.assertCanManageProgram({}, 'prodi-si');
});
