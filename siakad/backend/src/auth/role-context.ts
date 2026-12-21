import { ScopedRoleClaim } from '../siakad.types';

export type RoleFamily =
  | 'SUPER_ADMIN'
  | 'AKADEMIK'
  | 'PRODI'
  | 'DOSEN'
  | 'MAHASISWA'
  | 'DEKAN'
  | 'REKTORAT'
  | 'LPM'
  | 'KEUANGAN';

export const ROLE_FAMILIES: RoleFamily[] = [
  'SUPER_ADMIN',
  'AKADEMIK',
  'PRODI',
  'DOSEN',
  'MAHASISWA',
  'DEKAN',
  'REKTORAT',
  'LPM',
  'KEUANGAN',
];

export interface RoleGrant {
  family: RoleFamily;
  label: string;
  sourceRoles: string[];
  scopeUnitIds: string[];
  scopeUnitNames: string[];
}

const FAMILY_BY_ROLE: Record<string, { family: RoleFamily; label: string }> = {
  SUPER_ADMIN: { family: 'SUPER_ADMIN', label: 'Super Admin' },
  ADMIN_AKADEMIK: { family: 'AKADEMIK', label: 'Akademik (BAAK)' },
  KABIRO: { family: 'AKADEMIK', label: 'Akademik (BAAK)' },
  KABAG: { family: 'AKADEMIK', label: 'Akademik (BAAK)' },
  KASUBAG: { family: 'AKADEMIK', label: 'Akademik (BAAK)' },
  KAPRODI: { family: 'PRODI', label: 'Prodi' },
  SEKPRODI: { family: 'PRODI', label: 'Prodi' },
  STAF_PRODI: { family: 'PRODI', label: 'Prodi' },
  DOSEN: { family: 'DOSEN', label: 'Dosen' },
  MAHASISWA: { family: 'MAHASISWA', label: 'Mahasiswa' },
  DEKAN: { family: 'DEKAN', label: 'Dekan' },
  WADEK: { family: 'DEKAN', label: 'Dekan' },
  REKTORAT: { family: 'REKTORAT', label: 'Rektorat' },
  LPM: { family: 'LPM', label: 'LPM' },
  KEUANGAN: { family: 'KEUANGAN', label: 'Keuangan' },
};

export const CAMPUS_ACADEMIC_ROLES = ['SUPER_ADMIN', 'ADMIN_AKADEMIK', 'KABIRO', 'KABAG', 'KASUBAG'];

export function familyForRole(role: string | undefined | null): RoleFamily | null {
  if (!role) return null;
  return FAMILY_BY_ROLE[role.trim().toUpperCase()]?.family ?? null;
}

export function isCampusAcademicRole(role: string | undefined | null): boolean {
  return CAMPUS_ACADEMIC_ROLES.includes((role ?? '').trim().toUpperCase());
}

function mergeInto(grants: RoleGrant[], grant: RoleGrant) {
  const existing = grants.find((g) => g.family === grant.family);
  if (!existing) {
    grants.push(grant);
    return;
  }
  for (const r of grant.sourceRoles) {
    if (!existing.sourceRoles.includes(r)) existing.sourceRoles.push(r);
  }
  for (const id of grant.scopeUnitIds) {
    if (!existing.scopeUnitIds.includes(id)) existing.scopeUnitIds.push(id);
  }
  for (const name of grant.scopeUnitNames) {
    if (!existing.scopeUnitNames.includes(name)) existing.scopeUnitNames.push(name);
  }
}

/**
 * Gabungan peran dari dua sumber: peran SSO (Keycloak) dan jabatan aktif
 * SIMPEG. Satu akun boleh mempunyai banyak grant; salah satunya menjadi
 * konteks aktif yang dipilih pengguna.
 */
export function buildRoleGrants(input: {
  ssoRoles?: string[];
  nim?: string;
  positions?: ScopedRoleClaim[];
}): RoleGrant[] {
  const grants: RoleGrant[] = [];
  for (const raw of input.ssoRoles ?? []) {
    const role = raw.trim().toUpperCase();
    const mapped = FAMILY_BY_ROLE[role];
    if (!mapped) continue;
    mergeInto(grants, {
      family: mapped.family,
      label: mapped.label,
      sourceRoles: [role],
      scopeUnitIds: [],
      scopeUnitNames: [],
    });
  }
  for (const pos of input.positions ?? []) {
    const role = (pos.roleCode ?? '').trim().toUpperCase();
    const mapped = FAMILY_BY_ROLE[role];
    if (!mapped) continue;
    mergeInto(grants, {
      family: mapped.family,
      label:
        mapped.family === 'PRODI'
          ? `Prodi — ${pos.scopeUnitName}`
          : mapped.family === 'DOSEN'
            ? 'Dosen'
            : mapped.label,
      sourceRoles: [role],
      scopeUnitIds: pos.scopeUnitId ? [pos.scopeUnitId] : [],
      scopeUnitNames: pos.scopeUnitName ? [pos.scopeUnitName] : [],
    });
  }
  if (input.nim && !grants.some((g) => g.family === 'MAHASISWA')) {
    mergeInto(grants, {
      family: 'MAHASISWA',
      label: 'Mahasiswa',
      sourceRoles: ['MAHASISWA'],
      scopeUnitIds: [input.nim],
      scopeUnitNames: [input.nim],
    });
  }
  return grants;
}

export function getRoleGrant(grants: RoleGrant[] | undefined, family: string | undefined | null): RoleGrant | null {
  if (!family) return null;
  return (grants ?? []).find((g) => g.family === family.trim().toUpperCase()) ?? null;
}

export function hasRoleFamily(grants: RoleGrant[] | undefined, family: RoleFamily): boolean {
  return Boolean(getRoleGrant(grants, family));
}

const DEFAULT_PRIORITY: RoleFamily[] = [
  'SUPER_ADMIN',
  'AKADEMIK',
  'PRODI',
  'DOSEN',
  'MAHASISWA',
  'DEKAN',
  'REKTORAT',
  'LPM',
  'KEUANGAN',
];

export function defaultRoleFamily(grants: RoleGrant[] | undefined): RoleFamily | null {
  for (const family of DEFAULT_PRIORITY) {
    if (hasRoleFamily(grants, family)) return family;
  }
  return null;
}
