import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Pool } from 'pg';
import { SiakadDbProvider } from '../siakad-db.provider';
import {
  AcademicYearInput,
  AcademicYearRecord,
  CourseInput,
  CourseRecord,
  CplInput,
  CplRecord,
  CpmkInput,
  CpmkRecord,
  CurriculumInput,
  CurriculumRecord,
  EquivalenceInput,
  EquivalenceRecord,
  FacultyInput,
  FacultyRecord,
  GradeScaleInput,
  GradeScaleRecord,
  InstitutionInput,
  InstitutionRecord,
  PrerequisiteInput,
  PrerequisiteRecord,
  ProgramInput,
  ProgramRecord,
  SemesterInput,
  SemesterRecordFull,
  StudentBiodataInput,
  StudentBiodataRecord,
  validateGradeBands,
} from './master-data.service';

@Injectable()
export class MasterDataPgRepository {
  private readonly ownPool: Pool | null;

  constructor(@Optional() private readonly dbProvider?: SiakadDbProvider) {
    if (dbProvider) {
      this.ownPool = null;
    } else {
      const connectionString = process.env.SIAKAD_DATABASE_URL;
      this.ownPool = connectionString ? new Pool({ connectionString }) : null;
    }
  }

  isEnabled(): boolean {
    return this.dbProvider ? this.dbProvider.isEnabled() : this.ownPool !== null;
  }

  private getPool(): Pool {
    if (this.dbProvider) return this.dbProvider.getPool();
    if (!this.ownPool) throw new Error('SIAKAD_DATABASE_URL belum dikonfigurasi');
    return this.ownPool;
  }

  /** Kunci prodi (external_code, fallback kode PDDikti) dari ID prodi. */
  async resolveProgramKeyByProgramId(programId: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ program_key: string }>(
      `SELECT COALESCE(external_code, pddikti_prodi_code) AS program_key
       FROM master.study_programs WHERE id = $1`,
      [programId],
    );
    return rows[0]?.program_key ?? null;
  }

  /** Kunci prodi pemilik seorang mahasiswa (lewat NIM). */
  async resolveProgramKeyByStudentNim(nim: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ program_key: string }>(
      `SELECT COALESCE(sp.external_code, sp.pddikti_prodi_code) AS program_key
       FROM academic.students s
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       WHERE s.nim = $1`,
      [nim],
    );
    return rows[0]?.program_key ?? null;
  }

  /** Kunci prodi pemilik sebuah kurikulum. */
  async resolveProgramKeyByCurriculumId(curriculumId: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ program_key: string }>(
      `SELECT COALESCE(sp.external_code, sp.pddikti_prodi_code) AS program_key
       FROM master.curricula cu
       JOIN master.study_programs sp ON sp.id = cu.study_program_id
       WHERE cu.id = $1`,
      [curriculumId],
    );
    return rows[0]?.program_key ?? null;
  }

  /** Kunci prodi pemilik mata kuliah (lewat kurikulumnya). */
  async resolveProgramKeyByCourseId(courseId: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ program_key: string }>(
      `SELECT COALESCE(sp.external_code, sp.pddikti_prodi_code) AS program_key
       FROM master.courses c
       JOIN master.curricula cu ON cu.id = c.curriculum_id
       JOIN master.study_programs sp ON sp.id = cu.study_program_id
       WHERE c.id = $1`,
      [courseId],
    );
    return rows[0]?.program_key ?? null;
  }

  private async programKeyFromCourseJoin(where: string, id: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ program_key: string }>(
      `SELECT COALESCE(sp.external_code, sp.pddikti_prodi_code) AS program_key
       FROM master.courses c
       JOIN master.curricula cu ON cu.id = c.curriculum_id
       JOIN master.study_programs sp ON sp.id = cu.study_program_id
       ${where}`,
      [id],
    );
    return rows[0]?.program_key ?? null;
  }

  async resolveProgramKeyByCplId(cplId: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ program_key: string }>(
      `SELECT COALESCE(sp.external_code, sp.pddikti_prodi_code) AS program_key
       FROM master.learning_outcomes lo
       JOIN master.curricula cu ON cu.id = lo.curriculum_id
       JOIN master.study_programs sp ON sp.id = cu.study_program_id
       WHERE lo.id = $1`,
      [cplId],
    );
    return rows[0]?.program_key ?? null;
  }

  async resolveProgramKeyByCpmkId(cpmkId: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ course_id: string }>(
      'SELECT course_id FROM master.course_learning_outcomes WHERE id = $1',
      [cpmkId],
    );
    return rows[0] ? this.programKeyFromCourseJoin('WHERE c.id = $1', rows[0].course_id) : null;
  }

  async resolveProgramKeyByPrerequisiteId(prerequisiteId: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ course_id: string }>(
      'SELECT course_id FROM master.course_prerequisites WHERE id = $1',
      [prerequisiteId],
    );
    return rows[0] ? this.programKeyFromCourseJoin('WHERE c.id = $1', rows[0].course_id) : null;
  }

  async resolveProgramKeyByEquivalenceId(equivalenceId: string): Promise<string | null> {
    const { rows } = await this.getPool().query<{ from_course_id: string }>(
      'SELECT from_course_id FROM master.course_equivalences WHERE id = $1',
      [equivalenceId],
    );
    return rows[0] ? this.programKeyFromCourseJoin('WHERE c.id = $1', rows[0].from_course_id) : null;
  }

  private mapPgError(error: unknown): never {
    const err = error as { code?: string; constraint?: string };
    if (err.code === '23505') {
      throw new BadRequestException('Data dengan kode/nama yang sama sudah ada');
    }
    if (err.code === '23503') {
      throw new BadRequestException('Referensi data (fakultas/prodi/kurikulum/mata kuliah) tidak valid');
    }
    if (err.code === '23514') {
      throw new BadRequestException('Isian tidak memenuhi aturan data (cek rentang nilai dan format)');
    }
    throw error;
  }

  // Institution -------------------------------------------------------------
  async getInstitution(): Promise<InstitutionRecord> {
    const { rows } = await this.getPool().query<{
      name: string;
      pddikti_pt_code: string | null;
      address: string | null;
      email: string | null;
      website: string | null;
      rector_name: string | null;
    }>(
      `SELECT name, pddikti_pt_code, address, email, website, rector_name
       FROM master.institution_profile WHERE id = 1`,
    );
    const r = rows[0];
    if (!r) throw new NotFoundException('Profil institusi belum ada');
    return {
      name: r.name,
      pddiktiPtCode: r.pddikti_pt_code,
      address: r.address,
      email: r.email,
      website: r.website,
      rectorName: r.rector_name,
    };
  }

  async upsertInstitution(input: InstitutionInput): Promise<InstitutionRecord> {
    if (!input.name?.trim()) throw new BadRequestException('Nama kampus wajib diisi');
    await this.getPool().query(
      `INSERT INTO master.institution_profile (id, name, pddikti_pt_code, address, email, website, rector_name, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name, pddikti_pt_code = EXCLUDED.pddikti_pt_code,
         address = EXCLUDED.address, email = EXCLUDED.email,
         website = EXCLUDED.website, rector_name = EXCLUDED.rector_name, updated_at = NOW()`,
      [
        input.name.trim(),
        input.pddiktiPtCode ?? null,
        input.address ?? null,
        input.email ?? null,
        input.website ?? null,
        input.rectorName ?? null,
      ],
    );
    return this.getInstitution();
  }

  // Faculties ---------------------------------------------------------------
  async listFaculties(): Promise<FacultyRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string; code: string; name: string; dean_external_employee_id: string | null;
      description: string | null; is_active: boolean;
    }>(
      `SELECT id, code, name, dean_external_employee_id, description, is_active
       FROM master.faculties ORDER BY name`,
    );
    return rows.map((r) => ({
      id: r.id, code: r.code, name: r.name,
      deanExternalEmployeeId: r.dean_external_employee_id,
      description: r.description, isActive: r.is_active,
    }));
  }

  async createFaculty(input: FacultyInput): Promise<FacultyRecord> {
    if (!input.code?.trim() || !input.name?.trim()) {
      throw new BadRequestException('Kode dan nama fakultas wajib diisi');
    }
    try {
      const { rows } = await this.getPool().query<{
        id: string; code: string; name: string; dean_external_employee_id: string | null;
        description: string | null; is_active: boolean;
      }>(
        `INSERT INTO master.faculties (code, name, dean_external_employee_id, description, is_active)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, code, name, dean_external_employee_id, description, is_active`,
        [input.code.trim().toUpperCase(), input.name.trim(), input.deanExternalEmployeeId ?? null, input.description ?? null, input.isActive ?? true],
      );
      const r = rows[0];
      return { id: r.id, code: r.code, name: r.name, deanExternalEmployeeId: r.dean_external_employee_id, description: r.description, isActive: r.is_active };
    } catch (e) { this.mapPgError(e); }
  }

  async updateFaculty(id: string, input: FacultyInput): Promise<FacultyRecord> {
    try {
      const { rows } = await this.getPool().query<{
        id: string; code: string; name: string; dean_external_employee_id: string | null;
        description: string | null; is_active: boolean;
      }>(
        `UPDATE master.faculties
         SET code = $2, name = $3, dean_external_employee_id = $4, description = $5, is_active = $6, updated_at = NOW()
         WHERE id = $1
         RETURNING id, code, name, dean_external_employee_id, description, is_active`,
        [id, input.code?.trim().toUpperCase(), input.name?.trim(), input.deanExternalEmployeeId ?? null, input.description ?? null, input.isActive ?? true],
      );
      if (!rows[0]) throw new NotFoundException('Fakultas tidak ditemukan');
      const r = rows[0];
      return { id: r.id, code: r.code, name: r.name, deanExternalEmployeeId: r.dean_external_employee_id, description: r.description, isActive: r.is_active };
    } catch (e) { this.mapPgError(e); }
  }

  async deactivateFaculty(id: string): Promise<FacultyRecord> {
    const list = await this.listFaculties();
    const target = list.find((f) => f.id === id);
    if (!target) throw new NotFoundException('Fakultas tidak ditemukan');
    await this.getPool().query('UPDATE master.faculties SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
    return { ...target, isActive: false };
  }

  // Study programs ----------------------------------------------------------
  async listPrograms(): Promise<ProgramRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string; pddikti_prodi_code: string; external_code: string | null; name: string;
      degree_level: string; faculty_id: string | null; faculty_name: string | null;
      head_external_employee_id: string | null; accreditation_status: string | null;
      accreditation_expiry_date: string | null; max_study_semesters: number; is_active: boolean;
    }>(
      `SELECT sp.id, sp.pddikti_prodi_code, sp.external_code, sp.name, sp.degree_level,
              sp.faculty_id, f.name AS faculty_name, sp.head_external_employee_id,
              sp.accreditation_status, sp.accreditation_expiry_date::text AS accreditation_expiry_date,
              sp.max_study_semesters, sp.is_active
       FROM master.study_programs sp
       LEFT JOIN master.faculties f ON f.id = sp.faculty_id
       ORDER BY sp.name`,
    );
    return rows.map((r) => ({
      id: r.id,
      pddiktiCode: r.pddikti_prodi_code,
      externalCode: r.external_code,
      name: r.name,
      degreeLevel: r.degree_level,
      facultyId: r.faculty_id,
      facultyName: r.faculty_name,
      headExternalEmployeeId: r.head_external_employee_id,
      accreditationStatus: r.accreditation_status,
      accreditationExpiryDate: r.accreditation_expiry_date ? r.accreditation_expiry_date.slice(0, 10) : null,
      maxStudySemesters: r.max_study_semesters,
      isActive: r.is_active,
    }));
  }

  async createProgram(input: ProgramInput): Promise<ProgramRecord> {
    if (!input.pddiktiCode?.trim() || !input.name?.trim() || !input.degreeLevel) {
      throw new BadRequestException('Kode PDDikti, nama prodi, dan jenjang wajib diisi');
    }
    try {
      const { rows } = await this.getPool().query<{ id: string }>(
        `INSERT INTO master.study_programs
           (external_code, pddikti_prodi_code, name, degree_level, faculty_id, head_external_employee_id,
            accreditation_status, accreditation_expiry_date, max_study_semesters, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        [
          input.externalCode ?? null, input.pddiktiCode.trim(), input.name.trim(), input.degreeLevel,
          input.facultyId ?? null, input.headExternalEmployeeId ?? null, input.accreditationStatus ?? null,
          input.accreditationExpiryDate ?? null, input.maxStudySemesters ?? 14, input.isActive ?? true,
        ],
      );
      const all = await this.listPrograms();
      return all.find((p) => p.id === rows[0].id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async updateProgram(id: string, input: ProgramInput): Promise<ProgramRecord> {
    try {
      const { rows } = await this.getPool().query<{ id: string }>(
        `UPDATE master.study_programs
         SET pddikti_prodi_code = $2, external_code = $3, name = $4, degree_level = $5,
             faculty_id = $6, head_external_employee_id = $7, accreditation_status = $8,
             accreditation_expiry_date = $9, max_study_semesters = $10, is_active = $11, updated_at = NOW()
         WHERE id = $1 RETURNING id`,
        [
          id, input.pddiktiCode?.trim(), input.externalCode ?? null, input.name?.trim(), input.degreeLevel,
          input.facultyId ?? null, input.headExternalEmployeeId ?? null, input.accreditationStatus ?? null,
          input.accreditationExpiryDate ?? null, input.maxStudySemesters ?? 14, input.isActive ?? true,
        ],
      );
      if (!rows[0]) throw new NotFoundException('Program studi tidak ditemukan');
      const all = await this.listPrograms();
      return all.find((p) => p.id === id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async deactivateProgram(id: string): Promise<ProgramRecord> {
    const all = await this.listPrograms();
    const target = all.find((p) => p.id === id);
    if (!target) throw new NotFoundException('Program studi tidak ditemukan');
    await this.getPool().query('UPDATE master.study_programs SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
    return { ...target, isActive: false };
  }

  // Academic years & semesters ---------------------------------------------
  async listAcademicYears(): Promise<AcademicYearRecord[]> {
    const { rows } = await this.getPool().query<{ id: string; label: string; start_year: number; notes: string | null; is_active: boolean }>(
      `SELECT id, label, start_year, notes, is_active FROM master.academic_years ORDER BY start_year DESC`,
    );
    return rows.map((r) => ({ id: r.id, label: r.label, startYear: r.start_year, notes: r.notes, isActive: r.is_active }));
  }

  async createAcademicYear(input: AcademicYearInput): Promise<AcademicYearRecord> {
    if (!input.label?.trim() || !input.startYear) throw new BadRequestException('Label dan tahun mulai wajib diisi');
    try {
      if (input.isActive) {
        await this.getPool().query('UPDATE master.academic_years SET is_active = FALSE WHERE is_active = TRUE');
      }
      const { rows } = await this.getPool().query<{ id: string; label: string; start_year: number; notes: string | null; is_active: boolean }>(
        `INSERT INTO master.academic_years (label, start_year, notes, is_active)
         VALUES ($1, $2, $3, $4) RETURNING id, label, start_year, notes, is_active`,
        [input.label.trim(), input.startYear, input.notes ?? null, input.isActive ?? false],
      );
      const r = rows[0];
      return { id: r.id, label: r.label, startYear: r.start_year, notes: r.notes, isActive: r.is_active };
    } catch (e) { this.mapPgError(e); }
  }

  async updateAcademicYear(id: string, input: AcademicYearInput): Promise<AcademicYearRecord> {
    try {
      if (input.isActive) {
        await this.getPool().query('UPDATE master.academic_years SET is_active = FALSE WHERE is_active = TRUE AND id <> $1', [id]);
      }
      const { rows } = await this.getPool().query<{ id: string; label: string; start_year: number; notes: string | null; is_active: boolean }>(
        `UPDATE master.academic_years SET label = $2, start_year = $3, notes = $4, is_active = $5, updated_at = NOW()
         WHERE id = $1 RETURNING id, label, start_year, notes, is_active`,
        [id, input.label?.trim(), input.startYear, input.notes ?? null, input.isActive ?? false],
      );
      if (!rows[0]) throw new NotFoundException('Tahun akademik tidak ditemukan');
      const r = rows[0];
      return { id: r.id, label: r.label, startYear: r.start_year, notes: r.notes, isActive: r.is_active };
    } catch (e) { this.mapPgError(e); }
  }

  async listSemestersFull(): Promise<SemesterRecordFull[]> {
    const { rows } = await this.getPool().query<{
      pddikti_semester_code: string; name: string; semester_type: string;
      krs_start_at: Date | null; krs_end_at: Date | null; krs_revision_end_at: Date | null; grade_lock_at: Date | null;
      is_active: boolean; academic_year_id: string | null; academic_year_label: string | null;
      lecture_start_date: string | null; lecture_end_date: string | null;
      midterm_start_date: string | null; final_exam_start_date: string | null;
      grade_input_start_at: Date | null; grade_input_end_at: Date | null;
    }>(
      `SELECT s.pddikti_semester_code, s.name, s.semester_type, s.krs_start_at, s.krs_end_at, s.krs_revision_end_at, s.grade_lock_at,
              s.is_active, s.academic_year_id, ay.label AS academic_year_label,
              s.lecture_start_date::text AS lecture_start_date, s.lecture_end_date::text AS lecture_end_date,
              s.midterm_start_date::text AS midterm_start_date, s.final_exam_start_date::text AS final_exam_start_date,
              s.grade_input_start_at, s.grade_input_end_at
       FROM master.semesters s
       LEFT JOIN master.academic_years ay ON ay.id = s.academic_year_id
       ORDER BY s.pddikti_semester_code DESC`,
    );
    const d = (v: Date | null) => (v ? v.toISOString() : null);
    const dd = (v: string | null) => (v ? v.slice(0, 10) : null);
    return rows.map((r) => ({
      code: r.pddikti_semester_code,
      name: r.name,
      type: r.semester_type,
      academicYearId: r.academic_year_id,
      academicYearLabel: r.academic_year_label,
      krsStartAtIso: d(r.krs_start_at),
      krsEndAtIso: d(r.krs_end_at),
      krsRevisionEndAtIso: d(r.krs_revision_end_at),
      gradeLockAtIso: d(r.grade_lock_at),
      lectureStartDate: dd(r.lecture_start_date),
      lectureEndDate: dd(r.lecture_end_date),
      midtermStartDate: dd(r.midterm_start_date),
      finalExamStartDate: dd(r.final_exam_start_date),
      gradeInputStartAtIso: d(r.grade_input_start_at),
      gradeInputEndAtIso: d(r.grade_input_end_at),
      isActive: r.is_active,
    }));
  }

  async createSemester(input: SemesterInput): Promise<SemesterRecordFull> {
    if (!input.code?.trim() || !input.name?.trim() || !input.type || !input.krsStartAtIso || !input.krsEndAtIso || !input.gradeLockAtIso) {
      throw new BadRequestException('Kode, nama, jenis, masa KRS, dan batas kunci nilai wajib diisi');
    }
    const semesterCode = input.code.trim();
    try {
      if (input.isActive) {
        await this.getPool().query('UPDATE master.semesters SET is_active = FALSE WHERE is_active = TRUE');
      }
      await this.getPool().query(
        `INSERT INTO master.semesters
           (pddikti_semester_code, name, semester_type, krs_start_at, krs_end_at, grade_lock_at, is_active,
            academic_year_id, lecture_start_date, lecture_end_date, midterm_start_date, final_exam_start_date,
            grade_input_start_at, grade_input_end_at, krs_revision_end_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          input.code.trim(), input.name.trim(), input.type, input.krsStartAtIso, input.krsEndAtIso, input.gradeLockAtIso,
          input.isActive ?? false, input.academicYearId ?? null, input.lectureStartDate ?? null, input.lectureEndDate ?? null,
          input.midtermStartDate ?? null, input.finalExamStartDate ?? null, input.gradeInputStartAtIso ?? null, input.gradeInputEndAtIso ?? null,
          input.krsRevisionEndAtIso ?? input.krsEndAtIso ?? null,
        ],
      );
      const all = await this.listSemestersFull();
      return all.find((s) => s.code === semesterCode)!;
    } catch (e) { this.mapPgError(e); }
  }

  async updateSemester(code: string, input: SemesterInput): Promise<SemesterRecordFull> {
    try {
      if (input.isActive) {
        await this.getPool().query('UPDATE master.semesters SET is_active = FALSE WHERE is_active = TRUE AND pddikti_semester_code <> $1', [code]);
      }
      const { rows } = await this.getPool().query<{ pddikti_semester_code: string }>(
        `UPDATE master.semesters
         SET pddikti_semester_code = $2, name = $3, semester_type = $4, krs_start_at = $5, krs_end_at = $6,
             grade_lock_at = $7, is_active = $8, academic_year_id = $9, lecture_start_date = $10,
             lecture_end_date = $11, midterm_start_date = $12, final_exam_start_date = $13,
             grade_input_start_at = $14, grade_input_end_at = $15, krs_revision_end_at = $16
         WHERE pddikti_semester_code = $1 RETURNING pddikti_semester_code`,
        [
          code, input.code?.trim() ?? code, input.name?.trim(), input.type, input.krsStartAtIso, input.krsEndAtIso, input.gradeLockAtIso,
          input.isActive ?? false, input.academicYearId ?? null, input.lectureStartDate ?? null, input.lectureEndDate ?? null,
          input.midtermStartDate ?? null, input.finalExamStartDate ?? null, input.gradeInputStartAtIso ?? null, input.gradeInputEndAtIso ?? null,
          input.krsRevisionEndAtIso ?? input.krsEndAtIso ?? null,
        ],
      );
      if (!rows[0]) throw new NotFoundException('Semester tidak ditemukan');
      const all = await this.listSemestersFull();
      return all.find((s) => s.code === (input.code?.trim() ?? code))!;
    } catch (e) { this.mapPgError(e); }
  }

  // Curricula ---------------------------------------------------------------
  async listCurricula(programId?: string): Promise<CurriculumRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string; study_program_id: string; program_name: string; code: string; name: string;
      effective_from_semester_code: string | null; effective_admission_year: number | null;
      status: string; description: string | null; total_sks: string; course_count: string;
    }>(
      `SELECT c.id, c.study_program_id, sp.name AS program_name, c.code, c.name,
              c.effective_from_semester_code, c.effective_admission_year, c.status, c.description,
              COALESCE(SUM(co.total_sks) FILTER (WHERE co.is_active), 0)::text AS total_sks,
              COUNT(co.id) FILTER (WHERE co.is_active)::text AS course_count
       FROM master.curricula c
       JOIN master.study_programs sp ON sp.id = c.study_program_id
       LEFT JOIN master.courses co ON co.curriculum_id = c.id
       WHERE ($1::uuid IS NULL OR c.study_program_id = $1::uuid)
       GROUP BY c.id, sp.name
       ORDER BY sp.name, c.code`,
      [programId ?? null],
    );
    return rows.map((r) => ({
      id: r.id, studyProgramId: r.study_program_id, studyProgramName: r.program_name,
      code: r.code, name: r.name,
      effectiveFromSemesterCode: r.effective_from_semester_code,
      effectiveAdmissionYear: r.effective_admission_year,
      status: r.status, description: r.description,
      totalSks: Number(r.total_sks), courseCount: Number(r.course_count),
    }));
  }

  async createCurriculum(input: CurriculumInput): Promise<CurriculumRecord> {
    if (!input.studyProgramId || !input.code?.trim() || !input.name?.trim()) {
      throw new BadRequestException('Prodi, kode, dan nama kurikulum wajib diisi');
    }
    try {
      const { rows } = await this.getPool().query<{ id: string }>(
        `INSERT INTO master.curricula (study_program_id, code, name, effective_from_semester_code, effective_admission_year, status, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [input.studyProgramId, input.code.trim().toUpperCase(), input.name.trim(), input.effectiveFromSemesterCode ?? null, input.effectiveAdmissionYear ?? null, input.status ?? 'DRAFT', input.description ?? null],
      );
      const all = await this.listCurricula();
      return all.find((c) => c.id === rows[0].id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async updateCurriculum(id: string, input: CurriculumInput): Promise<CurriculumRecord> {
    try {
      const { rows } = await this.getPool().query<{ id: string }>(
        `UPDATE master.curricula
         SET study_program_id = $2, code = $3, name = $4, effective_from_semester_code = $5,
             effective_admission_year = $6, status = $7, description = $8, updated_at = NOW()
         WHERE id = $1 RETURNING id`,
        [id, input.studyProgramId, input.code?.trim().toUpperCase(), input.name?.trim(), input.effectiveFromSemesterCode ?? null, input.effectiveAdmissionYear ?? null, input.status ?? 'DRAFT', input.description ?? null],
      );
      if (!rows[0]) throw new NotFoundException('Kurikulum tidak ditemukan');
      const all = await this.listCurricula();
      return all.find((c) => c.id === id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async archiveCurriculum(id: string): Promise<CurriculumRecord> {
    await this.getPool().query("UPDATE master.curricula SET status = 'ARSIP', updated_at = NOW() WHERE id = $1", [id]);
    const all = await this.listCurricula();
    const found = all.find((c) => c.id === id);
    if (!found) throw new NotFoundException('Kurikulum tidak ditemukan');
    return found;
  }

  // Courses -----------------------------------------------------------------
  private mapCourse(r: {
    id: string; curriculum_id: string; curriculum_code: string; code: string; name: string;
    theory_sks: string; practicum_sks: string; field_sks: string; total_sks: string;
    semester_offered: number | null; course_type: string; language: string;
    description: string | null; is_active: boolean;
  }): CourseRecord {
    return {
      id: r.id, curriculumId: r.curriculum_id, curriculumCode: r.curriculum_code,
      code: r.code, name: r.name,
      theorySks: Number(r.theory_sks), practicumSks: Number(r.practicum_sks), fieldSks: Number(r.field_sks),
      totalSks: Number(r.total_sks), semesterOffered: r.semester_offered,
      courseType: r.course_type, language: r.language, description: r.description, isActive: r.is_active,
    };
  }

  async listCourses(curriculumId?: string): Promise<CourseRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string; curriculum_id: string; curriculum_code: string; code: string; name: string;
      theory_sks: string; practicum_sks: string; field_sks: string; total_sks: string;
      semester_offered: number | null; course_type: string; language: string;
      description: string | null; is_active: boolean;
    }>(
      `SELECT co.id, co.curriculum_id, cu.code AS curriculum_code, co.code, co.name,
              co.theory_sks::text, co.practicum_sks::text, co.field_sks::text, co.total_sks::text,
              co.semester_offered, co.course_type, co.language, co.description, co.is_active
       FROM master.courses co
       JOIN master.curricula cu ON cu.id = co.curriculum_id
       WHERE ($1::uuid IS NULL OR co.curriculum_id = $1::uuid)
       ORDER BY co.semester_offered NULLS LAST, co.code`,
      [curriculumId ?? null],
    );
    return rows.map((r) => this.mapCourse(r));
  }

  async createCourse(input: CourseInput): Promise<CourseRecord> {
    if (!input.curriculumId || !input.code?.trim() || !input.name?.trim()) {
      throw new BadRequestException('Kurikulum, kode, dan nama mata kuliah wajib diisi');
    }
    const total = (input.theorySks ?? 0) + (input.practicumSks ?? 0) + (input.fieldSks ?? 0);
    if (total <= 0) throw new BadRequestException('Total SKS mata kuliah harus lebih dari 0');
    try {
      const { rows } = await this.getPool().query<{ id: string }>(
        `INSERT INTO master.courses (curriculum_id, code, name, theory_sks, practicum_sks, field_sks, semester_offered, course_type, language, description, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [input.curriculumId, input.code.trim().toUpperCase(), input.name.trim(), input.theorySks ?? 0, input.practicumSks ?? 0, input.fieldSks ?? 0, input.semesterOffered ?? null, input.courseType ?? 'WAJIB', input.language ?? 'INDONESIA', input.description ?? null, input.isActive ?? true],
      );
      const all = await this.listCourses(input.curriculumId);
      return all.find((c) => c.id === rows[0].id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async updateCourse(id: string, input: CourseInput): Promise<CourseRecord> {
    const total = (input.theorySks ?? 0) + (input.practicumSks ?? 0) + (input.fieldSks ?? 0);
    if (total <= 0) throw new BadRequestException('Total SKS mata kuliah harus lebih dari 0');
    try {
      const { rows } = await this.getPool().query<{ id: string; curriculum_id: string }>(
        `UPDATE master.courses
         SET curriculum_id = $2, code = $3, name = $4, theory_sks = $5, practicum_sks = $6, field_sks = $7,
             semester_offered = $8, course_type = $9, language = $10, description = $11, is_active = $12, updated_at = NOW()
         WHERE id = $1 RETURNING id, curriculum_id`,
        [id, input.curriculumId, input.code?.trim().toUpperCase(), input.name?.trim(), input.theorySks ?? 0, input.practicumSks ?? 0, input.fieldSks ?? 0, input.semesterOffered ?? null, input.courseType ?? 'WAJIB', input.language ?? 'INDONESIA', input.description ?? null, input.isActive ?? true],
      );
      if (!rows[0]) throw new NotFoundException('Mata kuliah tidak ditemukan');
      const all = await this.listCourses(rows[0].curriculum_id);
      return all.find((c) => c.id === id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async deactivateCourse(id: string): Promise<CourseRecord> {
    await this.getPool().query('UPDATE master.courses SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
    const all = await this.listCourses();
    const found = all.find((c) => c.id === id);
    if (!found) throw new NotFoundException('Mata kuliah tidak ditemukan');
    return found;
  }

  // CPL & CPMK --------------------------------------------------------------
  async listCpls(curriculumId?: string): Promise<CplRecord[]> {
    const { rows } = await this.getPool().query<{ id: string; curriculum_id: string; category: string; code: string; description: string; is_active: boolean }>(
      `SELECT id, curriculum_id, category, code, description, is_active
       FROM master.learning_outcomes
       WHERE ($1::uuid IS NULL OR curriculum_id = $1::uuid)
       ORDER BY category, code`,
      [curriculumId ?? null],
    );
    return rows.map((r) => ({ id: r.id, curriculumId: r.curriculum_id, category: r.category, code: r.code, description: r.description, isActive: r.is_active }));
  }

  async createCpl(input: CplInput): Promise<CplRecord> {
    if (!input.curriculumId || !input.code?.trim() || !input.description?.trim() || !input.category) {
      throw new BadRequestException('Kurikulum, kategori, kode, dan uraian CPL wajib diisi');
    }
    try {
      const { rows } = await this.getPool().query<{ id: string; curriculum_id: string; category: string; code: string; description: string; is_active: boolean }>(
        `INSERT INTO master.learning_outcomes (curriculum_id, category, code, description, is_active)
         VALUES ($1, $2, $3, $4, $5) RETURNING id, curriculum_id, category, code, description, is_active`,
        [input.curriculumId, input.category, input.code.trim().toUpperCase(), input.description.trim(), input.isActive ?? true],
      );
      const r = rows[0];
      return { id: r.id, curriculumId: r.curriculum_id, category: r.category, code: r.code, description: r.description, isActive: r.is_active };
    } catch (e) { this.mapPgError(e); }
  }

  async updateCpl(id: string, input: CplInput): Promise<CplRecord> {
    try {
      const { rows } = await this.getPool().query<{ id: string; curriculum_id: string; category: string; code: string; description: string; is_active: boolean }>(
        `UPDATE master.learning_outcomes
         SET curriculum_id = $2, category = $3, code = $4, description = $5, is_active = $6, updated_at = NOW()
         WHERE id = $1 RETURNING id, curriculum_id, category, code, description, is_active`,
        [id, input.curriculumId, input.category, input.code?.trim().toUpperCase(), input.description?.trim(), input.isActive ?? true],
      );
      if (!rows[0]) throw new NotFoundException('CPL tidak ditemukan');
      const r = rows[0];
      return { id: r.id, curriculumId: r.curriculum_id, category: r.category, code: r.code, description: r.description, isActive: r.is_active };
    } catch (e) { this.mapPgError(e); }
  }

  async deactivateCpl(id: string): Promise<CplRecord> {
    await this.getPool().query('UPDATE master.learning_outcomes SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
    const all = await this.listCpls();
    const found = all.find((c) => c.id === id);
    if (!found) throw new NotFoundException('CPL tidak ditemukan');
    return found;
  }

  async listCpmks(courseId?: string): Promise<CpmkRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string; course_id: string; course_code: string; cpl_id: string; cpl_code: string;
      code: string; description: string; weight_percent: string | null;
    }>(
      `SELECT cm.id, cm.course_id, co.code AS course_code, cm.cpl_id, lo.code AS cpl_code,
              cm.code, cm.description, cm.weight_percent::text
       FROM master.course_learning_outcomes cm
       JOIN master.courses co ON co.id = cm.course_id
       JOIN master.learning_outcomes lo ON lo.id = cm.cpl_id
       WHERE ($1::uuid IS NULL OR cm.course_id = $1::uuid)
       ORDER BY co.code, cm.code`,
      [courseId ?? null],
    );
    return rows.map((r) => ({
      id: r.id, courseId: r.course_id, courseCode: r.course_code, cplId: r.cpl_id, cplCode: r.cpl_code,
      code: r.code, description: r.description, weightPercent: r.weight_percent != null ? Number(r.weight_percent) : null,
    }));
  }

  async createCpmk(input: CpmkInput): Promise<CpmkRecord> {
    if (!input.courseId || !input.cplId || !input.code?.trim() || !input.description?.trim()) {
      throw new BadRequestException('Mata kuliah, CPL, kode, dan uraian CPMK wajib diisi');
    }
    try {
      const { rows } = await this.getPool().query<{ id: string }>(
        `INSERT INTO master.course_learning_outcomes (course_id, cpl_id, code, description, weight_percent)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [input.courseId, input.cplId, input.code.trim().toUpperCase(), input.description.trim(), input.weightPercent ?? null],
      );
      const all = await this.listCpmks(input.courseId);
      return all.find((c) => c.id === rows[0].id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async updateCpmk(id: string, input: CpmkInput): Promise<CpmkRecord> {
    try {
      const { rows } = await this.getPool().query<{ id: string; course_id: string }>(
        `UPDATE master.course_learning_outcomes
         SET course_id = $2, cpl_id = $3, code = $4, description = $5, weight_percent = $6, updated_at = NOW()
         WHERE id = $1 RETURNING id, course_id`,
        [id, input.courseId, input.cplId, input.code?.trim().toUpperCase(), input.description?.trim(), input.weightPercent ?? null],
      );
      if (!rows[0]) throw new NotFoundException('CPMK tidak ditemukan');
      const all = await this.listCpmks(rows[0].course_id);
      return all.find((c) => c.id === id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async deleteCpmk(id: string): Promise<void> {
    const { rowCount } = await this.getPool().query('DELETE FROM master.course_learning_outcomes WHERE id = $1', [id]);
    if (!rowCount) throw new NotFoundException('CPMK tidak ditemukan');
  }

  // Prasyarat & ekuivalensi -------------------------------------------------
  async listPrerequisites(courseId?: string): Promise<PrerequisiteRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string; course_id: string; course_code: string; prerequisite_course_id: string;
      prerequisite_code: string; prerequisite_name: string; min_grade_point: string; note: string | null;
    }>(
      `SELECT p.id, p.course_id, co.code AS course_code, p.prerequisite_course_id,
              pre.code AS prerequisite_code, pre.name AS prerequisite_name,
              p.min_grade_point::text, p.note
       FROM master.course_prerequisites p
       JOIN master.courses co ON co.id = p.course_id
       JOIN master.courses pre ON pre.id = p.prerequisite_course_id
       WHERE ($1::uuid IS NULL OR p.course_id = $1::uuid)
       ORDER BY co.code, pre.code`,
      [courseId ?? null],
    );
    return rows.map((r) => ({
      id: r.id, courseId: r.course_id, courseCode: r.course_code,
      prerequisiteCourseId: r.prerequisite_course_id, prerequisiteCode: r.prerequisite_code,
      prerequisiteName: r.prerequisite_name, minGradePoint: Number(r.min_grade_point), note: r.note,
    }));
  }

  async createPrerequisite(input: PrerequisiteInput): Promise<PrerequisiteRecord> {
    if (!input.courseId || !input.prerequisiteCourseId) {
      throw new BadRequestException('Mata kuliah dan mata kuliah prasyarat wajib dipilih');
    }
    if (input.courseId === input.prerequisiteCourseId) {
      throw new BadRequestException('Mata kuliah tidak boleh menjadi prasyarat dirinya sendiri');
    }
    try {
      const { rows } = await this.getPool().query<{ id: string }>(
        `INSERT INTO master.course_prerequisites (course_id, prerequisite_course_id, min_grade_point, note)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [input.courseId, input.prerequisiteCourseId, input.minGradePoint ?? 0, input.note ?? null],
      );
      const all = await this.listPrerequisites(input.courseId);
      return all.find((p) => p.id === rows[0].id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async deletePrerequisite(id: string): Promise<void> {
    const { rowCount } = await this.getPool().query('DELETE FROM master.course_prerequisites WHERE id = $1', [id]);
    if (!rowCount) throw new NotFoundException('Prasyarat tidak ditemukan');
  }

  async listEquivalences(): Promise<EquivalenceRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string; from_course_id: string; from_code: string; from_name: string;
      to_course_id: string; to_code: string; to_name: string;
      equivalence_percent: string; notes: string | null;
    }>(
      `SELECT e.id, e.from_course_id, f.code AS from_code, f.name AS from_name,
              e.to_course_id, t.code AS to_code, t.name AS to_name,
              e.equivalence_percent::text, e.notes
       FROM master.course_equivalences e
       JOIN master.courses f ON f.id = e.from_course_id
       JOIN master.courses t ON t.id = e.to_course_id
       ORDER BY f.code, t.code`,
    );
    return rows.map((r) => ({
      id: r.id, fromCourseId: r.from_course_id, fromCode: r.from_code, fromName: r.from_name,
      toCourseId: r.to_course_id, toCode: r.to_code, toName: r.to_name,
      equivalencePercent: Number(r.equivalence_percent), notes: r.notes,
    }));
  }

  async createEquivalence(input: EquivalenceInput): Promise<EquivalenceRecord> {
    if (!input.fromCourseId || !input.toCourseId) {
      throw new BadRequestException('Mata kuliah asal dan tujuan ekuivalensi wajib dipilih');
    }
    if (input.fromCourseId === input.toCourseId) {
      throw new BadRequestException('Mata kuliah tidak boleh setara dengan dirinya sendiri');
    }
    try {
      const { rows } = await this.getPool().query<{ id: string }>(
        `INSERT INTO master.course_equivalences (from_course_id, to_course_id, equivalence_percent, notes)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [input.fromCourseId, input.toCourseId, input.equivalencePercent ?? 100, input.notes ?? null],
      );
      const all = await this.listEquivalences();
      return all.find((e) => e.id === rows[0].id)!;
    } catch (e) { this.mapPgError(e); }
  }

  async deleteEquivalence(id: string): Promise<void> {
    const { rowCount } = await this.getPool().query('DELETE FROM master.course_equivalences WHERE id = $1', [id]);
    if (!rowCount) throw new NotFoundException('Ekuivalensi tidak ditemukan');
  }

  // Grade scales ------------------------------------------------------------
  async listGradeScales(): Promise<GradeScaleRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string; name: string; is_default: boolean; is_active: boolean;
      allow_incomplete: boolean; allow_retake: boolean; effective_from: string | null; description: string | null;
    }>(
      `SELECT id, name, is_default, is_active, allow_incomplete, allow_retake, effective_from::text AS effective_from, description
       FROM master.grade_scales ORDER BY is_default DESC, name`,
    );
    const scales: GradeScaleRecord[] = [];
    for (const r of rows) {
      const bandsRes = await this.getPool().query<{
        id: string; letter_grade: string; min_score: string; max_score: string; grade_point: string; is_passing: boolean;
      }>(
        `SELECT id, letter_grade, min_score::text, max_score::text, grade_point::text, is_passing
         FROM master.grade_scale_bands WHERE grade_scale_id = $1 ORDER BY min_score DESC`,
        [r.id],
      );
      scales.push({
        id: r.id, name: r.name, isDefault: r.is_default, isActive: r.is_active,
        allowIncomplete: r.allow_incomplete, allowRetake: r.allow_retake,
        effectiveFrom: r.effective_from ? r.effective_from.slice(0, 10) : null,
        description: r.description,
        bands: bandsRes.rows.map((b) => ({
          id: b.id, letterGrade: b.letter_grade,
          minScore: Number(b.min_score), maxScore: Number(b.max_score),
          gradePoint: Number(b.grade_point), isPassing: b.is_passing,
        })),
      });
    }
    return scales;
  }

  async createGradeScale(input: GradeScaleInput): Promise<GradeScaleRecord> {
    if (!input.name?.trim()) throw new BadRequestException('Nama skala nilai wajib diisi');
    validateGradeBands(input.bands ?? []);
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      if (input.isDefault) {
        await client.query('UPDATE master.grade_scales SET is_default = FALSE WHERE is_default = TRUE');
      }
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO master.grade_scales (name, is_default, is_active, allow_incomplete, allow_retake, effective_from, description)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [input.name.trim(), input.isDefault ?? false, input.isActive ?? true, input.allowIncomplete ?? true, input.allowRetake ?? true, input.effectiveFrom ?? null, input.description ?? null],
      );
      const scaleId = rows[0].id;
      for (const b of input.bands ?? []) {
        await client.query(
          `INSERT INTO master.grade_scale_bands (grade_scale_id, letter_grade, min_score, max_score, grade_point, is_passing)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [scaleId, b.letterGrade.trim().toUpperCase(), b.minScore, b.maxScore, b.gradePoint, b.isPassing ?? true],
        );
      }
      await client.query('COMMIT');
      const all = await this.listGradeScales();
      return all.find((s) => s.id === scaleId)!;
    } catch (error) {
      await client.query('ROLLBACK');
      this.mapPgError(error);
    } finally {
      client.release();
    }
  }

  async updateGradeScale(id: string, input: GradeScaleInput): Promise<GradeScaleRecord> {
    validateGradeBands(input.bands ?? []);
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      if (input.isDefault) {
        await client.query('UPDATE master.grade_scales SET is_default = FALSE WHERE is_default = TRUE AND id <> $1', [id]);
      }
      const { rows } = await client.query<{ id: string }>(
        `UPDATE master.grade_scales
         SET name = $2, is_default = $3, is_active = $4, allow_incomplete = $5, allow_retake = $6,
             effective_from = $7, description = $8, updated_at = NOW()
         WHERE id = $1 RETURNING id`,
        [id, input.name?.trim(), input.isDefault ?? false, input.isActive ?? true, input.allowIncomplete ?? true, input.allowRetake ?? true, input.effectiveFrom ?? null, input.description ?? null],
      );
      if (!rows[0]) throw new NotFoundException('Skala nilai tidak ditemukan');
      await client.query('DELETE FROM master.grade_scale_bands WHERE grade_scale_id = $1', [id]);
      for (const b of input.bands ?? []) {
        await client.query(
          `INSERT INTO master.grade_scale_bands (grade_scale_id, letter_grade, min_score, max_score, grade_point, is_passing)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, b.letterGrade.trim().toUpperCase(), b.minScore, b.maxScore, b.gradePoint, b.isPassing ?? true],
        );
      }
      await client.query('COMMIT');
      const all = await this.listGradeScales();
      return all.find((s) => s.id === id)!;
    } catch (error) {
      await client.query('ROLLBACK');
      this.mapPgError(error);
    } finally {
      client.release();
    }
  }

  async deactivateGradeScale(id: string): Promise<GradeScaleRecord> {
    const all = await this.listGradeScales();
    const target = all.find((s) => s.id === id);
    if (!target) throw new NotFoundException('Skala nilai tidak ditemukan');
    if (target.isDefault) throw new BadRequestException('Skala nilai bawaan (default) tidak boleh dinonaktifkan');
    await this.getPool().query('UPDATE master.grade_scales SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
    return { ...target, isActive: false };
  }

  // Student biodata (DIM) ---------------------------------------------------
  async getStudentBiodata(nim: string): Promise<StudentBiodataRecord> {
    const { rows } = await this.getPool().query<{
      nim: string; full_name: string; nik: string; nisn: string | null; email: string | null;
      mother_maiden_name: string; place_of_birth: string | null; date_of_birth: string | null;
      gender: string | null; religion: string | null; address: string | null; phone: string | null;
      high_school_origin: string | null; high_school_graduation_year: number | null;
      admission_path: string | null; ukt_group: number | null; is_kip_kuliah: boolean;
      advisor_external_employee_id: string | null; curriculum_id: string | null;
      curriculum_code: string | null; prodi_name: string; current_status: string;
    }>(
      `SELECT s.nim, s.full_name, s.nik, s.nisn, s.email, s.mother_maiden_name,
              s.place_of_birth, s.date_of_birth::text AS date_of_birth, s.gender, s.religion, s.address, s.phone,
              s.high_school_origin, s.high_school_graduation_year, s.admission_path,
              s.ukt_group, s.is_kip_kuliah, s.advisor_external_employee_id, s.curriculum_id,
              c.code AS curriculum_code, sp.name AS prodi_name, s.current_status
       FROM academic.students s
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       LEFT JOIN master.curricula c ON c.id = s.curriculum_id
       WHERE s.nim = $1`,
      [nim],
    );
    const r = rows[0];
    if (!r) throw new NotFoundException(`Mahasiswa NIM ${nim} tidak ditemukan`);
    return {
      nim: r.nim, fullName: r.full_name, nik: r.nik, nisn: r.nisn,
      email: r.email ?? `${r.nim}@kampus.ac.id`, motherMaidenName: r.mother_maiden_name,
      placeOfBirth: r.place_of_birth,
      dateOfBirth: r.date_of_birth ? r.date_of_birth.slice(0, 10) : null,
      gender: r.gender, religion: r.religion, address: r.address, phone: r.phone,
      highSchoolOrigin: r.high_school_origin, highSchoolGraduationYear: r.high_school_graduation_year,
      admissionPath: r.admission_path, uktGroup: r.ukt_group, isKipKuliah: r.is_kip_kuliah,
      advisorExternalEmployeeId: r.advisor_external_employee_id,
      curriculumId: r.curriculum_id, curriculumCode: r.curriculum_code,
      studyProgramName: r.prodi_name, status: r.current_status,
    };
  }

  async updateStudentBiodata(nim: string, input: StudentBiodataInput): Promise<StudentBiodataRecord> {
    if (input.nik != null && input.nik !== '' && !/^[0-9]{16}$/.test(input.nik)) {
      throw new BadRequestException('NIK harus 16 digit angka');
    }
    if (input.nisn != null && input.nisn !== '' && !/^[0-9]{10}$/.test(input.nisn)) {
      throw new BadRequestException('NISN harus 10 digit angka');
    }
    try {
      const { rows } = await this.getPool().query<{ nim: string }>(
        `UPDATE academic.students
         SET full_name = COALESCE($2, full_name), nik = COALESCE(NULLIF($3, ''), nik),
             nisn = NULLIF($4, ''), mother_maiden_name = COALESCE(NULLIF($5, ''), mother_maiden_name),
             email = NULLIF($6, ''), place_of_birth = NULLIF($7, ''), date_of_birth = $8,
             gender = NULLIF($9, ''), religion = NULLIF($10, ''), address = NULLIF($11, ''),
             phone = NULLIF($12, ''), high_school_origin = NULLIF($13, ''),
             high_school_graduation_year = $14, ukt_group = $15, is_kip_kuliah = $16,
             advisor_external_employee_id = NULLIF($17, ''), curriculum_id = $18
         WHERE nim = $1 RETURNING nim`,
        [
          nim, input.fullName ?? null, input.nik ?? null, input.nisn ?? null,
          input.motherMaidenName ?? null, input.email ?? null, input.placeOfBirth ?? null,
          input.dateOfBirth ?? null, input.gender ?? null, input.religion ?? null,
          input.address ?? null, input.phone ?? null, input.highSchoolOrigin ?? null,
          input.highSchoolGraduationYear ?? null, input.uktGroup ?? null, input.isKipKuliah ?? false,
          input.advisorExternalEmployeeId ?? null, input.curriculumId ?? null,
        ],
      );
      if (!rows[0]) throw new NotFoundException(`Mahasiswa NIM ${nim} tidak ditemukan`);
      return this.getStudentBiodata(nim);
    } catch (e) { this.mapPgError(e); }
  }
}
