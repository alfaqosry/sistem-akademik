import { BadRequestException, ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { hasSuperAdminSsoRole, HrisRestClient, SUPER_ADMIN_ROLE } from '../integrations/hris-rest.client';
import { SsoCaller } from '../siakad.types';
import { MasterDataPgRepository } from './master-data.pg.repository';

// ---- Types ---------------------------------------------------------------
export interface InstitutionRecord {
  name: string;
  pddiktiPtCode: string | null;
  address: string | null;
  email: string | null;
  website: string | null;
  rectorName: string | null;
}
export type InstitutionInput = Partial<InstitutionRecord>;

export interface FacultyRecord {
  id: string; code: string; name: string;
  deanExternalEmployeeId: string | null; description: string | null; isActive: boolean;
}
export interface FacultyInput {
  code?: string; name?: string; deanExternalEmployeeId?: string | null;
  description?: string | null; isActive?: boolean;
}

export interface ProgramRecord {
  id: string; pddiktiCode: string; externalCode: string | null; name: string;
  degreeLevel: string; facultyId: string | null; facultyName: string | null;
  headExternalEmployeeId: string | null; accreditationStatus: string | null;
  accreditationExpiryDate: string | null; maxStudySemesters: number; isActive: boolean;
}
export interface ProgramInput {
  pddiktiCode?: string; externalCode?: string | null; name?: string; degreeLevel?: string;
  facultyId?: string | null; headExternalEmployeeId?: string | null;
  accreditationStatus?: string | null; accreditationExpiryDate?: string | null;
  maxStudySemesters?: number; isActive?: boolean;
}

export interface AcademicYearRecord {
  id: string; label: string; startYear: number; notes: string | null; isActive: boolean;
}
export interface AcademicYearInput {
  label?: string; startYear?: number; notes?: string | null; isActive?: boolean;
}

export interface SemesterRecordFull {
  code: string; name: string; type: string;
  academicYearId: string | null; academicYearLabel: string | null;
  krsStartAtIso: string | null; krsEndAtIso: string | null; krsRevisionEndAtIso: string | null; gradeLockAtIso: string | null;
  lectureStartDate: string | null; lectureEndDate: string | null;
  midtermStartDate: string | null; finalExamStartDate: string | null;
  gradeInputStartAtIso: string | null; gradeInputEndAtIso: string | null;
  isActive: boolean;
}
export interface SemesterInput {
  code?: string; name?: string; type?: string;
  academicYearId?: string | null;
  krsStartAtIso?: string | null; krsEndAtIso?: string | null; krsRevisionEndAtIso?: string | null; gradeLockAtIso?: string | null;
  lectureStartDate?: string | null; lectureEndDate?: string | null;
  midtermStartDate?: string | null; finalExamStartDate?: string | null;
  gradeInputStartAtIso?: string | null; gradeInputEndAtIso?: string | null;
  isActive?: boolean;
}

export interface CurriculumRecord {
  id: string; studyProgramId: string; studyProgramName: string;
  code: string; name: string;
  effectiveFromSemesterCode: string | null; effectiveAdmissionYear: number | null;
  status: string; description: string | null;
  totalSks: number; courseCount: number;
}
export interface CurriculumInput {
  studyProgramId?: string; code?: string; name?: string;
  effectiveFromSemesterCode?: string | null; effectiveAdmissionYear?: number | null;
  status?: string; description?: string | null;
}

export interface CourseRecord {
  id: string; curriculumId: string; curriculumCode: string;
  code: string; name: string;
  theorySks: number; practicumSks: number; fieldSks: number; totalSks: number;
  semesterOffered: number | null; courseType: string; language: string;
  description: string | null; isActive: boolean;
}
export interface CourseInput {
  curriculumId?: string; code?: string; name?: string;
  theorySks?: number; practicumSks?: number; fieldSks?: number;
  semesterOffered?: number | null; courseType?: string; language?: string;
  description?: string | null; isActive?: boolean;
}

export interface CplRecord {
  id: string; curriculumId: string; category: string; code: string;
  description: string; isActive: boolean;
}
export interface CplInput {
  curriculumId?: string; category?: string; code?: string;
  description?: string; isActive?: boolean;
}

export interface CpmkRecord {
  id: string; courseId: string; courseCode: string;
  cplId: string; cplCode: string; code: string; description: string;
  weightPercent: number | null;
}
export interface CpmkInput {
  courseId?: string; cplId?: string; code?: string;
  description?: string; weightPercent?: number | null;
}

export interface PrerequisiteRecord {
  id: string; courseId: string; courseCode: string;
  prerequisiteCourseId: string; prerequisiteCode: string; prerequisiteName: string;
  minGradePoint: number; note: string | null;
}
export interface PrerequisiteInput {
  courseId?: string; prerequisiteCourseId?: string;
  minGradePoint?: number; note?: string | null;
}

export interface EquivalenceRecord {
  id: string; fromCourseId: string; fromCode: string; fromName: string;
  toCourseId: string; toCode: string; toName: string;
  equivalencePercent: number; notes: string | null;
}
export interface EquivalenceInput {
  fromCourseId?: string; toCourseId?: string;
  equivalencePercent?: number; notes?: string | null;
}

export interface GradeBandInput {
  letterGrade: string; minScore: number; maxScore: number;
  gradePoint: number; isPassing?: boolean;
}
export interface GradeBandRecord extends GradeBandInput {
  id: string; isPassing: boolean;
}
export interface GradeScaleRecord {
  id: string; name: string; isDefault: boolean; isActive: boolean;
  allowIncomplete: boolean; allowRetake: boolean;
  effectiveFrom: string | null; description: string | null;
  bands: GradeBandRecord[];
}
export interface GradeScaleInput {
  name?: string; isDefault?: boolean; isActive?: boolean;
  allowIncomplete?: boolean; allowRetake?: boolean;
  effectiveFrom?: string | null; description?: string | null;
  bands?: GradeBandInput[];
}

export interface StudentBiodataRecord {
  nim: string; fullName: string; nik: string; nisn: string | null;
  email: string; motherMaidenName: string;
  placeOfBirth: string | null; dateOfBirth: string | null;
  gender: string | null; religion: string | null; address: string | null; phone: string | null;
  highSchoolOrigin: string | null; highSchoolGraduationYear: number | null;
  admissionPath: string | null; uktGroup: number | null; isKipKuliah: boolean;
  advisorExternalEmployeeId: string | null;
  curriculumId: string | null; curriculumCode: string | null;
  studyProgramName: string; status: string;
}
export interface StudentBiodataInput {
  fullName?: string | null; nik?: string | null; nisn?: string | null;
  motherMaidenName?: string | null; email?: string | null;
  placeOfBirth?: string | null; dateOfBirth?: string | null;
  gender?: string | null; religion?: string | null; address?: string | null; phone?: string | null;
  highSchoolOrigin?: string | null; highSchoolGraduationYear?: number | null;
  uktGroup?: number | null; isKipKuliah?: boolean;
  advisorExternalEmployeeId?: string | null; curriculumId?: string | null;
}

// ---- Pure validation helpers (dipakai di service dan test) ---------------
export function computeTotalSks(input: { theorySks?: number; practicumSks?: number; fieldSks?: number }): number {
  return (input.theorySks ?? 0) + (input.practicumSks ?? 0) + (input.fieldSks ?? 0);
}

export function validateGradeBands(bands: GradeBandInput[]): void {
  const letters = new Set<string>();
  for (const b of bands) {
    const letter = (b.letterGrade ?? '').trim().toUpperCase();
    if (!letter) throw new BadRequestException('Huruf mutu pada skala nilai wajib diisi');
    if (letters.has(letter)) throw new BadRequestException(`Huruf mutu ${letter} ganda pada skala nilai`);
    letters.add(letter);
    if (b.minScore == null || b.maxScore == null || Number.isNaN(b.minScore) || Number.isNaN(b.maxScore)) {
      throw new BadRequestException(`Rentang nilai huruf ${letter} wajib berupa angka`);
    }
    if (b.minScore < 0 || b.maxScore > 100 || b.minScore > b.maxScore) {
      throw new BadRequestException(`Rentang nilai huruf ${letter} harus di antara 0 dan 100 dengan minimum tidak melebihi maksimum`);
    }
    if (b.gradePoint == null || b.gradePoint < 0 || b.gradePoint > 4) {
      throw new BadRequestException(`Bobot huruf ${letter} harus di antara 0 dan 4`);
    }
  }
  const sorted = [...bands].sort((a, b) => a.minScore - b.minScore);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].minScore <= sorted[i - 1].maxScore) {
      throw new BadRequestException(
        `Rentang nilai huruf ${sorted[i - 1].letterGrade} dan ${sorted[i].letterGrade} tumpang tindih`,
      );
    }
  }
}

export function convertScoreWithBands(
  score: number,
  bands: GradeBandInput[],
): { letterGrade: string; gradePoint: number } | null {
  const found = bands.find((b) => score >= b.minScore && score <= b.maxScore);
  if (!found) return null;
  return { letterGrade: found.letterGrade.toUpperCase(), gradePoint: found.gradePoint };
}

// ---- Service ---------------------------------------------------------------
@Injectable()
export class MasterDataService {
  constructor(
    @Optional() private readonly repo?: MasterDataPgRepository,
    @Optional() private readonly hrisRestClient?: HrisRestClient,
  ) {}

  /**
   * Struktur kurikulum (kurikulum, MK, CPL/CPMK, prasyarat, ekuivalensi)
   * hanya boleh diubah Kaprodi/Sekretaris Prodi pemilik prodi itu
   * menurut jabatan di SIMPEG, atau Admin Akademik.
   */
  private async assertCanManage(caller: SsoCaller | undefined, programKey: string | null | undefined) {
    if (!programKey || !this.hrisRestClient) return;
    await this.hrisRestClient.assertCanManageProgram(caller, programKey);
  }

  /**
   * Data induk kampus (fakultas, prodi, tahun akademik, semester, skala
   * nilai) hanya boleh diubah Super Admin atau staf Akademik dalam
   * konteks aktifnya. Tanpa login SSO mengikuti mode demo yang ada.
   */
  private async assertCampus(caller: SsoCaller | undefined, action: string) {
    if (this.hrisRestClient) {
      await this.hrisRestClient.assertCampusAcademic(caller, action);
      return;
    }
    const roles = caller?.roles ?? [];
    if (roles.length === 0) return;
    if (roles.some((r) => ['SUPER_ADMIN', 'ADMIN_AKADEMIK', 'KABIRO', 'KABAG', 'KASUBAG'].includes(r.toUpperCase()))) return;
    throw new ForbiddenException(`Akses ditolak: hanya Super Admin atau Akademik yang boleh ${action}.`);
  }

  private requireRepo(): MasterDataPgRepository {
    if (!this.repo?.isEnabled()) {
      throw new BadRequestException('Database SIAKAD belum aktif untuk Data Induk');
    }
    return this.repo;
  }

  getInstitution() { return this.requireRepo().getInstitution(); }

  /**
   * Profil kampus hanya boleh diisi/diubah Super Admin (peran SSO
   * SUPER_ADMIN atau jabatan SIMPEG SUPER_ADMIN).
   */
  async upsertInstitution(input: InstitutionInput, caller?: SsoCaller) {
    if (this.hrisRestClient) {
      await this.hrisRestClient.assertSuperAdmin(caller);
    } else if (!hasSuperAdminSsoRole(caller)) {
      throw new ForbiddenException(
        `Akses ditolak: hanya Super Admin (${SUPER_ADMIN_ROLE}) yang boleh mengubah profil kampus.`,
      );
    }
    return this.requireRepo().upsertInstitution(input);
  }

  listFaculties() { return this.requireRepo().listFaculties(); }
  async createFaculty(input: FacultyInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah data fakultas');
    return this.requireRepo().createFaculty(input);
  }
  async updateFaculty(id: string, input: FacultyInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah data fakultas');
    return this.requireRepo().updateFaculty(id, input);
  }
  async deactivateFaculty(id: string, caller?: SsoCaller) {
    await this.assertCampus(caller, 'menonaktifkan fakultas');
    return this.requireRepo().deactivateFaculty(id);
  }

  listPrograms() { return this.requireRepo().listPrograms(); }
  async createProgram(input: ProgramInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah data program studi');
    return this.requireRepo().createProgram(input);
  }
  async updateProgram(id: string, input: ProgramInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah data program studi');
    return this.requireRepo().updateProgram(id, input);
  }
  async deactivateProgram(id: string, caller?: SsoCaller) {
    await this.assertCampus(caller, 'menonaktifkan program studi');
    return this.requireRepo().deactivateProgram(id);
  }

  listAcademicYears() { return this.requireRepo().listAcademicYears(); }
  async createAcademicYear(input: AcademicYearInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah tahun akademik');
    return this.requireRepo().createAcademicYear(input);
  }
  async updateAcademicYear(id: string, input: AcademicYearInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah tahun akademik');
    return this.requireRepo().updateAcademicYear(id, input);
  }

  listSemesters() { return this.requireRepo().listSemestersFull(); }
  async createSemester(input: SemesterInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah semester dan periodenya');
    return this.requireRepo().createSemester(input);
  }
  async updateSemester(code: string, input: SemesterInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah semester dan periodenya');
    return this.requireRepo().updateSemester(code, input);
  }

  private async assertProdiRead(caller: SsoCaller | undefined, programKey: string | null | undefined, action: string) {
    if ((caller?.activeRoleFamily ?? '').toUpperCase() !== 'PRODI') return;
    if (!programKey || !this.hrisRestClient) return;
    await this.hrisRestClient.assertCanManageProgram(caller, programKey, action);
  }

  async listCurricula(programId?: string, caller?: SsoCaller) {
    if (programId) {
      await this.assertProdiRead(
        caller,
        await this.requireRepo().resolveProgramKeyByProgramId(programId),
        'melihat kurikulum prodi ini',
      );
      return this.requireRepo().listCurricula(programId);
    }
    const all = await this.requireRepo().listCurricula(undefined);
    if ((caller?.activeRoleFamily ?? '').toUpperCase() !== 'PRODI' || !caller?.employeeId || !this.hrisRestClient) {
      return all;
    }
    const scopes = await this.hrisRestClient.getProgramManagerScopes(caller.employeeId);
    if (scopes.some((s) => s.scopeUnitId === null)) return all;
    const programs = await this.requireRepo().listPrograms();
    const keyById = new Map(programs.map((p) => [p.id, p.externalCode ?? p.pddiktiCode]));
    const keys = new Set(scopes.map((s) => s.scopeUnitId).filter(Boolean) as string[]);
    return all.filter((c) => keys.has(keyById.get(c.studyProgramId) ?? c.studyProgramId));
  }
  async createCurriculum(input: CurriculumInput, caller?: SsoCaller) {
    if (input.studyProgramId) {
      await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByProgramId(input.studyProgramId));
    }
    return this.requireRepo().createCurriculum(input);
  }
  async updateCurriculum(id: string, input: CurriculumInput, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCurriculumId(id));
    if (input.studyProgramId) {
      await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByProgramId(input.studyProgramId));
    }
    return this.requireRepo().updateCurriculum(id, input);
  }
  async archiveCurriculum(id: string, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCurriculumId(id));
    return this.requireRepo().archiveCurriculum(id);
  }

  async listCourses(curriculumId?: string, caller?: SsoCaller) {
    if (curriculumId) {
      await this.assertProdiRead(
        caller,
        await this.requireRepo().resolveProgramKeyByCurriculumId(curriculumId),
        'melihat mata kuliah prodi ini',
      );
    }
    return this.requireRepo().listCourses(curriculumId);
  }
  async createCourse(input: CourseInput, caller?: SsoCaller) {
    if (input.curriculumId) {
      await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCurriculumId(input.curriculumId));
    }
    return this.requireRepo().createCourse(input);
  }
  async updateCourse(id: string, input: CourseInput, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCourseId(id));
    if (input.curriculumId) {
      await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCurriculumId(input.curriculumId));
    }
    return this.requireRepo().updateCourse(id, input);
  }
  async deactivateCourse(id: string, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCourseId(id));
    return this.requireRepo().deactivateCourse(id);
  }

  async listCpls(curriculumId?: string, caller?: SsoCaller) {
    if (curriculumId) {
      await this.assertProdiRead(
        caller,
        await this.requireRepo().resolveProgramKeyByCurriculumId(curriculumId),
        'melihat CPL prodi ini',
      );
    }
    return this.requireRepo().listCpls(curriculumId);
  }
  async createCpl(input: CplInput, caller?: SsoCaller) {
    if (input.curriculumId) {
      await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCurriculumId(input.curriculumId));
    }
    return this.requireRepo().createCpl(input);
  }
  async updateCpl(id: string, input: CplInput, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCplId(id));
    return this.requireRepo().updateCpl(id, input);
  }
  async deactivateCpl(id: string, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCplId(id));
    return this.requireRepo().deactivateCpl(id);
  }

  async listCpmks(courseId?: string, caller?: SsoCaller) {
    if (courseId) {
      await this.assertProdiRead(
        caller,
        await this.requireRepo().resolveProgramKeyByCourseId(courseId),
        'melihat CPMK prodi ini',
      );
    }
    return this.requireRepo().listCpmks(courseId);
  }
  async createCpmk(input: CpmkInput, caller?: SsoCaller) {
    if (input.courseId) {
      await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCourseId(input.courseId));
    }
    return this.requireRepo().createCpmk(input);
  }
  async updateCpmk(id: string, input: CpmkInput, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCpmkId(id));
    return this.requireRepo().updateCpmk(id, input);
  }
  async deleteCpmk(id: string, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCpmkId(id));
    return this.requireRepo().deleteCpmk(id);
  }

  async listPrerequisites(courseId?: string, caller?: SsoCaller) {
    if (courseId) {
      await this.assertProdiRead(
        caller,
        await this.requireRepo().resolveProgramKeyByCourseId(courseId),
        'melihat prasyarat prodi ini',
      );
    }
    return this.requireRepo().listPrerequisites(courseId);
  }
  async createPrerequisite(input: PrerequisiteInput, caller?: SsoCaller) {
    if (input.courseId) {
      await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCourseId(input.courseId));
    }
    return this.requireRepo().createPrerequisite(input);
  }
  async deletePrerequisite(id: string, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByPrerequisiteId(id));
    return this.requireRepo().deletePrerequisite(id);
  }

  listEquivalences() { return this.requireRepo().listEquivalences(); }
  async createEquivalence(input: EquivalenceInput, caller?: SsoCaller) {
    if (input.fromCourseId) {
      await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByCourseId(input.fromCourseId));
    }
    return this.requireRepo().createEquivalence(input);
  }
  async deleteEquivalence(id: string, caller?: SsoCaller) {
    await this.assertCanManage(caller, await this.requireRepo().resolveProgramKeyByEquivalenceId(id));
    return this.requireRepo().deleteEquivalence(id);
  }

  listGradeScales() { return this.requireRepo().listGradeScales(); }
  async createGradeScale(input: GradeScaleInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah skala nilai');
    return this.requireRepo().createGradeScale(input);
  }
  async updateGradeScale(id: string, input: GradeScaleInput, caller?: SsoCaller) {
    await this.assertCampus(caller, 'mengubah skala nilai');
    return this.requireRepo().updateGradeScale(id, input);
  }
  async deactivateGradeScale(id: string, caller?: SsoCaller) {
    await this.assertCampus(caller, 'menonaktifkan skala nilai');
    return this.requireRepo().deactivateGradeScale(id);
  }

  private async assertStudentAccess(caller: SsoCaller | undefined, nim: string, write: boolean) {
    const active = caller?.activeRoleFamily?.trim().toUpperCase();
    const hasIdentity = Boolean(caller?.employeeId || caller?.nim || (caller?.roles?.length ?? 0) > 0 || active);
    if (!caller || !hasIdentity) return; // mode demo tanpa login
    const action = write ? 'mengubah biodata mahasiswa' : 'melihat biodata mahasiswa';
    if (active === 'MAHASISWA') {
      if (!write && caller.nim && caller.nim === nim) return;
      throw new ForbiddenException(`Akses ditolak: mahasiswa hanya boleh ${action} miliknya sendiri.`);
    }
    if (active === 'SUPER_ADMIN' || active === 'AKADEMIK') {
      await this.assertCampus(caller, action);
      return;
    }
    if (active === 'PRODI') {
      const programKey = await this.requireRepo().resolveProgramKeyByStudentNim(nim);
      if (!programKey) throw new BadRequestException(`Mahasiswa ${nim} tidak ditemukan`);
      if (!this.hrisRestClient) return;
      await this.hrisRestClient.assertCanManageProgram(caller, programKey, action);
      return;
    }
    if (active === 'DOSEN') {
      if (write) {
        throw new ForbiddenException('Akses ditolak: dosen tidak boleh mengubah biodata mahasiswa.');
      }
      const biodata = await this.requireRepo().getStudentBiodata(nim);
      if (caller.employeeId && biodata.advisorExternalEmployeeId === caller.employeeId) return;
      throw new ForbiddenException('Akses ditolak: dosen hanya boleh melihat biodata mahasiswa bimbingannya.');
    }
    if (!active) {
      const roles = caller?.roles ?? [];
      if (roles.some((r) => ['SUPER_ADMIN', 'ADMIN_AKADEMIK', 'KABIRO', 'KABAG', 'KASUBAG'].includes(r.toUpperCase()))) return;
      if (roles.includes('MAHASISWA')) {
        if (!write && caller.nim && caller.nim === nim) return;
        throw new ForbiddenException(`Akses ditolak: mahasiswa hanya boleh ${action} miliknya sendiri.`);
      }
      if (this.hrisRestClient && caller.employeeId) {
        const grants = await this.hrisRestClient.getRoleGrants(caller);
        const families = grants.map((g) => g.family);
        if (families.includes('SUPER_ADMIN') || families.includes('AKADEMIK')) return;
        if (families.includes('PRODI')) {
          const programKey = await this.requireRepo().resolveProgramKeyByStudentNim(nim);
          if (!programKey) throw new BadRequestException(`Mahasiswa ${nim} tidak ditemukan`);
          await this.hrisRestClient.assertCanManageProgram(caller, programKey, action);
          return;
        }
        if (families.includes('DOSEN') && !write) {
          const biodata = await this.requireRepo().getStudentBiodata(nim);
          if (biodata.advisorExternalEmployeeId === caller.employeeId) return;
        }
      }
      throw new ForbiddenException(`Akses ditolak: peran Anda tidak boleh ${action}.`);
    }
    throw new ForbiddenException(`Akses ditolak: konteks aktif ${active} tidak boleh ${action}.`);
  }

  async getStudentBiodata(nim: string, caller?: SsoCaller) {
    await this.assertStudentAccess(caller, nim, false);
    return this.requireRepo().getStudentBiodata(nim);
  }
  async updateStudentBiodata(nim: string, input: StudentBiodataInput, caller?: SsoCaller) {
    await this.assertStudentAccess(caller, nim, true);
    return this.requireRepo().updateStudentBiodata(nim, input);
  }
}
