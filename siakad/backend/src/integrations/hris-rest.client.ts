import {
  ForbiddenException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HrisEmployeeProfile, ScopedRoleClaim, SsoCaller } from '../siakad.types';
import {
  buildRoleGrants,
  hasRoleFamily,
  isCampusAcademicRole,
  RoleFamily,
  RoleGrant,
} from '../auth/role-context';

export const SUPER_ADMIN_ROLE = 'SUPER_ADMIN';

export function hasSuperAdminSsoRole(caller: { roles?: string[] } | undefined): boolean {
  return (caller?.roles ?? []).includes(SUPER_ADMIN_ROLE);
}

export interface LecturerOption {
  employeeId: string;
  fullName: string;
  nidnOrNip: string | null;
  employmentStatus: string;
  employeeKind: string | null;
  homebaseUnitCode: string | null;
  homebaseUnitName: string | null;
  roles: string[];
}

interface SimpegEmployeeListItem extends HrisEmployeeProfile {
  employeeKind?: string | null;
  homebaseUnitCode?: string | null;
  homebaseUnitName?: string | null;
}

@Injectable()
export class HrisRestClient {
  private readonly cache = new Map<string, HrisEmployeeProfile>();
  private readonly cacheFetchedAt = new Map<string, number>();

  constructor(
    @Optional() private readonly baseUrlOverride?: string,
    @Optional() private readonly apiKeyOverride?: string,
  ) {}

  private getBaseUrl(): string {
    return (
      this.baseUrlOverride ??
      process.env.HRIS_REST_API_URL ??
      'http://localhost:4002/api/v1'
    );
  }

  private getApiKey(): string {
    return (
      this.apiKeyOverride ??
      process.env.HRIS_SERVICE_API_KEY ??
      'kampus-internal-rest-key'
    );
  }

  upsertCacheFromWebhook(profile: HrisEmployeeProfile): void {
    this.cache.set(profile.employeeId, profile);
  }

  getCachedProfile(employeeId: string): HrisEmployeeProfile | undefined {
    return this.cache.get(employeeId);
  }

  /**
   * Seluruh peran efektif akun ini: gabungan peran SSO dan jabatan
   * aktif di SIMPEG. Dipakai guard dan pemilih konteks peran.
   */
  /**
   * Cari pegawai SIMPEG dari email token bila klaim employeeId tidak ada
   * (Keycloak versi ini tidak selalu menyimpan atribut baru di token).
   */
  async findEmployeeIdByEmail(email: string | undefined): Promise<string | undefined> {
    const target = email?.trim().toLowerCase();
    if (!target) return undefined;
    for (const profile of this.cache.values()) {
      if ((profile as { email?: string }).email?.toLowerCase() === target) {
        return profile.employeeId;
      }
    }
    try {
      const res = await fetch(`${this.getBaseUrl()}/employees`, {
        headers: { 'x-service-api-key': this.getApiKey() },
      });
      if (!res.ok) return undefined;
      const items = (await res.json()) as Array<HrisEmployeeProfile & { email?: string }>;
      for (const item of Array.isArray(items) ? items : []) {
        this.cache.set(item.employeeId, item);
        this.cacheFetchedAt.set(item.employeeId, Date.now());
        if (item.email?.toLowerCase() === target) return item.employeeId;
      }
    } catch {
      return undefined;
    }
    return undefined;
  }

  async getRoleGrants(caller: SsoCaller | undefined): Promise<RoleGrant[]> {
    const employeeId =
      caller?.employeeId?.trim() ?? (await this.findEmployeeIdByEmail(caller?.email));
    if (employeeId) {
      try {
        const profile = await this.fetchEmployeeRoles(employeeId);
        if (profile.employmentStatus === 'AKTIF') {
          return buildRoleGrants({
            ssoRoles: caller?.roles,
            nim: caller?.nim,
            positions: profile.activePositions ?? [],
          });
        }
      } catch {
        // SIMPEG tidak terjangkau: pakai peran SSO yang sudah ada.
      }
    }
    return buildRoleGrants({ ssoRoles: caller?.roles, nim: caller?.nim });
  }

  /** Apakah akun ini memang memiliki keluarga peran yang diminta? */
  async hasRoleFamily(caller: SsoCaller | undefined, family: RoleFamily): Promise<boolean> {
    const grants = await this.getRoleGrants(caller);
    return hasRoleFamily(grants, family);
  }

  /**
   * Memastikan konteks peran aktif diizinkan untuk suatu aksi. Bila
   * konteks aktif diset (dari header guard), konteks itu wajib ada di
   * daftar peran akun ini menurut SSO/SIMPEG dan termasuk keluarga
   * yang diizinkan. Tanpa konteks aktif, perilaku lama dipertahankan
   * agar klien lama dan mode demo tidak berubah.
   */
  async assertActiveRole(
    caller: SsoCaller | undefined,
    allowedFamilies: RoleFamily[],
    action: string,
  ): Promise<void> {
    const active = caller?.activeRoleFamily?.trim().toUpperCase() as RoleFamily | undefined;
    if (!active) return;
    if (!allowedFamilies.includes(active)) {
      throw new ForbiddenException(
        `Akses ditolak: konteks peran aktif ${active} tidak boleh ${action}. Beralihlah ke konteks ${allowedFamilies.join(' atau ')}.`,
      );
    }
    if (!(await this.hasRoleFamily(caller, active))) {
      throw new ForbiddenException(
        `Akses ditolak: akun ini tidak memiliki peran ${active} sehingga tidak dapat ${action} sebagai peran itu.`,
      );
    }
  }

  /**
   * Memastikan pemanggil adalah Super Admin atau staf Akademik dalam
   * konteks aktifnya. Tanpa login SSO sama sekali mengikuti mode demo
   * yang sudah ada (lolos), kecuali bila token membawa peran nonkampus.
   */
  async assertCampusAcademic(
    caller: SsoCaller | undefined,
    action = 'mengubah data induk kampus',
  ): Promise<void> {
    const active = caller?.activeRoleFamily?.trim().toUpperCase() as RoleFamily | undefined;
    if (active) {
      if (active !== 'SUPER_ADMIN' && active !== 'AKADEMIK') {
        throw new ForbiddenException(
          `Akses ditolak: hanya Super Admin atau Akademik yang boleh ${action}. Konteks aktif Anda ${active}; beralihlah ke konteks Akademik.`,
        );
      }
      if (await this.hasRoleFamily(caller, active)) return;
      throw new ForbiddenException(
        `Akses ditolak: akun ini tidak memiliki peran ${active} sehingga tidak dapat ${action}.`,
      );
    }
    const roles = caller?.roles ?? [];
    if (roles.some((r) => isCampusAcademicRole(r))) return;
    const employeeId = caller?.employeeId?.trim();
    if (!employeeId) {
      if (roles.length === 0) return; // mode demo tanpa login
      throw new ForbiddenException(
        `Akses ditolak: hanya Super Admin atau Akademik yang boleh ${action}.`,
      );
    }
    const profile = await this.fetchEmployeeRoles(employeeId);
    if (profile.employmentStatus !== 'AKTIF') {
      throw new ForbiddenException(
        `Akses ditolak: hanya Super Admin atau Akademik yang boleh ${action}. Pegawai berstatus ${profile.employmentStatus}.`,
      );
    }
    const grants = buildRoleGrants({ ssoRoles: roles, positions: profile.activePositions ?? [] });
    if (hasRoleFamily(grants, 'SUPER_ADMIN') || hasRoleFamily(grants, 'AKADEMIK')) return;
    throw new ForbiddenException(
      `Akses ditolak: hanya Super Admin atau Akademik yang boleh ${action}.`,
    );
  }

  async fetchEmployeeRoles(employeeId: string): Promise<HrisEmployeeProfile> {
    const cached = this.cache.get(employeeId);
    const fetchedAt = this.cacheFetchedAt.get(employeeId) ?? 0;
    if (cached && Date.now() - fetchedAt < 60_000) return cached;
    const url = `${this.getBaseUrl()}/employees/${encodeURIComponent(employeeId)}/roles`;
    try {
      const res = await fetch(url, {
        headers: {
          'x-service-api-key': this.getApiKey(),
        },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const profile = (await res.json()) as HrisEmployeeProfile;
      this.cache.set(profile.employeeId, profile);
      this.cacheFetchedAt.set(profile.employeeId, Date.now());
      return profile;
    } catch (error) {
      const cached = this.cache.get(employeeId);
      if (cached) {
        return cached;
      }
      throw new ServiceUnavailableException(
        `Gagal menghubungi REST API manajemen-pegawai (${url}): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /**
   * Daftar dosen aktif dari SIMPEG untuk select pengampu/PA/Kaprodi/Dekan.
   * Bila SIMPEG tidak terjangkau, memakai profil yang pernah diambil (cache memori).
   */
  async listLecturers(): Promise<LecturerOption[]> {
    const url = `${this.getBaseUrl()}/employees`;
    try {
      const res = await fetch(url, {
        headers: { 'x-service-api-key': this.getApiKey() },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const items = (await res.json()) as SimpegEmployeeListItem[];
      const options: LecturerOption[] = [];
      for (const item of Array.isArray(items) ? items : []) {
        this.cache.set(item.employeeId, item);
        const roles = (item.activePositions ?? []).map((p) => p.roleCode);
        const isLecturer =
          item.employeeKind === 'DOSEN' || roles.includes('DOSEN') || roles.includes('KAPRODI');
        if (item.employmentStatus !== 'AKTIF' || !isLecturer) continue;
        options.push({
          employeeId: item.employeeId,
          fullName: item.fullNameWithTitles,
          nidnOrNip: item.nidnOrNip ?? null,
          employmentStatus: item.employmentStatus,
          employeeKind: item.employeeKind ?? null,
          homebaseUnitCode: item.homebaseUnitCode ?? null,
          homebaseUnitName: item.homebaseUnitName ?? null,
          roles,
        });
      }
      return options.sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
    } catch {
      return Array.from(this.cache.values())
        .filter(
          (p) =>
            p.employmentStatus === 'AKTIF' &&
            (p.activePositions ?? []).some((c) => ['DOSEN', 'KAPRODI'].includes(c.roleCode)),
        )
        .map((p) => ({
          employeeId: p.employeeId,
          fullName: p.fullNameWithTitles,
          nidnOrNip: p.nidnOrNip ?? null,
          employmentStatus: p.employmentStatus,
          employeeKind: null,
          homebaseUnitCode: null,
          homebaseUnitName: null,
          roles: (p.activePositions ?? []).map((c) => c.roleCode),
        }))
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
    }
  }

  /** Jabatan SIMPEG yang boleh mengelola struktur kurikulum & jadwal prodinya sendiri. */
  static readonly PROGRAM_MANAGER_ROLES = ['KAPRODI', 'SEKPRODI', 'STAF_PRODI'];

  /**
   * Daftar cakupan prodi yang dikelola pegawai ini menurut SIMPEG
   * (jabatan KAPRODI/SEKPRODI). Kosong bila tidak memegang jabatan itu.
   */
  async getProgramManagerScopes(
    employeeId: string,
  ): Promise<Array<{ roleCode: string; scopeUnitId: string | null; scopeUnitName: string }>> {
    const profile = await this.fetchEmployeeRoles(employeeId);
    if (profile.employmentStatus !== 'AKTIF') return [];
    return (profile.activePositions ?? [])
      .filter((c) => HrisRestClient.PROGRAM_MANAGER_ROLES.includes(c.roleCode))
      .map((c) => ({
        roleCode: c.roleCode,
        scopeUnitId: c.scopeUnitId,
        scopeUnitName: c.scopeUnitName,
      }));
  }

  /**
   * Memastikan pemanggil adalah Kaprodi/Sekretaris Prodi untuk programKey ini
   * (atau Admin Akademik). Bila tidak ada employeeId (mode tanpa login SSO),
   * pemeriksaan dilewati mengikuti perilaku guard yang sudah ada.
   */
  async assertCanManageProgram(
    caller: SsoCaller | undefined,
    programKey: string,
    action = 'mengelola struktur kurikulum dan jadwal prodi ini',
  ): Promise<void> {
    const employeeId = caller?.employeeId?.trim();
    const active = caller?.activeRoleFamily?.trim().toUpperCase() as RoleFamily | undefined;
    if (active) {
      if (active === 'SUPER_ADMIN' || active === 'AKADEMIK') {
        await this.assertCampusAcademic(caller, action);
        return;
      }
      if (active !== 'PRODI') {
        throw new ForbiddenException(
          `Akses ditolak: konteks aktif ${active} tidak boleh ${action}. Beralihlah ke konteks Prodi, Akademik, atau Super Admin.`,
        );
      }
      if (!employeeId) {
        if ((caller?.roles ?? []).some((r) => ['KAPRODI', 'SEKPRODI', 'STAF_PRODI'].includes(r.toUpperCase()))) return;
        throw new ForbiddenException(
          `Akses ditolak: akun ini tidak mempunyai jabatan prodi di SIMPEG sehingga tidak dapat ${action}.`,
        );
      }
      // Lanjut ke pemeriksaan cakupan jabatan prodi di bawah.
    } else {
      if (!employeeId) return;
      if ((caller?.roles ?? []).some((r) => isCampusAcademicRole(r))) return;
    }
    const scopes = await this.getProgramManagerScopes(employeeId);
    const allowed = scopes.some(
      (s) => s.scopeUnitId === null || s.scopeUnitId === programKey,
    );
    if (!allowed) {
      const held =
        scopes.length > 0
          ? scopes.map((s) => `${s.roleCode} (${s.scopeUnitName})`).join(', ')
          : 'tidak memiliki jabatan Kaprodi/Sekretaris Prodi/Staf Prodi';
      throw new ForbiddenException(
        `Akses ditolak: hanya Kaprodi/Sekretaris Prodi/Staf Prodi program ${programKey} atau Akademik/Super Admin yang boleh ${action}. Jabatan Anda di SIMPEG: ${held}.`,
      );
    }
  }

  /**
   * Memastikan pemanggil adalah Super Admin: peran SSO SUPER_ADMIN, atau
   * jabatan aktif di SIMPEG dengan roleCode SUPER_ADMIN. Tanpa keduanya
   * (termasuk tanpa login SSO) akses ditolak.
   */
  async assertSuperAdmin(
    caller: SsoCaller | undefined,
    action = 'mengubah profil kampus',
  ): Promise<void> {
    const active = caller?.activeRoleFamily?.trim().toUpperCase();
    if (active && active !== SUPER_ADMIN_ROLE) {
      throw new ForbiddenException(
        `Akses ditolak: hanya Super Admin yang boleh ${action}. Konteks aktif Anda ${active}; beralihlah ke konteks Super Admin.`,
      );
    }
    if (hasSuperAdminSsoRole(caller)) return;
    const employeeId = caller?.employeeId?.trim();
    if (employeeId) {
      try {
        await this.verifyEmployeeRole(employeeId, [SUPER_ADMIN_ROLE]);
        return;
      } catch (err) {
        if (err instanceof ForbiddenException) {
          throw new ForbiddenException(
            `Akses ditolak: hanya Super Admin yang boleh ${action}. ` +
              'Login SSO dengan peran SUPER_ADMIN atau pegang jabatan SIMPEG SUPER_ADMIN.',
          );
        }
        throw err;
      }
    }
    throw new ForbiddenException(
      `Akses ditolak: hanya Super Admin yang boleh ${action}. ` +
        'Silakan login SSO dengan peran SUPER_ADMIN terlebih dahulu.',
    );
  }

  /**
   * Memastikan pegawai berstatus AKTIF dan memegang salah satu role yang diizinkan
   * pada cakupan unit yang sesuai (atau UNIVERSITAS).
   */
  async verifyEmployeeRole(
    employeeId: string,
    allowedRoles: string[],
    scopeUnitId?: string,
  ): Promise<{ profile: HrisEmployeeProfile; claim: ScopedRoleClaim; positionLabel: string }> {
    const profile = await this.fetchEmployeeRoles(employeeId);
    if (profile.employmentStatus !== 'AKTIF') {
      throw new ForbiddenException(
        `Pegawai ${profile.fullNameWithTitles} berstatus ${profile.employmentStatus}`,
      );
    }

    const matchingClaim = profile.activePositions.find(
      (claim) =>
        allowedRoles.includes(claim.roleCode) &&
        (!scopeUnitId ||
          claim.scopeType === 'UNIVERSITAS' ||
          claim.scopeUnitId === scopeUnitId),
    );

    if (!matchingClaim) {
      throw new ForbiddenException(
        `Akses ditolak: ${profile.fullNameWithTitles} tidak memiliki jabatan aktif (${allowedRoles.join('/')})${scopeUnitId ? ` untuk unit ${scopeUnitId}` : ''}`,
      );
    }

    return {
      profile,
      claim: matchingClaim,
      positionLabel: `${matchingClaim.positionName} (${matchingClaim.scopeUnitName})`,
    };
  }

  /** Realisasi mengajar (BKD) milik satu dosen dari SIMPEG; kosong bila tak terjangkau. */
  async listTeachingRealizationsFor(employeeId: string): Promise<
    Array<{
      employeeId?: string;
      semesterCode?: string;
      courseCode?: string;
      sks?: number;
      sessionsCompleted?: number;
      [key: string]: unknown;
    }>
  > {
    const url = `${this.getBaseUrl()}/teaching-realizations`;
    try {
      const res = await fetch(url, {
        headers: { 'x-service-api-key': this.getApiKey() },
      });
      if (!res.ok) return [];
      const items = (await res.json()) as Array<Record<string, unknown>>;
      return (Array.isArray(items) ? items : []).filter(
        (i) => String(i.employeeId ?? '') === employeeId,
      ) as Awaited<ReturnType<HrisRestClient['listTeachingRealizationsFor']>>;
    } catch {
      return [];
    }
  }

  async sendTeachingRealization(payload: {
    employeeId: string;
    semesterCode: string;
    courseCode: string;
    sks: number;
    sessionsCompleted: number;
  }): Promise<boolean> {
    const url = `${this.getBaseUrl()}/teaching-realizations`;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-api-key': this.getApiKey(),
        },
        body: JSON.stringify(payload),
      });
      return res.ok;
    } catch {
      return false;
    }
  }
}
