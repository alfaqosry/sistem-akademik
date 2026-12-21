import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PoolClient } from 'pg';
import { SiakadDbProvider } from '../siakad-db.provider';

export interface AcademicSettingsRecord {
  attendanceMinPercent: number;
  firstSemesterMaxSks: number;
  maxSksCeiling: number;
}

export interface ClassOfferingCreateInput {
  semesterCode: string;
  studyProgramId: string;
  courseId: string | null;
  courseCode: string;
  courseName: string;
  sks: number;
  className: string;
  lecturerExternalEmployeeId: string;
  capacity: number;
  externalCode: string | null;
  dayOfWeek: string | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  notes: string | null;
}

export interface ClassOfferingRecord {
  id: string;
  externalCode: string | null;
  semesterCode: string;
  studyProgramId: string;
  studyProgramName: string;
  courseId: string | null;
  courseCode: string;
  courseName: string;
  sks: number;
  className: string;
  lecturerExternalEmployeeId: string;
  lecturerName?: string | null;
  lecturerNidn?: string | null;
  capacity: number;
  enrolledCount: number;
  dayOfWeek: string | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  isActive: boolean;
  notes: string | null;
}

@Injectable()
export class ClassOfferingsPgRepository {
  constructor(@Optional() private readonly dbProvider?: SiakadDbProvider) {}

  isEnabled(): boolean {
    return Boolean(this.dbProvider?.isEnabled());
  }

  private getPool() {
    if (!this.dbProvider) throw new Error('SiakadDbProvider belum tersedia');
    return this.dbProvider.getPool();
  }

  async getSettings(client?: PoolClient): Promise<AcademicSettingsRecord> {
    const runner = client ?? this.getPool();
    const { rows } = await runner.query<{
      attendance_min_percent: string;
      first_semester_max_sks: number;
      max_sks_ceiling: number;
    }>(
      `SELECT attendance_min_percent::text, first_semester_max_sks, max_sks_ceiling
       FROM master.academic_settings WHERE id = 1`,
    );
    const r = rows[0];
    if (!r) return { attendanceMinPercent: 75, firstSemesterMaxSks: 24, maxSksCeiling: 24 };
    return {
      attendanceMinPercent: Number(r.attendance_min_percent),
      firstSemesterMaxSks: r.first_semester_max_sks,
      maxSksCeiling: r.max_sks_ceiling,
    };
  }

  async updateSettings(input: Partial<AcademicSettingsRecord>): Promise<AcademicSettingsRecord> {
    const current = await this.getSettings();
    const next = {
      attendanceMinPercent: input.attendanceMinPercent ?? current.attendanceMinPercent,
      firstSemesterMaxSks: input.firstSemesterMaxSks ?? current.firstSemesterMaxSks,
      maxSksCeiling: input.maxSksCeiling ?? current.maxSksCeiling,
    };
    if (next.attendanceMinPercent < 0 || next.attendanceMinPercent > 100) {
      throw new BadRequestException('Batas kehadiran minimal harus di antara 0 dan 100 persen');
    }
    if (next.firstSemesterMaxSks < 1 || next.firstSemesterMaxSks > 30 || next.maxSksCeiling < 1 || next.maxSksCeiling > 30) {
      throw new BadRequestException('Batas SKS harus di antara 1 dan 30');
    }
    await this.getPool().query(
      `UPDATE master.academic_settings
       SET attendance_min_percent = $1, first_semester_max_sks = $2, max_sks_ceiling = $3, updated_at = NOW()
       WHERE id = 1`,
      [next.attendanceMinPercent, next.firstSemesterMaxSks, next.maxSksCeiling],
    );
    return next;
  }

  private async resolveSemester(client: PoolClient, code: string) {
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM master.semesters WHERE pddikti_semester_code = $1',
      [code],
    );
    if (!rows[0]) throw new NotFoundException(`Semester ${code} tidak ditemukan`);
    return rows[0];
  }

  private async resolveProgram(client: PoolClient, key: string) {
    const { rows } = await client.query<{ id: string; name: string; is_active: boolean }>(
      `SELECT id, name, is_active FROM master.study_programs
       WHERE id::text = $1 OR external_code = $1 OR pddikti_prodi_code = $1 LIMIT 1`,
      [key],
    );
    if (!rows[0]) throw new NotFoundException(`Program studi ${key} tidak ditemukan`);
    if (!rows[0].is_active) throw new BadRequestException(`Program studi ${rows[0].name} sedang nonaktif`);
    return rows[0];
  }

  async resolveCourse(courseId: string) {
    const client = await this.getPool().connect();
    try {
      const { rows } = await client.query<{
        id: string; code: string; name: string; total_sks: string;
        study_program_id: string; is_active: boolean;
      }>(
        `SELECT co.id, co.code, co.name, co.total_sks::text, cu.study_program_id, co.is_active
         FROM master.courses co
         JOIN master.curricula cu ON cu.id = co.curriculum_id
         WHERE co.id = $1`,
        [courseId],
      );
      if (!rows[0]) throw new NotFoundException('Mata kuliah kurikulum tidak ditemukan');
      return rows[0];
    } finally {
      client.release();
    }
  }

  private async assertNoConflicts(
    client: PoolClient,
    params: {
      semesterId: string;
      programId: string;
      courseCode: string;
      className: string;
      lecturerId: string;
      dayOfWeek: string | null;
      startTime: string | null;
      endTime: string | null;
      room: string | null;
      excludeId?: string;
    },
  ) {
    const dup = await client.query<{ id: string }>(
      `SELECT id FROM academic.class_offerings
       WHERE semester_id = $1 AND study_program_id = $2
         AND UPPER(course_code) = UPPER($3) AND UPPER(class_name) = UPPER($4)
         AND is_active AND ($5::uuid IS NULL OR id <> $5::uuid) LIMIT 1`,
      [params.semesterId, params.programId, params.courseCode, params.className, params.excludeId ?? null],
    );
    if (dup.rows[0]) {
      throw new BadRequestException(
        `Kelas ${params.courseCode} ${params.className} sudah ditawarkan pada semester dan prodi ini`,
      );
    }

    if (params.dayOfWeek && params.startTime && params.endTime) {
      const lecturerClash = await client.query<{ course_code: string; class_name: string }>(
        `SELECT course_code, class_name FROM academic.class_offerings
         WHERE semester_id = $1 AND lecturer_external_employee_id = $2
           AND day_of_week = $3 AND start_time < $5::time AND $4::time < end_time
           AND is_active AND ($6::uuid IS NULL OR id <> $6::uuid) LIMIT 1`,
        [params.semesterId, params.lecturerId, params.dayOfWeek, params.startTime, params.endTime, params.excludeId ?? null],
      );
      if (lecturerClash.rows[0]) {
        throw new BadRequestException(
          `Dosen sudah mengajar ${lecturerClash.rows[0].course_code} kelas ${lecturerClash.rows[0].class_name} pada jam yang sama (${params.dayOfWeek} ${params.startTime}-${params.endTime})`,
        );
      }

      if (params.room?.trim()) {
        const roomClash = await client.query<{ course_code: string; class_name: string }>(
          `SELECT course_code, class_name FROM academic.class_offerings
           WHERE semester_id = $1 AND LOWER(TRIM(room)) = LOWER(TRIM($2))
             AND day_of_week = $3 AND start_time < $5::time AND $4::time < end_time
             AND is_active AND ($6::uuid IS NULL OR id <> $6::uuid) LIMIT 1`,
          [params.semesterId, params.room, params.dayOfWeek, params.startTime, params.endTime, params.excludeId ?? null],
        );
        if (roomClash.rows[0]) {
          throw new BadRequestException(
            `Ruang ${params.room} sudah dipakai ${roomClash.rows[0].course_code} kelas ${roomClash.rows[0].class_name} pada jam yang sama`,
          );
        }
      }
    }
  }

  private async generateExternalCode(client: PoolClient, courseCode: string, className: string, semesterCode: string): Promise<string> {
    const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const base = `cls-${slug(courseCode)}-${slug(className)}-${semesterCode}`;
    let candidate = base;
    let counter = 2;
    for (;;) {
      const { rows } = await client.query<{ id: string }>(
        'SELECT id FROM academic.class_offerings WHERE external_code = $1 LIMIT 1',
        [candidate],
      );
      if (!rows[0]) return candidate;
      candidate = `${base}-${counter}`;
      counter += 1;
    }
  }

  async create(input: ClassOfferingCreateInput): Promise<ClassOfferingRecord> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const semester = await this.resolveSemester(client, input.semesterCode);
      const program = await this.resolveProgram(client, input.studyProgramId);

      if (input.courseId) {
        const courseRes = await client.query<{ study_program_id: string }>(
          `SELECT cu.study_program_id FROM master.courses co
           JOIN master.curricula cu ON cu.id = co.curriculum_id WHERE co.id = $1`,
          [input.courseId],
        );
        if (courseRes.rows[0] && courseRes.rows[0].study_program_id !== program.id) {
          throw new BadRequestException('Mata kuliah kurikulum tidak sesuai dengan program studi yang dipilih');
        }
      }

      await this.assertNoConflicts(client, {
        semesterId: semester.id,
        programId: program.id,
        courseCode: input.courseCode,
        className: input.className,
        lecturerId: input.lecturerExternalEmployeeId,
        dayOfWeek: input.dayOfWeek,
        startTime: input.startTime,
        endTime: input.endTime,
        room: input.room,
      });

      const externalCode = input.externalCode?.trim()
        ? input.externalCode.trim()
        : await this.generateExternalCode(client, input.courseCode, input.className, input.semesterCode);

      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO academic.class_offerings
           (semester_id, study_program_id, course_id, course_code, course_name, sks, class_name,
            lecturer_external_employee_id, capacity, external_code, day_of_week, start_time, end_time, room, notes, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, TRUE)
         RETURNING id`,
        [
          semester.id, program.id, input.courseId, input.courseCode.toUpperCase(), input.courseName,
          input.sks, input.className, input.lecturerExternalEmployeeId, input.capacity,
          externalCode, input.dayOfWeek, input.startTime, input.endTime, input.room, input.notes,
        ],
      );
      await client.query('COMMIT');
      const all = await this.listByIds([rows[0].id]);
      return all[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listByIds(ids: string[]): Promise<ClassOfferingRecord[]> {
    if (ids.length === 0) return [];
    const { rows } = await this.getPool().query<{
      id: string; external_code: string | null; semester_code: string;
      study_program_id: string; program_name: string; course_id: string | null;
      course_code: string; course_name: string; sks: number; class_name: string;
      lecturer_external_employee_id: string; lecturer_name: string | null; lecturer_nidn: string | null;
      capacity: number; enrolled_count: number;
      day_of_week: string | null; start_time: string | null; end_time: string | null;
      room: string | null; is_active: boolean; notes: string | null;
    }>(
      `SELECT co.id, co.external_code, sem.pddikti_semester_code AS semester_code,
              co.study_program_id, sp.name AS program_name, co.course_id,
              co.course_code, co.course_name, co.sks, co.class_name,
              co.lecturer_external_employee_id,
              ec.full_name_with_titles AS lecturer_name, ec.nidn_or_nip AS lecturer_nidn,
              co.capacity, co.enrolled_count,
              co.day_of_week, co.start_time::text AS start_time, co.end_time::text AS end_time,
              co.room, co.is_active, co.notes
       FROM academic.class_offerings co
       JOIN master.semesters sem ON sem.id = co.semester_id
       JOIN master.study_programs sp ON sp.id = co.study_program_id
       LEFT JOIN integration.hris_employee_cache ec
         ON ec.external_employee_id = co.lecturer_external_employee_id
       WHERE co.id = ANY($1::uuid[])`,
      [ids],
    );
    return rows.map((r) => ({
      id: r.external_code ?? r.id,
      externalCode: r.external_code,
      semesterCode: r.semester_code,
      studyProgramId: r.study_program_id,
      studyProgramName: r.program_name,
      courseId: r.course_id,
      courseCode: r.course_code,
      courseName: r.course_name,
      sks: r.sks,
      className: r.class_name,
      lecturerExternalEmployeeId: r.lecturer_external_employee_id,
      lecturerName: r.lecturer_name,
      lecturerNidn: r.lecturer_nidn,
      capacity: r.capacity,
      enrolledCount: r.enrolled_count,
      dayOfWeek: r.day_of_week,
      startTime: r.start_time ? r.start_time.slice(0, 5) : null,
      endTime: r.end_time ? r.end_time.slice(0, 5) : null,
      room: r.room,
      isActive: r.is_active,
      notes: r.notes,
    }));
  }

  private async findByKey(client: PoolClient, key: string) {
    const { rows } = await client.query<{ id: string; enrolled_count: number }>(
      `SELECT id, enrolled_count FROM academic.class_offerings
       WHERE id::text = $1 OR external_code = $1 LIMIT 1`,
      [key],
    );
    if (!rows[0]) throw new NotFoundException(`Kelas ${key} tidak ditemukan`);
    return rows[0];
  }

  async findRecordByKey(key: string): Promise<ClassOfferingRecord | null> {
    const client = await this.getPool().connect();
    try {
      const existing = await this.findByKey(client, key);
      const all = await this.listByIds([existing.id]);
      return all[0] ?? null;
    } finally {
      client.release();
    }
  }

  async update(key: string, input: ClassOfferingCreateInput): Promise<ClassOfferingRecord> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const existing = await this.findByKey(client, key);
      if (input.capacity < existing.enrolled_count) {
        throw new BadRequestException(
          `Kapasitas kelas tidak boleh lebih kecil dari peserta terdaftar (${existing.enrolled_count})`,
        );
      }
      const semester = await this.resolveSemester(client, input.semesterCode);
      const program = await this.resolveProgram(client, input.studyProgramId);
      await this.assertNoConflicts(client, {
        semesterId: semester.id,
        programId: program.id,
        courseCode: input.courseCode,
        className: input.className,
        lecturerId: input.lecturerExternalEmployeeId,
        dayOfWeek: input.dayOfWeek,
        startTime: input.startTime,
        endTime: input.endTime,
        room: input.room,
        excludeId: existing.id,
      });
      await client.query(
        `UPDATE academic.class_offerings
         SET semester_id = $2, study_program_id = $3, course_id = $4, course_code = $5, course_name = $6,
             sks = $7, class_name = $8, lecturer_external_employee_id = $9, capacity = $10,
             external_code = COALESCE(NULLIF($11, ''), external_code), day_of_week = $12, start_time = $13,
             end_time = $14, room = $15, notes = $16
         WHERE id = $1`,
        [
          existing.id, semester.id, program.id, input.courseId, input.courseCode.toUpperCase(), input.courseName,
          input.sks, input.className, input.lecturerExternalEmployeeId, input.capacity,
          input.externalCode?.trim() ?? '', input.dayOfWeek, input.startTime, input.endTime, input.room, input.notes,
        ],
      );
      await client.query('COMMIT');
      const all = await this.listByIds([existing.id]);
      return all[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async deactivate(key: string): Promise<ClassOfferingRecord> {
    const client = await this.getPool().connect();
    try {
      const existing = await this.findByKey(client, key);
      if (existing.enrolled_count > 0) {
        throw new BadRequestException(
          'Kelas yang sudah ada peserta KRS-nya tidak boleh dinonaktifkan. Batalkan KRS peserta terlebih dahulu di data lama.',
        );
      }
      await client.query('UPDATE academic.class_offerings SET is_active = FALSE WHERE id = $1', [existing.id]);
      const all = await this.listByIds([existing.id]);
      return all[0];
    } finally {
      client.release();
    }
  }
}
