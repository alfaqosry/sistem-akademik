import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { Pool } from 'pg';
import { LmsEnrollmentResult } from './adapters/lms.adapter';
import { SiakadDbProvider } from './siakad-db.provider';
import { HrisEmployeeProfile } from './siakad.types';
import { StudentRecord } from './students/students.service';
import { maxSksFromIps, schedulesOverlap } from './academic/academic-rules';
import { ClassOffering, KrsRecord } from './academic/krs.service';

@Injectable()
export class SiakadPgRepository implements OnModuleDestroy {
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

  async onModuleDestroy() {
    if (this.ownPool) {
      await this.ownPool.end();
    }
  }

  private getPool(): Pool {
    if (this.dbProvider) {
      return this.dbProvider.getPool();
    }
    if (!this.ownPool) {
      throw new Error('SIAKAD_DATABASE_URL belum dikonfigurasi');
    }
    return this.ownPool;
  }

  async listStudents(): Promise<StudentRecord[]> {
    const { rows } = await this.getPool().query<{
      nim: string;
      registration_no: string | null;
      admission_path: StudentRecord['admissionPath'] | null;
      pddikti_semester_code: string;
      pddikti_prodi_code: string;
      study_program_id: string;
      external_code: string | null;
      advisor_external_employee_id: string | null;
      prodi_name: string;
      nik: string;
      nisn: string | null;
      full_name: string;
      email: string | null;
      mother_maiden_name: string;
      current_status: StudentRecord['status'];
      created_at: Date;
    }>(
      `SELECT s.nim, s.registration_no, s.admission_path, sem.pddikti_semester_code,
              sp.pddikti_prodi_code, sp.id AS study_program_id, sp.external_code,
              s.advisor_external_employee_id, sp.name AS prodi_name,
              s.nik, s.nisn, s.full_name, s.email, s.mother_maiden_name,
              s.current_status, s.created_at
       FROM academic.students s
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       JOIN master.semesters sem ON sem.id = s.admission_semester_id
       ORDER BY s.created_at DESC`,
    );

    return rows.map((r) => ({
      nim: r.nim,
      registrationNo: r.registration_no,
      admissionPath: r.admission_path ?? 'MANDIRI',
      academicSemesterCode: r.pddikti_semester_code,
      studyProgramCode: r.pddikti_prodi_code,
      studyProgramId: r.study_program_id,
      studyProgramExternalCode: r.external_code,
      advisorExternalEmployeeId: r.advisor_external_employee_id,
      studyProgramName: r.prodi_name,
      nik: r.nik,
      nisn: r.nisn ?? undefined,
      fullName: r.full_name,
      email: r.email ?? `${r.nim}@kampus.ac.id`,
      motherMaidenName: r.mother_maiden_name,
      status: r.current_status === 'LULUS' || r.current_status === 'DO' || r.current_status === 'CUTI'
        ? r.current_status
        : 'AKTIF',
      enrolledAtIso: r.created_at.toISOString(),
    }));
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
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');

      const existingRes = await client.query<{ nim: string }>(
        'SELECT nim FROM academic.students WHERE registration_no = $1 LIMIT 1',
        [input.registrationNo],
      );
      if (existingRes.rows[0]) {
        await client.query('COMMIT');
        const all = await this.listStudents();
        return all.find((s) => s.nim === existingRes.rows[0].nim)!;
      }

      let prodiRes = await client.query<{ id: string; pddikti_prodi_code: string; name: string }>(
        `SELECT id, pddikti_prodi_code, name
         FROM master.study_programs
         WHERE pddikti_prodi_code = $1 OR external_code = $1
         LIMIT 1`,
        [input.targetProdiCode],
      );
      if (!prodiRes.rows[0]) {
        prodiRes = await client.query<{ id: string; pddikti_prodi_code: string; name: string }>(
          `INSERT INTO master.study_programs (external_code, pddikti_prodi_code, name, degree_level)
           VALUES ($1, $2, $3, 'S1')
           RETURNING id, pddikti_prodi_code, name`,
          [`prodi-${input.targetProdiCode}`, input.targetProdiCode, input.targetProdiName],
        );
      }
      const prodi = prodiRes.rows[0];

      const semRes = await client.query<{ id: string }>(
        'SELECT id FROM master.semesters WHERE pddikti_semester_code = $1 LIMIT 1',
        [input.academicSemesterCode],
      );
      if (!semRes.rows[0]) {
        throw new NotFoundException(
          `Semester ${input.academicSemesterCode} belum terdaftar di SIAKAD`,
        );
      }
      const semesterId = semRes.rows[0].id;

      const year = input.academicSemesterCode.slice(0, 4);
      const countRes = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM academic.students
         WHERE study_program_id = $1 AND nim LIKE $2`,
        [prodi.id, `${year}${prodi.pddikti_prodi_code}%`],
      );
      const seq = String(Number(countRes.rows[0].total) + 1).padStart(3, '0');
      const nim = `${year}${prodi.pddikti_prodi_code}${seq}`;

      const inserted = await client.query<{ id: string; created_at: Date }>(
        `INSERT INTO academic.students (
           sso_subject, nim, registration_no, admission_path,
           study_program_id, admission_semester_id, advisor_external_employee_id,
           nik, nisn, full_name, email, mother_maiden_name, current_status
         )
         VALUES ($1, $2, $3, $4, $5, $6, 'emp-budi-001', $7, $8, $9, $10, $11, 'AKTIF')
         RETURNING id, created_at`,
        [
          `sso-${nim}`,
          nim,
          input.registrationNo,
          input.admissionPath,
          prodi.id,
          semesterId,
          input.nik,
          input.nisn ?? null,
          input.fullName,
          input.email,
          input.motherMaidenName,
        ],
      );

      await client.query(
        `INSERT INTO academic.student_semester_statuses (
           student_id, semester_id, status, ips, ipk, semester_sks, cumulative_sks, max_allowed_sks
         )
         VALUES ($1, $2, 'AKTIF', 0.00, 0.00, 0, 0, 24)`,
        [inserted.rows[0].id, semesterId],
      );

      await client.query('COMMIT');
      return {
        nim,
        registrationNo: input.registrationNo,
        admissionPath: input.admissionPath,
        academicSemesterCode: input.academicSemesterCode,
        studyProgramCode: prodi.pddikti_prodi_code,
        studyProgramName: prodi.name,
        nik: input.nik,
        nisn: input.nisn,
        fullName: input.fullName,
        email: input.email,
        motherMaidenName: input.motherMaidenName,
        status: 'AKTIF',
        enrolledAtIso: inserted.rows[0].created_at.toISOString(),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listClasses(): Promise<ClassOffering[]> {
    const { rows } = await this.getPool().query<{
      id: string;
      external_code: string | null;
      pddikti_semester_code: string;
      prodi_key: string;
      course_code: string;
      course_name: string;
      sks: number;
      lecturer_external_employee_id: string;
      lecturer_name: string | null;
      lecturer_nidn: string | null;
      capacity: number;
      enrolled_count: number;
      class_name: string | null;
      course_id: string | null;
      day_of_week: string | null;
      start_time: string | null;
      end_time: string | null;
      room: string | null;
    }>(
      `SELECT co.id, co.external_code, sem.pddikti_semester_code,
              COALESCE(sp.external_code, sp.pddikti_prodi_code) AS prodi_key,
              co.course_code, co.course_name, co.sks,
              co.lecturer_external_employee_id,
              ec.full_name_with_titles AS lecturer_name, ec.nidn_or_nip AS lecturer_nidn,
              co.capacity, co.enrolled_count,
              co.class_name, co.course_id, co.day_of_week, co.start_time::text AS start_time,
              co.end_time::text AS end_time, co.room
       FROM academic.class_offerings co
       JOIN master.semesters sem ON sem.id = co.semester_id
       JOIN master.study_programs sp ON sp.id = co.study_program_id
       LEFT JOIN integration.hris_employee_cache ec
         ON ec.external_employee_id = co.lecturer_external_employee_id
       WHERE COALESCE(co.is_active, TRUE)
       ORDER BY co.course_code`,
    );

    return rows.map((r) => ({
      id: r.external_code ?? r.id,
      courseId: r.course_id,
      semesterCode: r.pddikti_semester_code,
      studyProgramId: r.prodi_key,
      courseCode: r.course_code,
      courseName: r.course_name,
      sks: r.sks,
      lecturerEmployeeId: r.lecturer_external_employee_id,
      lecturerName: r.lecturer_name,
      lecturerNidn: r.lecturer_nidn,
      capacity: r.capacity,
      enrolledCount: r.enrolled_count,
      className: r.class_name ?? undefined,
      dayOfWeek: r.day_of_week,
      startTime: r.start_time ? r.start_time.slice(0, 5) : null,
      endTime: r.end_time ? r.end_time.slice(0, 5) : null,
      room: r.room,
    }));
  }

  /** Peserta KRS pada kelas-kelas yang diampu satu dosen (untuk Portal Dosen). */
  async listLecturerClassParticipants(
    employeeId: string,
    semesterCode?: string,
  ): Promise<
    Array<{
      nim: string;
      fullName: string;
      email: string | null;
      status: string;
      studyProgramName: string;
      advisorExternalEmployeeId: string | null;
      classId: string;
      courseCode: string;
      approvalStatus: string;
      semesterCode: string;
    }>
  > {
    const { rows } = await this.getPool().query<{
      nim: string;
      full_name: string;
      email: string | null;
      current_status: string;
      prodi_name: string;
      advisor_external_employee_id: string | null;
      class_key: string;
      course_code: string;
      approval_status: string;
      pddikti_semester_code: string;
    }>(
      `SELECT s.nim, s.full_name, s.email, s.current_status, sp.name AS prodi_name,
              s.advisor_external_employee_id,
              COALESCE(co.external_code, co.id::text) AS class_key,
              co.course_code, kh.approval_status, sem.pddikti_semester_code
       FROM academic.krs_items ki
       JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
       JOIN academic.students s ON s.id = kh.student_id
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       JOIN academic.class_offerings co ON co.id = ki.class_offering_id
       JOIN master.semesters sem ON sem.id = co.semester_id
       WHERE co.lecturer_external_employee_id = $1
         AND ($2::text IS NULL OR sem.pddikti_semester_code = $2)
       ORDER BY co.course_code, s.full_name`,
      [employeeId, semesterCode ?? null],
    );
    return rows.map((r) => ({
      nim: r.nim,
      fullName: r.full_name,
      email: r.email,
      status: r.current_status,
      studyProgramName: r.prodi_name,
      advisorExternalEmployeeId: r.advisor_external_employee_id,
      classId: r.class_key,
      courseCode: r.course_code,
      approvalStatus: r.approval_status,
      semesterCode: r.pddikti_semester_code,
    }));
  }

  /** KRS anak bimbingan yang masih menunggu persetujuan PA (untuk Portal Dosen). */
  async listPendingKrsForAdvisor(
    employeeId: string,
    semesterCode?: string,
  ): Promise<
    Array<{
      nim: string;
      fullName: string;
      studyProgramName: string;
      semesterCode: string;
      totalSks: number;
      approvalStatus: string;
      classIds: string[];
    }>
  > {
    const { rows } = await this.getPool().query<{
      nim: string;
      full_name: string;
      prodi_name: string;
      pddikti_semester_code: string;
      total_sks: number;
      approval_status: string;
      class_keys: string[];
    }>(
      `SELECT s.nim, s.full_name, sp.name AS prodi_name, sem.pddikti_semester_code,
              kh.total_sks, kh.approval_status,
              ARRAY_AGG(COALESCE(co.external_code, co.id::text)) AS class_keys
       FROM academic.krs_headers kh
       JOIN academic.students s ON s.id = kh.student_id AND s.advisor_external_employee_id = $1
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       JOIN master.semesters sem ON sem.id = kh.semester_id
       LEFT JOIN academic.krs_items ki ON ki.krs_header_id = kh.id
       LEFT JOIN academic.class_offerings co ON co.id = ki.class_offering_id
       WHERE kh.approval_status = 'DIAJUKAN'
         AND ($2::text IS NULL OR sem.pddikti_semester_code = $2)
       GROUP BY s.nim, s.full_name, sp.name, sem.pddikti_semester_code, kh.total_sks, kh.approval_status
       ORDER BY s.full_name`,
      [employeeId, semesterCode ?? null],
    );
    return rows.map((r) => ({
      nim: r.nim,
      fullName: r.full_name,
      studyProgramName: r.prodi_name,
      semesterCode: r.pddikti_semester_code,
      totalSks: Number(r.total_sks),
      approvalStatus: r.approval_status,
      classIds: (r.class_keys ?? []).filter(Boolean),
    }));
  }

  async getKrs(nim: string): Promise<KrsRecord | null> {
    const { rows } = await this.getPool().query<{
      krs_header_id: string;
      nim: string;
      prodi_key: string;
      pddikti_semester_code: string;
      total_sks: number;
      approval_status: 'DIAJUKAN' | 'DISETUJUI_PA';
      approved_by_external_employee_id: string | null;
    }>(
      `SELECT kh.id AS krs_header_id, s.nim,
              COALESCE(sp.external_code, sp.pddikti_prodi_code) AS prodi_key,
              sem.pddikti_semester_code, kh.total_sks,
              kh.approval_status, kh.approved_by_external_employee_id
       FROM academic.krs_headers kh
       JOIN academic.students s ON s.id = kh.student_id
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       JOIN master.semesters sem ON sem.id = kh.semester_id
       WHERE s.nim = $1
       ORDER BY sem.pddikti_semester_code DESC
       LIMIT 1`,
      [nim],
    );

    if (!rows[0]) {
      return null;
    }

    const header = rows[0];
    const itemsRes = await this.getPool().query<{ class_key: string }>(
      `SELECT COALESCE(co.external_code, co.id::text) AS class_key
       FROM academic.krs_items ki
       JOIN academic.class_offerings co ON co.id = ki.class_offering_id
       WHERE ki.krs_header_id = $1`,
      [header.krs_header_id],
    );

    const lmsRes = await this.getPool().query<{
      class_key: string;
      lms_mode: 'GOOGLE_CLASSROOM' | 'INTERNAL_LMS';
      external_course_id: string;
      last_synced_at: Date | null;
    }>(
      `SELECT COALESCE(co.external_code, co.id::text) AS class_key,
              lm.lms_mode, lm.external_course_id, lm.last_synced_at
       FROM academic.krs_items ki
       JOIN academic.class_offerings co ON co.id = ki.class_offering_id
       JOIN integration.lms_course_mappings lm ON lm.class_offering_id = co.id
       WHERE ki.krs_header_id = $1`,
      [header.krs_header_id],
    );

    return {
      nim: header.nim,
      studyProgramId: header.prodi_key,
      semesterCode: header.pddikti_semester_code,
      classIds: itemsRes.rows.map((i) => i.class_key),
      totalSks: header.total_sks,
      approvalStatus: header.approval_status,
      approvedByPosition: header.approved_by_external_employee_id ?? undefined,
      lmsEnrollments: lmsRes.rows.map((l) => ({
        lmsMode: l.lms_mode,
        classOfferingId: l.class_key,
        externalCourseId: l.external_course_id,
        enrolledStudentNim: header.nim,
        syncedAtIso: (l.last_synced_at ?? new Date()).toISOString(),
      })),
    };
  }

  async saveFinanceClearanceCache(
    nim: string,
    semesterCode: string,
    isCleared: boolean,
    reason: string,
  ): Promise<void> {
    await this.getPool().query(
      `INSERT INTO integration.finance_clearance_cache (nim, semester_code, is_cleared, reason, synced_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (nim, semester_code) DO UPDATE
         SET is_cleared = EXCLUDED.is_cleared, reason = EXCLUDED.reason, synced_at = NOW()`,
      [nim, semesterCode, isCleared, reason],
    );
  }

  async saveHrisEmployeeCache(profile: HrisEmployeeProfile): Promise<void> {
    await this.getPool().query(
      `INSERT INTO integration.hris_employee_cache (
         external_employee_id, nidn_or_nip, full_name_with_titles,
         employment_status, active_positions_json, synced_at
       )
       VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
       ON CONFLICT (external_employee_id) DO UPDATE
         SET nidn_or_nip = EXCLUDED.nidn_or_nip,
             full_name_with_titles = EXCLUDED.full_name_with_titles,
             employment_status = EXCLUDED.employment_status,
             active_positions_json = EXCLUDED.active_positions_json,
             synced_at = NOW()`,
      [
        profile.employeeId,
        profile.nidnOrNip,
        profile.fullNameWithTitles,
        profile.employmentStatus,
        JSON.stringify(profile.activePositions),
      ],
    );
  }

  async getPrerequisiteStatus(
    nim: string,
    courseCodes: string[],
  ): Promise<Record<string, Array<{ prerequisiteCode: string; prerequisiteName: string; minGradePoint: number; met: boolean; latestGradePoint: number | null }>>> {
    const result: Record<string, Array<{ prerequisiteCode: string; prerequisiteName: string; minGradePoint: number; met: boolean; latestGradePoint: number | null }>> = {};
    const codes = Array.from(new Set(courseCodes.map((c) => c.toUpperCase())));
    if (codes.length === 0) return result;

    const stuRes = await this.getPool().query<{ id: string; curriculum_id: string | null; study_program_id: string }>(
      'SELECT id, curriculum_id, study_program_id FROM academic.students WHERE nim = $1 LIMIT 1',
      [nim],
    );
    const stu = stuRes.rows[0];
    if (!stu) return result;

    const preRes = await this.getPool().query<{
      course_code: string;
      prerequisite_code: string;
      prerequisite_name: string;
      min_grade_point: string;
    }>(
      `SELECT mc.code AS course_code, pre.code AS prerequisite_code, pre.name AS prerequisite_name,
              p.min_grade_point::text
       FROM master.courses mc
       JOIN master.curricula cu ON cu.id = mc.curriculum_id
       JOIN master.course_prerequisites p ON p.course_id = mc.id
       JOIN master.courses pre ON pre.id = p.prerequisite_course_id
       WHERE UPPER(mc.code) = ANY($1)
         AND cu.study_program_id = $2
         AND ($3::uuid IS NULL OR cu.id = $3::uuid OR mc.curriculum_id = $3::uuid)`,
      [codes, stu.study_program_id, stu.curriculum_id],
    );

    for (const row of preRes.rows) {
      const gradeRes = await this.getPool().query<{ best: string | null }>(
        `SELECT MAX(ki.grade_point)::text AS best
         FROM academic.krs_items ki
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN academic.class_offerings co ON co.id = ki.class_offering_id
         WHERE kh.student_id = $1 AND UPPER(co.course_code) = UPPER($2) AND ki.grade_point IS NOT NULL`,
        [stu.id, row.prerequisite_code],
      );
      const best = gradeRes.rows[0]?.best != null ? Number(gradeRes.rows[0].best) : null;
      const min = Number(row.min_grade_point);
      const key = row.course_code.toUpperCase();
      result[key] = result[key] ?? [];
      result[key].push({
        prerequisiteCode: row.prerequisite_code,
        prerequisiteName: row.prerequisite_name,
        minGradePoint: min,
        met: best != null && best >= min,
        latestGradePoint: best,
      });
    }
    return result;
  }

  async submitKrsFase2(
    nim: string,
    studyProgramId: string,
    semesterCode: string,
    classIds: string[],
  ): Promise<KrsRecord> {
    const uniqueIds = Array.from(new Set(classIds));
    if (uniqueIds.length !== classIds.length) {
      throw new BadRequestException('Ada kelas yang dipilih dua kali dalam satu KRS');
    }
    if (uniqueIds.length === 0) {
      throw new BadRequestException('Pilih minimal satu mata kuliah untuk KRS');
    }

    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');

      const stuRes = await client.query<{
        id: string; study_program_id: string; curriculum_id: string | null; current_status: string;
      }>(
        `SELECT id, study_program_id, curriculum_id, current_status
         FROM academic.students WHERE nim = $1 FOR UPDATE`,
        [nim],
      );
      const stu = stuRes.rows[0];
      if (!stu) throw new NotFoundException(`Mahasiswa dengan NIM ${nim} tidak ditemukan`);
      if (stu.current_status !== 'AKTIF') {
        throw new ForbiddenException(
          `Mahasiswa berstatus ${stu.current_status}. Hanya mahasiswa AKTIF yang bisa mengisi KRS.`,
        );
      }

      const semRes = await client.query<{
        id: string; krs_start_at: Date | null; krs_end_at: Date | null; krs_revision_end_at: Date | null;
      }>(
        'SELECT id, krs_start_at, krs_end_at, krs_revision_end_at FROM master.semesters WHERE pddikti_semester_code = $1',
        [semesterCode],
      );
      const sem = semRes.rows[0];
      if (!sem) throw new NotFoundException(`Semester ${semesterCode} tidak ditemukan`);

      const existingRes = await client.query<{
        id: string; approval_status: string; revision_count: number;
      }>(
        `SELECT id, approval_status, revision_count FROM academic.krs_headers
         WHERE student_id = $1 AND semester_id = $2 FOR UPDATE`,
        [stu.id, sem.id],
      );
      const existing = existingRes.rows[0] ?? null;

      const now = new Date();
      if (existing?.approval_status === 'DISETUJUI_PA') {
        throw new ForbiddenException('KRS semester ini sudah disetujui dosen PA/Kaprodi dan tidak bisa diubah lagi');
      }
      if (existing) {
        const revisionDeadline = sem.krs_revision_end_at ?? sem.krs_end_at;
        if (revisionDeadline && now > revisionDeadline) {
          throw new ForbiddenException(`Masa revisi KRS semester ${semesterCode} sudah ditutup`);
        }
      } else {
        if (sem.krs_start_at && now < sem.krs_start_at) {
          throw new ForbiddenException(`Masa pengisian KRS semester ${semesterCode} belum dibuka`);
        }
        if (sem.krs_end_at && now > sem.krs_end_at) {
          throw new ForbiddenException(`Masa pengisian KRS semester ${semesterCode} sudah ditutup`);
        }
      }

      const oldClassRows = existing
        ? (await client.query<{ class_offering_id: string }>(
            'SELECT class_offering_id FROM academic.krs_items WHERE krs_header_id = $1',
            [existing.id],
          )).rows
        : [];
      const oldClassIds = new Set(oldClassRows.map((r) => r.class_offering_id));

      const lockedClasses: Array<{
        id: string; course_code: string; course_name: string; sks: number;
        capacity: number; enrolled_count: number; day_of_week: string | null;
        start_time: string | null; end_time: string | null; semester_id: string; study_program_id: string;
      }> = [];
      for (const classKey of uniqueIds) {
        const clsRes = await client.query<{
          id: string; course_code: string; course_name: string; sks: number;
          capacity: number; enrolled_count: number; day_of_week: string | null;
          start_time: string | null; end_time: string | null; room: string | null;
          semester_id: string; study_program_id: string; is_active: boolean;
        }>(
          `SELECT id, course_code, course_name, sks, capacity, enrolled_count,
                  day_of_week, start_time::text AS start_time, end_time::text AS end_time, room,
                  semester_id, study_program_id, COALESCE(is_active, TRUE) AS is_active
           FROM academic.class_offerings
           WHERE external_code = $1 OR id::text = $1
           FOR UPDATE`,
          [classKey],
        );
        const cls = clsRes.rows[0];
        if (!cls) throw new NotFoundException(`Kelas ${classKey} tidak ditemukan`);
        if (!cls.is_active) throw new BadRequestException(`Kelas ${cls.course_code} sedang dinonaktifkan`);
        if (cls.semester_id !== sem.id) {
          throw new BadRequestException(`Kelas ${cls.course_code} bukan penawaran semester ${semesterCode}`);
        }
        if (cls.study_program_id !== stu.study_program_id) {
          throw new BadRequestException(`Kelas ${cls.course_code} bukan untuk program studi mahasiswa ini`);
        }
        const heldByStudent = oldClassIds.has(cls.id) ? 1 : 0;
        if (cls.enrolled_count - heldByStudent >= cls.capacity) {
          throw new BadRequestException(`Kuota kelas ${cls.course_code} sudah penuh`);
        }
        lockedClasses.push(cls);
      }

      const seenCodes = new Set<string>();
      for (const cls of lockedClasses) {
        const code = cls.course_code.toUpperCase();
        if (seenCodes.has(code)) {
          throw new BadRequestException(`Mata kuliah ${code} diambil dua kali dalam satu KRS. Pilih satu kelasnya saja.`);
        }
        seenCodes.add(code);
      }

      for (let i = 0; i < lockedClasses.length; i++) {
        for (let j = i + 1; j < lockedClasses.length; j++) {
          const a = lockedClasses[i];
          const b = lockedClasses[j];
          if (schedulesOverlap(
            { dayOfWeek: a.day_of_week, startTime: a.start_time?.slice(0, 5) ?? null, endTime: a.end_time?.slice(0, 5) ?? null },
            { dayOfWeek: b.day_of_week, startTime: b.start_time?.slice(0, 5) ?? null, endTime: b.end_time?.slice(0, 5) ?? null },
          )) {
            throw new BadRequestException(
              `Jadwal bentrok: ${a.course_code} (${a.day_of_week} ${a.start_time?.slice(0, 5)}-${a.end_time?.slice(0, 5)}) dengan ${b.course_code} (${b.day_of_week} ${b.start_time?.slice(0, 5)}-${b.end_time?.slice(0, 5)})`,
            );
          }
        }
      }

      const totalSks = lockedClasses.reduce((sum, c) => sum + c.sks, 0);
      let maxAllowedSks: number;
      const statusRes = await client.query<{ max_allowed_sks: number; ips: string }>(
        `SELECT max_allowed_sks, ips::text FROM academic.student_semester_statuses
         WHERE student_id = $1 AND semester_id = $2`,
        [stu.id, sem.id],
      );
      if (statusRes.rows[0]) {
        maxAllowedSks = statusRes.rows[0].max_allowed_sks;
      } else {
        const prevRes = await client.query<{ ips: string }>(
          `SELECT sss.ips::text FROM academic.student_semester_statuses sss
           JOIN master.semesters psem ON psem.id = sss.semester_id
           WHERE sss.student_id = $1 AND psem.pddikti_semester_code < $2
           ORDER BY psem.pddikti_semester_code DESC LIMIT 1`,
          [stu.id, semesterCode],
        );
        if (prevRes.rows[0]) {
          maxAllowedSks = maxSksFromIps(Number(prevRes.rows[0].ips));
        } else {
          const setRes = await client.query<{ first_semester_max_sks: number }>(
            'SELECT first_semester_max_sks FROM master.academic_settings WHERE id = 1',
          );
          maxAllowedSks = setRes.rows[0]?.first_semester_max_sks ?? 24;
        }
      }
      if (totalSks > maxAllowedSks) {
        throw new BadRequestException(
          `Total SKS yang dipilih ${totalSks} melebihi batas izin ${maxAllowedSks} SKS untuk semester ini`,
        );
      }

      // Prasyarat dari kurikulum mahasiswa.
      const selectedCodes = lockedClasses.map((c) => c.course_code.toUpperCase());
      for (const cls of lockedClasses) {
        const preRes = await client.query<{ prerequisite_code: string; min_grade_point: string }>(
          `SELECT pre.code AS prerequisite_code, p.min_grade_point::text
           FROM master.courses mc
           JOIN master.curricula cu ON cu.id = mc.curriculum_id
           JOIN master.course_prerequisites p ON p.course_id = mc.id
           JOIN master.courses pre ON pre.id = p.prerequisite_course_id
           WHERE UPPER(mc.code) = UPPER($1)
             AND cu.study_program_id = $2
             AND ($3::uuid IS NULL OR mc.curriculum_id = $3::uuid)`,
          [cls.course_code, stu.study_program_id, stu.curriculum_id],
        );
        for (const pre of preRes.rows) {
          const preCode = pre.prerequisite_code.toUpperCase();
          const minPoint = Number(pre.min_grade_point);
          if (selectedCodes.includes(preCode)) {
            throw new BadRequestException(
              `Mata kuliah ${cls.course_code} mensyaratkan ${preCode} lulus dulu, tidak bisa diambil bersamaan dalam KRS ini`,
            );
          }
          const passedRes = await client.query<{ best: string | null }>(
            `SELECT MAX(ki.grade_point)::text AS best
             FROM academic.krs_items ki
             JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
             JOIN academic.class_offerings co ON co.id = ki.class_offering_id
             WHERE kh.student_id = $1 AND UPPER(co.course_code) = $2 AND ki.grade_point IS NOT NULL`,
            [stu.id, preCode],
          );
          const best = passedRes.rows[0]?.best != null ? Number(passedRes.rows[0].best) : null;
          if (best == null || best < minPoint) {
            throw new BadRequestException(
              `Prasyarat belum terpenuhi: ${cls.course_code} membutuhkan ${preCode} dengan bobot nilai minimal ${minPoint} (nilai mahasiswa: ${best ?? 'belum ada'})`,
            );
          }
        }
      }

      // Lepaskan kursi KRS lama, lalu ambil kursi baru (revisi tidak menggandakan kuota).
      if (existing) {
        for (const oldId of oldClassIds) {
          await client.query(
            'UPDATE academic.class_offerings SET enrolled_count = GREATEST(enrolled_count - 1, 0) WHERE id = $1',
            [oldId],
          );
        }
        await client.query('DELETE FROM academic.krs_items WHERE krs_header_id = $1', [existing.id]);
      }
      for (const cls of lockedClasses) {
        await client.query(
          'UPDATE academic.class_offerings SET enrolled_count = enrolled_count + 1 WHERE id = $1',
          [cls.id],
        );
      }

      const isSameSet = existing
        ? oldClassIds.size === lockedClasses.length && lockedClasses.every((c) => oldClassIds.has(c.id))
        : false;
      const headerRes = await client.query<{ id: string }>(
        `INSERT INTO academic.krs_headers
           (student_id, semester_id, approval_status, total_sks, submitted_at, revision_count)
         VALUES ($1, $2, 'DIAJUKAN', $3, NOW(), 0)
         ON CONFLICT (student_id, semester_id) DO UPDATE
           SET approval_status = 'DIAJUKAN', total_sks = EXCLUDED.total_sks,
               approved_by_external_employee_id = NULL, approved_at = NULL,
               submitted_at = NOW(),
               revision_count = academic.krs_headers.revision_count + CASE WHEN $4 THEN 0 ELSE 1 END
         RETURNING id`,
        [stu.id, sem.id, totalSks, isSameSet],
      );

      for (const cls of lockedClasses) {
        await client.query(
          `INSERT INTO academic.krs_items (krs_header_id, class_offering_id)
           VALUES ($1, $2)`,
          [headerRes.rows[0].id, cls.id],
        );
      }

      await client.query('COMMIT');
      return {
        nim,
        studyProgramId,
        semesterCode,
        classIds: uniqueIds,
        totalSks,
        approvalStatus: 'DIAJUKAN',
        lmsEnrollments: [],
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async submitKrsTransactional(
    nim: string,
    studyProgramId: string,
    semesterCode: string,
    classIds: string[],
  ): Promise<KrsRecord> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');

      const studentRes = await client.query<{ id: string }>(
        'SELECT id FROM academic.students WHERE nim = $1 LIMIT 1',
        [nim],
      );
      if (!studentRes.rows[0]) {
        throw new NotFoundException(`Mahasiswa dengan NIM ${nim} tidak ditemukan`);
      }

      const semRes = await client.query<{ id: string }>(
        'SELECT id FROM master.semesters WHERE pddikti_semester_code = $1 LIMIT 1',
        [semesterCode],
      );
      if (!semRes.rows[0]) {
        throw new NotFoundException(`Semester ${semesterCode} tidak ditemukan`);
      }

      const lockedClasses: Array<{ id: string; course_code: string; sks: number }> = [];
      for (const classKey of classIds) {
        const clsRes = await client.query<{
          id: string;
          course_code: string;
          sks: number;
          capacity: number;
          enrolled_count: number;
        }>(
          `SELECT id, course_code, sks, capacity, enrolled_count
           FROM academic.class_offerings
           WHERE external_code = $1 OR id::text = $1
           FOR UPDATE`,
          [classKey],
        );
        const cls = clsRes.rows[0];
        if (!cls) {
          throw new NotFoundException(`Kelas ${classKey} tidak ditemukan`);
        }
        if (cls.enrolled_count >= cls.capacity) {
          throw new BadRequestException(`Kuota kelas ${cls.course_code} sudah penuh`);
        }
        lockedClasses.push(cls);
      }

      const totalSks = lockedClasses.reduce((sum, c) => sum + c.sks, 0);
      if (totalSks > 24) {
        throw new BadRequestException('Batas maksimal pengambilan SKS per semester adalah 24 SKS');
      }

      for (const cls of lockedClasses) {
        await client.query(
          'UPDATE academic.class_offerings SET enrolled_count = enrolled_count + 1 WHERE id = $1',
          [cls.id],
        );
      }

      const headerRes = await client.query<{ id: string }>(
        `INSERT INTO academic.krs_headers (student_id, semester_id, approval_status, total_sks)
         VALUES ($1, $2, 'DIAJUKAN', $3)
         ON CONFLICT (student_id, semester_id) DO UPDATE
           SET approval_status = 'DIAJUKAN', total_sks = EXCLUDED.total_sks
         RETURNING id`,
        [studentRes.rows[0].id, semRes.rows[0].id, totalSks],
      );

      await client.query('DELETE FROM academic.krs_items WHERE krs_header_id = $1', [
        headerRes.rows[0].id,
      ]);

      for (const cls of lockedClasses) {
        await client.query(
          `INSERT INTO academic.krs_items (krs_header_id, class_offering_id)
           VALUES ($1, $2)`,
          [headerRes.rows[0].id, cls.id],
        );
      }

      await client.query('COMMIT');
      return {
        nim,
        studyProgramId,
        semesterCode,
        classIds,
        totalSks,
        approvalStatus: 'DIAJUKAN',
        lmsEnrollments: [],
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async markKrsApproved(
    nim: string,
    semesterCode: string,
    approvedByLabel: string,
    lmsEnrollments: LmsEnrollmentResult[],
    classIds: string[],
  ): Promise<KrsRecord> {
    await this.getPool().query(
      `UPDATE academic.krs_headers kh
       SET approval_status = 'DISETUJUI_PA',
           approved_by_external_employee_id = $1,
           approved_at = NOW()
       FROM academic.students s, master.semesters sem
       WHERE kh.student_id = s.id
         AND kh.semester_id = sem.id
         AND s.nim = $2
         AND sem.pddikti_semester_code = $3`,
      [approvedByLabel, nim, semesterCode],
    );

    for (let i = 0; i < classIds.length; i++) {
      const classKey = classIds[i];
      const enrollment = lmsEnrollments[i];
      if (!enrollment) continue;

      const clsRes = await this.getPool().query<{ id: string }>(
        'SELECT id FROM academic.class_offerings WHERE external_code = $1 OR id::text = $1 LIMIT 1',
        [classKey],
      );
      if (clsRes.rows[0]) {
        await this.getPool().query(
          `INSERT INTO integration.lms_course_mappings (
             class_offering_id, lms_mode, external_course_id, last_synced_at
           )
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (class_offering_id, lms_mode) DO UPDATE
             SET external_course_id = EXCLUDED.external_course_id, last_synced_at = NOW()`,
          [clsRes.rows[0].id, enrollment.lmsMode, enrollment.externalCourseId],
        );
      }
    }

    const updated = await this.getKrs(nim);
    return updated!;
  }

  async getStudentDetail(nim: string): Promise<StudentDetailRecord | null> {
    const { rows } = await this.getPool().query<{
      nim: string;
      full_name: string;
      email: string | null;
      registration_no: string | null;
      admission_path: string | null;
      current_status: string;
      ukt_group: number | null;
      is_kip_kuliah: boolean;
      advisor_external_employee_id: string | null;
      advisor_name: string | null;
      advisor_nidn: string | null;
      pddikti_prodi_code: string;
      prodi_external_code: string | null;
      prodi_name: string;
      degree_level: string;
      faculty_name: string | null;
      program_head_name: string | null;
      admission_semester_code: string;
      admission_semester_name: string;
      created_at: Date;
    }>(
      `SELECT s.nim, s.full_name, s.email, s.registration_no, s.admission_path,
              s.current_status, s.ukt_group, s.is_kip_kuliah, s.advisor_external_employee_id,
              adv.full_name_with_titles AS advisor_name, adv.nidn_or_nip AS advisor_nidn,
              sp.pddikti_prodi_code, sp.external_code AS prodi_external_code, sp.name AS prodi_name,
              sp.degree_level,
              fac.name AS faculty_name,
              head.full_name_with_titles AS program_head_name,
              adm.pddikti_semester_code AS admission_semester_code,
              adm.name AS admission_semester_name,
              s.created_at
       FROM academic.students s
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       JOIN master.semesters adm ON adm.id = s.admission_semester_id
       LEFT JOIN master.faculties fac ON fac.id = sp.faculty_id
       LEFT JOIN integration.hris_employee_cache adv
         ON adv.external_employee_id = s.advisor_external_employee_id
       LEFT JOIN integration.hris_employee_cache head
         ON head.external_employee_id = sp.head_external_employee_id
       WHERE s.nim = $1
       LIMIT 1`,
      [nim],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      nim: r.nim,
      fullName: r.full_name,
      email: r.email ?? `${r.nim}@kampus.ac.id`,
      registrationNo: r.registration_no,
      admissionPath: r.admission_path,
      status: r.current_status,
      uktGroup: r.ukt_group,
      isKipKuliah: r.is_kip_kuliah,
      advisorExternalEmployeeId: r.advisor_external_employee_id,
      advisorName: r.advisor_name,
      advisorNidn: r.advisor_nidn,
      studyProgramCode: r.pddikti_prodi_code,
      studyProgramKey: r.prodi_external_code ?? r.pddikti_prodi_code,
      studyProgramName: r.prodi_name,
      degreeLevel: r.degree_level,
      facultyName: r.faculty_name,
      programHeadName: r.program_head_name,
      admissionSemesterCode: r.admission_semester_code,
      admissionSemesterName: r.admission_semester_name,
      enrolledAtIso: r.created_at.toISOString(),
    };
  }

  async listSemesters(): Promise<SemesterRecord[]> {
    const { rows } = await this.getPool().query<{
      pddikti_semester_code: string;
      name: string;
      semester_type: string;
      academic_year_label: string | null;
      krs_start_at: Date | null;
      krs_end_at: Date | null;
      krs_revision_end_at: Date | null;
      grade_lock_at: Date | null;
      is_active: boolean;
    }>(
      `SELECT sem.pddikti_semester_code, sem.name, sem.semester_type,
              ay.label AS academic_year_label,
              sem.krs_start_at, sem.krs_end_at, sem.krs_revision_end_at, sem.grade_lock_at, sem.is_active
       FROM master.semesters sem
       LEFT JOIN master.academic_years ay ON ay.id = sem.academic_year_id
       ORDER BY sem.pddikti_semester_code DESC`,
    );
    return rows.map((r) => ({
      code: r.pddikti_semester_code,
      name: r.name,
      type: r.semester_type,
      academicYearLabel: r.academic_year_label,
      krsStartAtIso: r.krs_start_at ? r.krs_start_at.toISOString() : null,
      krsEndAtIso: r.krs_end_at ? r.krs_end_at.toISOString() : null,
      krsRevisionEndAtIso: r.krs_revision_end_at ? r.krs_revision_end_at.toISOString() : null,
      gradeLockAtIso: r.grade_lock_at ? r.grade_lock_at.toISOString() : null,
      isActive: r.is_active,
    }));
  }

  async getSemester(code: string): Promise<SemesterRecord | null> {
    const all = await this.listSemesters();
    return all.find((s) => s.code === code) ?? null;
  }

  /** Kop lembar cetak: nama dan alamat resmi kampus dari Profil Kampus. */
  async getInstitutionSummary(): Promise<{ name: string; address: string | null } | null> {
    const { rows } = await this.getPool().query<{ name: string; address: string | null }>(
      `SELECT name, address FROM master.institution_profile WHERE id = 1`,
    );
    return rows[0] ?? null;
  }

  async getStudentSemesterStatus(
    nim: string,
    semesterCode: string,
  ): Promise<StudentSemesterStatusRecord | null> {
    const { rows } = await this.getPool().query<{
      semester_code: string;
      status: string;
      ips: string | null;
      ipk: string | null;
      semester_sks: number | null;
      cumulative_sks: number | null;
      max_allowed_sks: number | null;
    }>(
      `SELECT sem.pddikti_semester_code AS semester_code, sss.status,
              sss.ips::text, sss.ipk::text, sss.semester_sks, sss.cumulative_sks, sss.max_allowed_sks
       FROM academic.students s
       JOIN master.semesters sem ON sem.pddikti_semester_code = $2
       LEFT JOIN academic.student_semester_statuses sss
         ON sss.student_id = s.id AND sss.semester_id = sem.id
       WHERE s.nim = $1
       LIMIT 1`,
      [nim, semesterCode],
    );
    const r = rows[0];
    if (!r || !r.status) return null;
    return {
      semesterCode: r.semester_code,
      status: r.status,
      ips: r.ips != null ? Number(r.ips) : 0,
      ipk: r.ipk != null ? Number(r.ipk) : 0,
      semesterSks: r.semester_sks ?? 0,
      cumulativeSks: r.cumulative_sks ?? 0,
      maxAllowedSks: r.max_allowed_sks ?? 24,
    };
  }

  async listStudentSemesterHistory(nim: string): Promise<StudentSemesterStatusRecord[]> {
    const { rows } = await this.getPool().query<{
      semester_code: string;
      status: string;
      ips: string | null;
      ipk: string | null;
      semester_sks: number | null;
      cumulative_sks: number | null;
      max_allowed_sks: number | null;
    }>(
      `SELECT sem.pddikti_semester_code AS semester_code, sss.status,
              sss.ips::text, sss.ipk::text, sss.semester_sks, sss.cumulative_sks, sss.max_allowed_sks
       FROM academic.student_semester_statuses sss
       JOIN academic.students s ON s.id = sss.student_id
       JOIN master.semesters sem ON sem.id = sss.semester_id
       WHERE s.nim = $1
       ORDER BY sem.pddikti_semester_code ASC`,
      [nim],
    );
    return rows.map((r) => ({
      semesterCode: r.semester_code,
      status: r.status,
      ips: r.ips != null ? Number(r.ips) : 0,
      ipk: r.ipk != null ? Number(r.ipk) : 0,
      semesterSks: r.semester_sks ?? 0,
      cumulativeSks: r.cumulative_sks ?? 0,
      maxAllowedSks: r.max_allowed_sks ?? 24,
    }));
  }
}

export interface StudentDetailRecord {
  nim: string;
  fullName: string;
  email: string;
  registrationNo: string | null;
  admissionPath: string | null;
  status: string;
  uktGroup: number | null;
  isKipKuliah: boolean;
  advisorExternalEmployeeId: string | null;
  advisorName?: string | null;
  advisorNidn?: string | null;
  studyProgramCode: string;
  studyProgramKey: string;
  studyProgramName: string;
  degreeLevel: string;
  facultyName: string | null;
  programHeadName?: string | null;
  admissionSemesterCode: string;
  admissionSemesterName: string;
  enrolledAtIso: string;
}

export interface SemesterRecord {
  code: string;
  name: string;
  type: string;
  academicYearLabel?: string | null;
  krsStartAtIso: string | null;
  krsEndAtIso: string | null;
  krsRevisionEndAtIso?: string | null;
  gradeLockAtIso: string | null;
  isActive: boolean;
}

export interface StudentSemesterStatusRecord {
  semesterCode: string;
  status: string;
  ips: number;
  ipk: number;
  semesterSks: number;
  cumulativeSks: number;
  maxAllowedSks: number;
}
