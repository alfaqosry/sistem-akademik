export type PaymentMode = 'MOCK' | 'BRI_SANDBOX' | 'BRI_PRODUCTION';
export type LmsMode = 'GOOGLE_CLASSROOM' | 'INTERNAL_LMS';
export type SlimsMode = 'MOCK' | 'REST_PLUGIN' | 'DB_READONLY';
export type ScopeType = 'UNIVERSITAS' | 'FAKULTAS' | 'PRODI' | 'UNIT';

export interface ScopedRoleClaim {
  roleCode: string;
  positionCode: string;
  positionName: string;
  skNumber: string;
  scopeType: ScopeType;
  scopeUnitId: string | null;
  scopeUnitName: string;
}

export interface HrisEmployeeProfile {
  employeeId: string;
  fullNameWithTitles: string;
  nidnOrNip: string;
  employmentStatus: 'AKTIF' | 'TUGAS_BELAJAR' | 'CUTI' | 'PENSIUN' | 'NON_AKTIF';
  activePositions: ScopedRoleClaim[];
  /** Pas foto di SIMPEG (sumber tunggal foto pegawai/dosen); null bila belum ada. */
  photoDocumentId?: string | null;
  email?: string | null;
  employeeKind?: string | null;
  homebaseUnitName?: string | null;
}

/** Identitas pemanggil dari token SSO (diset guard ke req.ssoUser). */
export interface SsoCaller {
  sub?: string;
  employeeId?: string;
  roles?: string[];
  username?: string;
  email?: string;
  nim?: string;
  /** Konteks peran aktif yang dipilih pengguna (header x-active-role-family). */
  activeRoleFamily?: string;
  roleGrants?: Array<{
    family: string;
    label: string;
    sourceRoles: string[];
    scopeUnitIds: string[];
    scopeUnitNames: string[];
  }>;
}

export type OutboxEventName =
  | 'pmb.daftar_ulang.lunas'
  | 'keuangan.tagihan.terbayar'
  | 'akademik.krs.disetujui_pa'
  | 'akademik.presensi.tersimpan'
  | 'akademik.nilai.dikunci'
  | 'akademik.lulusan.yudisium';
