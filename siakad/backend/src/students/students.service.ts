import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { SiakadPgRepository } from '../siakad.pg.repository';
import { SsoCaller } from '../siakad.types';
import { HrisRestClient } from '../integrations/hris-rest.client';

export interface StudentRecord {
  nim: string;
  registrationNo: string | null;
  admissionPath: 'SNBP' | 'SNBT' | 'MANDIRI' | 'RPL' | 'PINDAHAN';
  academicSemesterCode: string;
  studyProgramCode: string;
  studyProgramId?: string;
  studyProgramExternalCode?: string | null;
  advisorExternalEmployeeId?: string | null;
  studyProgramName: string;
  nik: string;
  nisn?: string;
  fullName: string;
  email: string;
  motherMaidenName: string;
  status: 'AKTIF' | 'CUTI' | 'LULUS' | 'DO';
  enrolledAtIso: string;
}

@Injectable()
export class StudentsService {
  private readonly students = new Map<string, StudentRecord>([
    [
      '2026101001',
      {
        nim: '2026101001',
        registrationNo: null,
        admissionPath: 'SNBT',
        academicSemesterCode: '20261',
        studyProgramCode: '55201',
        studyProgramId: 'prodi-ti',
        studyProgramExternalCode: 'prodi-ti',
        advisorExternalEmployeeId: 'emp-budi-001',
        studyProgramName: 'Teknik Informatika',
        nik: '3201012005070001',
        nisn: '0071234567',
        fullName: 'Siti Aminah',
        email: 'siti.aminah@kampus.ac.id',
        motherMaidenName: 'Aminah',
        status: 'AKTIF',
        enrolledAtIso: '2026-08-01T00:00:00.000Z',
      },
    ],
  ]);

  constructor(
    @Optional() private readonly pgRepo?: SiakadPgRepository,
    @Optional() private readonly hrisRestClient?: HrisRestClient,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  async listStudents(caller?: SsoCaller, internal = false): Promise<StudentRecord[]> {
    const all = this.usePg()
      ? await this.pgRepo!.listStudents()
      : Array.from(this.students.values());
    if (internal) return all;
    const active = caller?.activeRoleFamily?.trim().toUpperCase();
    const hasIdentity = Boolean(caller?.employeeId || caller?.nim || (caller?.roles?.length ?? 0) > 0 || active);
    if (!caller || !hasIdentity) return all; // mode demo tanpa login

    const applyFamily = async (family: string | undefined): Promise<StudentRecord[] | null> => {
      if (family === 'MAHASISWA') {
        return caller.nim ? all.filter((s) => s.nim === caller.nim) : [];
      }
      if (family === 'SUPER_ADMIN' || family === 'AKADEMIK') return all;
      if (family === 'PRODI') {
        let scopeKeys: Array<string | null> = [];
        if (this.hrisRestClient && caller.employeeId) {
          const scopes = await this.hrisRestClient.getProgramManagerScopes(caller.employeeId);
          scopeKeys = scopes.map((s) => s.scopeUnitId);
        } else {
          scopeKeys = caller.roleGrants?.find((g) => g.family === 'PRODI')?.scopeUnitIds ?? [];
        }
        if (scopeKeys.some((k) => k === null)) return all;
        const keys = new Set(scopeKeys.filter(Boolean) as string[]);
        return all.filter((s) =>
          [s.studyProgramId, s.studyProgramExternalCode, s.studyProgramCode].some(
            (v) => v && keys.has(v),
          ),
        );
      }
      if (family === 'DOSEN') {
        return caller.employeeId
          ? all.filter((s) => s.advisorExternalEmployeeId === caller.employeeId)
          : [];
      }
      return null;
    };

    const scoped = await applyFamily(active);
    if (scoped) return scoped;
    if (active) return [];

    // Tanpa konteks aktif (klien lama): tentukan keluarga dari SSO/SIMPEG.
    const roles = caller.roles ?? [];
    if (roles.includes('MAHASISWA')) return caller.nim ? all.filter((s) => s.nim === caller.nim) : [];
    if (roles.some((r) => ['SUPER_ADMIN', 'ADMIN_AKADEMIK', 'KABIRO', 'KABAG', 'KASUBAG'].includes(r.toUpperCase()))) return all;
    if (this.hrisRestClient && caller.employeeId) {
      const grants = await this.hrisRestClient.getRoleGrants(caller);
      for (const grant of grants) {
        const result = await applyFamily(grant.family);
        if (result) return result;
      }
    }
    return [];
  }

  async enrollFromPmb(input: {
    registrationNo: string;
    admissionPath: StudentRecord['admissionPath'];
    academicSemesterCode: string;
    targetProdiCode: string;
    targetProdiName: string;
    nik: string;
    nisn?: string;
    fullName: string;
    email: string;
    motherMaidenName: string;
  }): Promise<StudentRecord> {
    if (!input.nik || !input.motherMaidenName || !input.targetProdiCode) {
      throw new BadRequestException(
        'Data wajib PDDikti (NIK, nama ibu kandung, kode prodi) tidak lengkap',
      );
    }

    if (this.usePg()) {
      return this.pgRepo!.enrollFromPmb(input);
    }

    const existing = Array.from(this.students.values()).find(
      (s) => s.registrationNo === input.registrationNo,
    );
    if (existing) {
      return existing;
    }

    const year = input.academicSemesterCode.slice(0, 4);
    const sameBatchCount = Array.from(this.students.values()).filter(
      (s) =>
        s.studyProgramCode === input.targetProdiCode &&
        s.academicSemesterCode.startsWith(year),
    ).length;
    const seq = String(sameBatchCount + 1).padStart(3, '0');
    const nim = `${year}${input.targetProdiCode}${seq}`;

    const student: StudentRecord = {
      nim,
      registrationNo: input.registrationNo,
      admissionPath: input.admissionPath,
      academicSemesterCode: input.academicSemesterCode,
      studyProgramCode: input.targetProdiCode,
      studyProgramName: input.targetProdiName,
      nik: input.nik,
      nisn: input.nisn,
      fullName: input.fullName,
      email: input.email,
      motherMaidenName: input.motherMaidenName,
      status: 'AKTIF',
      enrolledAtIso: new Date().toISOString(),
    };

    this.students.set(nim, student);
    return student;
  }
}
