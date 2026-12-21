import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { PoolClient } from 'pg';
import { SlimsClearanceResult } from '../adapters/slims.adapter';
import { convertScoreWithBands } from '../master-data/master-data.service';
import { SiakadDbProvider } from '../siakad-db.provider';
import {
  AttendanceStatus,
  calculateAttendancePercentage,
  evaluateStudy,
  maxSksFromIps,
  scoreToGrade,
} from './academic-rules';

export interface ClassSessionRecord {
  id: string;
  classId: string;
  courseCode: string;
  courseName: string;
  semesterCode: string;
  sks: number;
  sessionNumber: number;
  sessionDate: string;
  topic: string;
  lecturerEmployeeId: string;
  syncedToHris: boolean;
  attendances: Array<{
    nim: string;
    fullName: string;
    status: AttendanceStatus;
    notes?: string;
  }>;
}

export interface GradeEntryRecord {
  nim: string;
  fullName: string;
  classId: string;
  courseCode: string;
  courseName: string;
  sks: number;
  semesterCode: string;
  numericScore: number | null;
  letterGrade: string | null;
  gradePoint: number | null;
  isGradeLocked: boolean;
  attendancePercentage: number;
  eligibleForExam: boolean;
}

export interface KhsReport {
  nim: string;
  fullName: string;
  studyProgramName: string;
  semesterCode: string;
  semesterName: string;
  ips: number;
  ipk: number;
  semesterSks: number;
  cumulativeSks: number;
  maxAllowedSks: number;
  items: GradeEntryRecord[];
}

export interface GraduationRecord {
  id: string;
  nim: string;
  fullName: string;
  studyProgramName: string;
  yudisiumDecreeNumber: string;
  yudisiumDate: string;
  finalIpk: number;
  totalSks: number;
  pisnNumber: string;
  isSlimsCleared: boolean;
  isFinanceCleared: boolean;
  studentStatus: string;
}

export interface PddiktiQueueItem {
  id: string;
  semesterCode: string;
  entityType: string;
  entityId: string;
  checkpoint: 1 | 2;
  syncStatus: 'QUEUED' | 'VALIDATED' | 'SYNCED' | 'ERROR';
  errorMessage: string | null;
  payload: Record<string, unknown>;
  lastSyncedAtIso: string | null;
}

@Injectable()
export class AcademicLifecyclePgRepository {
  constructor(@Optional() private readonly dbProvider?: SiakadDbProvider) {}

  isEnabled(): boolean {
    return Boolean(this.dbProvider?.isEnabled());
  }

  private getPool() {
    if (!this.dbProvider) {
      throw new Error('SiakadDbProvider belum tersedia');
    }
    return this.dbProvider.getPool();
  }

  private async resolveClass(client: PoolClient, classKey: string) {
    const res = await client.query<{
      id: string;
      external_code: string | null;
      semester_id: string;
      pddikti_semester_code: string;
      study_program_key: string;
      course_code: string;
      course_name: string;
      sks: number;
    }>(
      `SELECT co.id, co.external_code, co.semester_id, sem.pddikti_semester_code,
              COALESCE(sp.external_code, sp.pddikti_prodi_code) AS study_program_key,
              co.course_code, co.course_name, co.sks
       FROM academic.class_offerings co
       JOIN master.semesters sem ON sem.id = co.semester_id
       JOIN master.study_programs sp ON sp.id = co.study_program_id
       WHERE co.external_code = $1 OR co.id::text = $1
       LIMIT 1`,
      [classKey],
    );
    if (!res.rows[0]) {
      throw new NotFoundException(`Kelas ${classKey} tidak ditemukan`);
    }
    return res.rows[0];
  }

  async resolveClassStudyProgram(classKey: string): Promise<string> {
    const client = await this.getPool().connect();
    try {
      const cls = await this.resolveClass(client, classKey);
      return cls.study_program_key;
    } finally {
      client.release();
    }
  }

  private async loadDefaultGradeScale(client: PoolClient) {
    const { rows } = await client.query<{
      id: string; letter_grade: string; min_score: string; max_score: string; grade_point: string;
    }>(
      `SELECT gs.id, b.letter_grade, b.min_score::text, b.max_score::text, b.grade_point::text
       FROM master.grade_scales gs
       JOIN master.grade_scale_bands b ON b.grade_scale_id = gs.id
       WHERE gs.is_default = TRUE AND gs.is_active = TRUE
       ORDER BY gs.id LIMIT 100`,
    ).catch(() => ({ rows: [] as Array<{ id: string; letter_grade: string; min_score: string; max_score: string; grade_point: string }> }));
    if (rows.length === 0) return null;
    return {
      scaleId: rows[0].id,
      bands: rows.map((r) => ({
        letterGrade: r.letter_grade,
        minScore: Number(r.min_score),
        maxScore: Number(r.max_score),
        gradePoint: Number(r.grade_point),
      })),
    };
  }

  private convertWithCampusScale(score: number, scale: Awaited<ReturnType<AcademicLifecyclePgRepository['loadDefaultGradeScale']>>) {
    if (scale) {
      const converted = convertScoreWithBands(score, scale.bands);
      if (converted) return { ...converted, scaleId: scale.scaleId as string | null };
    }
    const fallback = scoreToGrade(score);
    return { letterGrade: fallback.letterGrade, gradePoint: fallback.gradePoint, scaleId: null as string | null };
  }

  async enqueuePddiktiSync(
    client: PoolClient,
    params: {
      semesterId: string;
      entityType: string;
      entityId: string;
      checkpoint: 1 | 2;
      payload: Record<string, unknown>;
    },
  ): Promise<void> {
    const existing = await client.query<{ id: string }>(
      `SELECT id FROM integration.pddikti_sync_queue
       WHERE semester_id = $1 AND entity_type = $2 AND entity_id = $3 AND checkpoint = $4
       LIMIT 1`,
      [params.semesterId, params.entityType, params.entityId, params.checkpoint],
    );

    if (existing.rows[0]) {
      await client.query(
        `UPDATE integration.pddikti_sync_queue
         SET sync_status = 'QUEUED', error_message = NULL, payload = $1::jsonb, last_synced_at = NULL
         WHERE id = $2`,
        [JSON.stringify(params.payload), existing.rows[0].id],
      );
      return;
    }

    await client.query(
      `INSERT INTO integration.pddikti_sync_queue (
         semester_id, entity_type, entity_id, checkpoint, sync_status, payload
       ) VALUES ($1, $2, $3, $4, 'QUEUED', $5::jsonb)`,
      [
        params.semesterId,
        params.entityType,
        params.entityId,
        params.checkpoint,
        JSON.stringify(params.payload),
      ],
    );
  }

  async recordClassSession(input: {
    classId: string;
    sessionNumber: number;
    sessionDate: string;
    topic: string;
    lecturerEmployeeId: string;
    attendances: Array<{ nim: string; status: AttendanceStatus; notes?: string }>;
  }): Promise<{
    session: ClassSessionRecord;
    totalCompletedSessions: number;
    semesterCode: string;
    courseCode: string;
    sks: number;
  }> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const cls = await this.resolveClass(client, input.classId);

      const sessionRes = await client.query<{ id: string; session_date: Date }>(
        `INSERT INTO academic.class_sessions (
           class_offering_id, session_number, session_date, topic, lecturer_external_employee_id
         )
         VALUES ($1, $2, $3::date, $4, $5)
         ON CONFLICT (class_offering_id, session_number) DO UPDATE
           SET session_date = EXCLUDED.session_date,
               topic = EXCLUDED.topic,
               lecturer_external_employee_id = EXCLUDED.lecturer_external_employee_id
         RETURNING id, session_date`,
        [
          cls.id,
          input.sessionNumber,
          input.sessionDate,
          input.topic,
          input.lecturerEmployeeId,
        ],
      );
      const sessionId = sessionRes.rows[0].id;

      const recordedAttendances: ClassSessionRecord['attendances'] = [];
      for (const att of input.attendances) {
        const stuRes = await client.query<{ id: string; full_name: string }>(
          'SELECT id, full_name FROM academic.students WHERE nim = $1 LIMIT 1',
          [att.nim],
        );
        if (!stuRes.rows[0]) {
          throw new NotFoundException(`Mahasiswa NIM ${att.nim} tidak ditemukan`);
        }

        await client.query(
          `INSERT INTO academic.session_attendances (session_id, student_id, status, notes)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (session_id, student_id) DO UPDATE
             SET status = EXCLUDED.status, notes = EXCLUDED.notes, recorded_at = NOW()`,
          [sessionId, stuRes.rows[0].id, att.status, att.notes ?? null],
        );
        recordedAttendances.push({
          nim: att.nim,
          fullName: stuRes.rows[0].full_name,
          status: att.status,
          notes: att.notes,
        });
      }

      const countRes = await client.query<{ total: string }>(
        'SELECT COUNT(*)::text AS total FROM academic.class_sessions WHERE class_offering_id = $1',
        [cls.id],
      );
      const totalCompletedSessions = Number(countRes.rows[0].total);

      await client.query(
        `INSERT INTO integration.outbox_events (aggregate_type, aggregate_id, event_name, payload)
         VALUES ('CLASS_SESSION', $1, 'akademik.presensi.tersimpan', $2::jsonb)`,
        [
          sessionId,
          JSON.stringify({
            classId: cls.external_code ?? cls.id,
            courseCode: cls.course_code,
            sessionNumber: input.sessionNumber,
            lecturerEmployeeId: input.lecturerEmployeeId,
            totalCompletedSessions,
          }),
        ],
      );

      await client.query('COMMIT');
      return {
        session: {
          id: sessionId,
          classId: cls.external_code ?? cls.id,
          courseCode: cls.course_code,
          courseName: cls.course_name,
          semesterCode: cls.pddikti_semester_code,
          sks: cls.sks,
          sessionNumber: input.sessionNumber,
          sessionDate: sessionRes.rows[0].session_date.toISOString().slice(0, 10),
          topic: input.topic,
          lecturerEmployeeId: input.lecturerEmployeeId,
          syncedToHris: false,
          attendances: recordedAttendances,
        },
        totalCompletedSessions,
        semesterCode: cls.pddikti_semester_code,
        courseCode: cls.course_code,
        sks: cls.sks,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async markClassSessionsSyncedToHris(classId: string): Promise<void> {
    const client = await this.getPool().connect();
    try {
      const cls = await this.resolveClass(client, classId);
      await client.query(
        'UPDATE academic.class_sessions SET synced_to_hris = TRUE WHERE class_offering_id = $1',
        [cls.id],
      );
    } finally {
      client.release();
    }
  }

  async listClassSessions(classId: string): Promise<ClassSessionRecord[]> {
    const client = await this.getPool().connect();
    try {
      const cls = await this.resolveClass(client, classId);
      const sessRes = await client.query<{
        id: string;
        session_number: number;
        session_date: Date;
        topic: string;
        lecturer_external_employee_id: string;
        synced_to_hris: boolean;
      }>(
        `SELECT id, session_number, session_date, topic,
                lecturer_external_employee_id, synced_to_hris
         FROM academic.class_sessions
         WHERE class_offering_id = $1
         ORDER BY session_number ASC`,
        [cls.id],
      );

      const result: ClassSessionRecord[] = [];
      for (const s of sessRes.rows) {
        const attRes = await client.query<{
          nim: string;
          full_name: string;
          status: AttendanceStatus;
          notes: string | null;
        }>(
          `SELECT st.nim, st.full_name, sa.status, sa.notes
           FROM academic.session_attendances sa
           JOIN academic.students st ON st.id = sa.student_id
           WHERE sa.session_id = $1
           ORDER BY st.nim`,
          [s.id],
        );

        result.push({
          id: s.id,
          classId: cls.external_code ?? cls.id,
          courseCode: cls.course_code,
          courseName: cls.course_name,
          semesterCode: cls.pddikti_semester_code,
          sks: cls.sks,
          sessionNumber: s.session_number,
          sessionDate: s.session_date.toISOString().slice(0, 10),
          topic: s.topic,
          lecturerEmployeeId: s.lecturer_external_employee_id,
          syncedToHris: s.synced_to_hris,
          attendances: attRes.rows.map((a) => ({
            nim: a.nim,
            fullName: a.full_name,
            status: a.status,
            notes: a.notes ?? undefined,
          })),
        });
      }
      return result;
    } finally {
      client.release();
    }
  }

  private async getStudentClassAttendanceStats(
    client: PoolClient,
    studentId: string,
    classOfferingId: string,
  ) {
    const res = await client.query<{ status: AttendanceStatus | null }>(
      `SELECT sa.status
       FROM academic.class_sessions cs
       LEFT JOIN academic.session_attendances sa
         ON sa.session_id = cs.id AND sa.student_id = $2
       WHERE cs.class_offering_id = $1
       ORDER BY cs.session_number ASC`,
      [classOfferingId, studentId],
    );
    const setRes = await client.query<{ attendance_min_percent: string }>(
      'SELECT attendance_min_percent::text FROM master.academic_settings WHERE id = 1',
    ).catch(() => ({ rows: [] as Array<{ attendance_min_percent: string }> }));
    const minPercent = setRes.rows[0] ? Number(setRes.rows[0].attendance_min_percent) : 75;
    if (res.rows.length === 0) {
      return calculateAttendancePercentage([], minPercent);
    }
    const statuses: AttendanceStatus[] = res.rows.map((r) => r.status ?? 'ALPHA');
    return calculateAttendancePercentage(statuses, minPercent);
  }

  async upsertGrade(input: {
    nim: string;
    semesterCode: string;
    classId: string;
    numericScore: number;
    allowAttendanceException?: boolean;
  }): Promise<GradeEntryRecord> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const cls = await this.resolveClass(client, input.classId);

      const itemRes = await client.query<{
        krs_item_id: string;
        student_id: string;
        full_name: string;
        is_grade_locked: boolean;
        approval_status: string;
        grade_lock_at: Date | null;
        grade_input_start_at: Date | null;
        grade_input_end_at: Date | null;
      }>(
        `SELECT ki.id AS krs_item_id, s.id AS student_id, s.full_name,
                ki.is_grade_locked, kh.approval_status,
                sem.grade_lock_at, sem.grade_input_start_at, sem.grade_input_end_at
         FROM academic.krs_items ki
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN academic.students s ON s.id = kh.student_id
         JOIN master.semesters sem ON sem.id = kh.semester_id
         WHERE s.nim = $1 AND sem.pddikti_semester_code = $2 AND ki.class_offering_id = $3
         LIMIT 1`,
        [input.nim, input.semesterCode, cls.id],
      );

      if (!itemRes.rows[0]) {
        throw new NotFoundException(
          `Mahasiswa ${input.nim} tidak terdaftar pada kelas ${cls.course_code} semester ${input.semesterCode}`,
        );
      }

      const item = itemRes.rows[0];
      if (item.approval_status !== 'DISETUJUI_PA') {
        throw new ForbiddenException(
          `Nilai belum bisa diinput karena KRS NIM ${input.nim} belum berstatus DISETUJUI_PA`,
        );
      }
      if (item.is_grade_locked) {
        throw new ForbiddenException(
          `Nilai ${cls.course_code} untuk NIM ${input.nim} sudah dikunci; perubahan memerlukan Berita Acara Revisi Nilai`,
        );
      }

      const now = new Date();
      if (item.grade_input_start_at && now < item.grade_input_start_at) {
        throw new ForbiddenException('Masa input nilai untuk semester ini belum dibuka');
      }
      if (item.grade_input_end_at && now > item.grade_input_end_at) {
        throw new ForbiddenException('Masa input nilai untuk semester ini sudah ditutup');
      }
      if (item.grade_lock_at && now > item.grade_lock_at) {
        throw new ForbiddenException('Batas kunci nilai semester ini sudah lewat; nilai tidak bisa diinput langsung');
      }

      const attStats = await this.getStudentClassAttendanceStats(client, item.student_id, cls.id);
      if (attStats.totalSessions > 0 && !attStats.eligibleForExam && !input.allowAttendanceException) {
        throw new ForbiddenException(
          `Kehadiran mahasiswa ${input.nim} pada ${cls.course_code} baru ${attStats.percentage}% (< ${attStats.minPercent}% syarat ujian)`,
        );
      }

      const scale = await this.loadDefaultGradeScale(client);
      const converted = this.convertWithCampusScale(input.numericScore, scale);
      await client.query(
        `UPDATE academic.krs_items
         SET numeric_score = $1, letter_grade = $2, grade_point = $3, grade_scale_id = COALESCE($5, grade_scale_id),
             is_incomplete = FALSE
         WHERE id = $4`,
        [input.numericScore, converted.letterGrade, converted.gradePoint, item.krs_item_id, converted.scaleId],
      );

      await client.query('COMMIT');
      return {
        nim: input.nim,
        fullName: item.full_name,
        classId: cls.external_code ?? cls.id,
        courseCode: cls.course_code,
        courseName: cls.course_name,
        sks: cls.sks,
        semesterCode: input.semesterCode,
        numericScore: input.numericScore,
        letterGrade: converted.letterGrade,
        gradePoint: converted.gradePoint,
        isGradeLocked: false,
        attendancePercentage: attStats.percentage,
        eligibleForExam: attStats.eligibleForExam,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async lockGradesAndRecalculateKhs(nim: string, semesterCode: string): Promise<KhsReport> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');

      const stuRes = await client.query<{
        id: string;
        full_name: string;
        study_program_name: string;
        semester_id: string;
        semester_name: string;
        max_study_semesters: number;
      }>(
        `SELECT s.id, s.full_name, sp.name AS study_program_name,
                sem.id AS semester_id, sem.name AS semester_name, sp.max_study_semesters
         FROM academic.students s
         JOIN master.study_programs sp ON sp.id = s.study_program_id
         JOIN master.semesters sem ON sem.pddikti_semester_code = $2
         WHERE s.nim = $1
         LIMIT 1`,
        [nim, semesterCode],
      );

      if (!stuRes.rows[0]) {
        throw new NotFoundException(
          `Mahasiswa ${nim} atau semester ${semesterCode} tidak ditemukan`,
        );
      }
      const stu = stuRes.rows[0];

      const krsRes = await client.query<{
        krs_header_id: string;
        krs_item_id: string;
        sks: number;
        numeric_score: string | null;
        grade_point: string | null;
      }>(
        `SELECT kh.id AS krs_header_id, ki.id AS krs_item_id, co.sks,
                ki.numeric_score, ki.grade_point
         FROM academic.krs_headers kh
         JOIN academic.krs_items ki ON ki.krs_header_id = kh.id
         JOIN academic.class_offerings co ON co.id = ki.class_offering_id
         WHERE kh.student_id = $1 AND kh.semester_id = $2`,
        [stu.id, stu.semester_id],
      );

      if (krsRes.rows.length === 0) {
        throw new NotFoundException(`Belum ada mata kuliah KRS untuk ${nim} di semester ${semesterCode}`);
      }

      const missingScores = krsRes.rows.filter((r) => r.numeric_score === null || r.grade_point === null);
      if (missingScores.length > 0) {
        throw new BadRequestException(
          `Masih ada ${missingScores.length} mata kuliah yang belum dinilai sebelum dikunci`,
        );
      }

      const krsHeaderId = krsRes.rows[0].krs_header_id;
      await client.query(
        'UPDATE academic.krs_items SET is_grade_locked = TRUE WHERE krs_header_id = $1',
        [krsHeaderId],
      );

      // Hitung IPS semester berjalan
      let semSks = 0;
      let semWeighted = 0;
      for (const row of krsRes.rows) {
        semSks += row.sks;
        semWeighted += row.sks * Number(row.grade_point);
      }
      const ips = semSks > 0 ? Number((semWeighted / semSks).toFixed(2)) : 0;

      // Hitung IPK kumulatif seluruh semester dari krs_items yang memiliki nilai
      const allGradesRes = await client.query<{ sks: number; grade_point: string }>(
        `SELECT co.sks, ki.grade_point
         FROM academic.krs_items ki
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN academic.class_offerings co ON co.id = ki.class_offering_id
         WHERE kh.student_id = $1 AND ki.grade_point IS NOT NULL`,
        [stu.id],
      );
      let totalSks = 0;
      let totalWeighted = 0;
      for (const g of allGradesRes.rows) {
        totalSks += g.sks;
        totalWeighted += g.sks * Number(g.grade_point);
      }
      const ipk = totalSks > 0 ? Number((totalWeighted / totalSks).toFixed(2)) : 0;
      const maxAllowedSks = maxSksFromIps(ips);

      const akmRes = await client.query<{ id: string }>(
        `INSERT INTO academic.student_semester_statuses (
           student_id, semester_id, status, ips, ipk, semester_sks, cumulative_sks, max_allowed_sks
         )
         VALUES ($1, $2, 'AKTIF', $3, $4, $5, $6, $7)
         ON CONFLICT (student_id, semester_id) DO UPDATE
           SET ips = EXCLUDED.ips,
               ipk = EXCLUDED.ipk,
               semester_sks = EXCLUDED.semester_sks,
               cumulative_sks = EXCLUDED.cumulative_sks,
               max_allowed_sks = EXCLUDED.max_allowed_sks
         RETURNING id`,
        [stu.id, stu.semester_id, ips, ipk, semSks, totalSks, maxAllowedSks],
      );

      const takenRes = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM academic.student_semester_statuses
         WHERE student_id = $1 AND semester_id IN (
           SELECT id FROM master.semesters WHERE pddikti_semester_code <= $2
         )`,
        [stu.id, semesterCode],
      );
      const semestersTaken = Number(takenRes.rows[0]?.count ?? 1);
      const evaluation = evaluateStudy({
        ips,
        ipk,
        semestersTaken,
        maxStudySemesters: stu.max_study_semesters,
        cumulativeSks: totalSks,
      });
      await client.query(
        `INSERT INTO academic.study_evaluations
           (student_id, semester_id, ips, ipk, cumulative_sks, semesters_taken, outcome, reasons, evaluated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW())
         ON CONFLICT (student_id, semester_id) DO UPDATE
           SET ips = EXCLUDED.ips, ipk = EXCLUDED.ipk, cumulative_sks = EXCLUDED.cumulative_sks,
               semesters_taken = EXCLUDED.semesters_taken, outcome = EXCLUDED.outcome,
               reasons = EXCLUDED.reasons, evaluated_at = NOW()`,
        [stu.id, stu.semester_id, ips, ipk, totalSks, semestersTaken, evaluation.outcome, JSON.stringify(evaluation.reasons)],
      );

      await this.enqueuePddiktiSync(client, {
        semesterId: stu.semester_id,
        entityType: 'NILAI',
        entityId: krsHeaderId,
        checkpoint: 2,
        payload: { nim, semesterCode, itemCount: krsRes.rows.length, ips },
      });

      await this.enqueuePddiktiSync(client, {
        semesterId: stu.semester_id,
        entityType: 'AKM',
        entityId: akmRes.rows[0].id,
        checkpoint: 2,
        payload: { nim, semesterCode, ips, ipk, semesterSks: semSks, cumulativeSks: totalSks },
      });

      await client.query(
        `INSERT INTO integration.outbox_events (aggregate_type, aggregate_id, event_name, payload)
         VALUES ('KHS', $1, 'akademik.nilai.dikunci', $2::jsonb)`,
        [krsHeaderId, JSON.stringify({ nim, semesterCode, ips, ipk, maxAllowedSks })],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return this.getKhs(nim, semesterCode);
  }

  async getKhs(nim: string, semesterCode: string): Promise<KhsReport> {
    const client = await this.getPool().connect();
    try {
      const stuRes = await client.query<{
        student_id: string;
        full_name: string;
        study_program_name: string;
        semester_id: string;
        semester_name: string;
        ips: string | null;
        ipk: string | null;
        semester_sks: number | null;
        cumulative_sks: number | null;
        max_allowed_sks: number | null;
      }>(
        `SELECT s.id AS student_id, s.full_name, sp.name AS study_program_name,
                sem.id AS semester_id, sem.name AS semester_name,
                sss.ips::text, sss.ipk::text, sss.semester_sks, sss.cumulative_sks, sss.max_allowed_sks
         FROM academic.students s
         JOIN master.study_programs sp ON sp.id = s.study_program_id
         JOIN master.semesters sem ON sem.pddikti_semester_code = $2
         LEFT JOIN academic.student_semester_statuses sss
           ON sss.student_id = s.id AND sss.semester_id = sem.id
         WHERE s.nim = $1
         LIMIT 1`,
        [nim, semesterCode],
      );

      if (!stuRes.rows[0]) {
        throw new NotFoundException(`Data mahasiswa ${nim} atau semester ${semesterCode} tidak ditemukan`);
      }
      const stu = stuRes.rows[0];

      const itemsRes = await client.query<{
        class_offering_id: string;
        class_key: string;
        course_code: string;
        course_name: string;
        sks: number;
        numeric_score: string | null;
        letter_grade: string | null;
        grade_point: string | null;
        is_grade_locked: boolean;
      }>(
        `SELECT co.id AS class_offering_id,
                COALESCE(co.external_code, co.id::text) AS class_key,
                co.course_code, co.course_name, co.sks,
                ki.numeric_score::text, ki.letter_grade, ki.grade_point::text, ki.is_grade_locked
         FROM academic.krs_headers kh
         JOIN academic.krs_items ki ON ki.krs_header_id = kh.id
         JOIN academic.class_offerings co ON co.id = ki.class_offering_id
         WHERE kh.student_id = $1 AND kh.semester_id = $2
         ORDER BY co.course_code`,
        [stu.student_id, stu.semester_id],
      );

      const items: GradeEntryRecord[] = [];
      for (const row of itemsRes.rows) {
        const attStats = await this.getStudentClassAttendanceStats(
          client,
          stu.student_id,
          row.class_offering_id,
        );
        items.push({
          nim,
          fullName: stu.full_name,
          classId: row.class_key,
          courseCode: row.course_code,
          courseName: row.course_name,
          sks: row.sks,
          semesterCode,
          numericScore: row.numeric_score !== null ? Number(row.numeric_score) : null,
          letterGrade: row.letter_grade,
          gradePoint: row.grade_point !== null ? Number(row.grade_point) : null,
          isGradeLocked: row.is_grade_locked,
          attendancePercentage: attStats.percentage,
          eligibleForExam: attStats.eligibleForExam,
        });
      }

      return {
        nim,
        fullName: stu.full_name,
        studyProgramName: stu.study_program_name,
        semesterCode,
        semesterName: stu.semester_name,
        ips: Number(stu.ips ?? 0),
        ipk: Number(stu.ipk ?? 0),
        semesterSks: stu.semester_sks ?? 0,
        cumulativeSks: stu.cumulative_sks ?? 0,
        maxAllowedSks: stu.max_allowed_sks ?? 24,
        items,
      };
    } finally {
      client.release();
    }
  }

  async saveSlimsCheck(result: SlimsClearanceResult): Promise<void> {
    const stuRes = await this.getPool().query<{ id: string }>(
      'SELECT id FROM academic.students WHERE nim = $1 LIMIT 1',
      [result.nim],
    );
    if (!stuRes.rows[0]) {
      throw new NotFoundException(`Mahasiswa NIM ${result.nim} tidak ditemukan`);
    }
    await this.getPool().query(
      `INSERT INTO integration.slims_clearance_checks (
         student_id, purpose, is_cleared, unreturned_books_count, unpaid_fines_amount, raw_response
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        stuRes.rows[0].id,
        result.purpose,
        result.isCleared,
        result.unreturnedBooksCount,
        result.unpaidFinesAmount,
        JSON.stringify(result),
      ],
    );
  }

  async recordGraduation(input: {
    nim: string;
    semesterCode: string;
    yudisiumDecreeNumber: string;
    yudisiumDate: string;
    minTotalSks: number;
    isSlimsCleared: boolean;
    isFinanceCleared: boolean;
  }): Promise<GraduationRecord> {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');

      const stuRes = await client.query<{
        id: string;
        full_name: string;
        study_program_name: string;
        semester_id: string;
        ipk: string | null;
        cumulative_sks: number | null;
      }>(
        `SELECT s.id, s.full_name, sp.name AS study_program_name,
                sem.id AS semester_id, sss.ipk::text, sss.cumulative_sks
         FROM academic.students s
         JOIN master.study_programs sp ON sp.id = s.study_program_id
         JOIN master.semesters sem ON sem.pddikti_semester_code = $2
         LEFT JOIN academic.student_semester_statuses sss
           ON sss.student_id = s.id AND sss.semester_id = sem.id
         WHERE s.nim = $1
         LIMIT 1`,
        [input.nim, input.semesterCode],
      );

      if (!stuRes.rows[0]) {
        throw new NotFoundException(`Mahasiswa ${input.nim} atau semester ${input.semesterCode} tidak ditemukan`);
      }
      const stu = stuRes.rows[0];
      const finalIpk = Number(stu.ipk ?? 0);
      const totalSks = stu.cumulative_sks ?? 0;

      if (totalSks < input.minTotalSks) {
        throw new BadRequestException(
          `SKS kumulatif (${totalSks}) belum memenuhi syarat minimal yudisium (${input.minTotalSks} SKS)`,
        );
      }
      if (finalIpk < 2.0) {
        throw new BadRequestException(`IPK (${finalIpk}) belum memenuhi batas minimal kelulusan (2.00)`);
      }

      const unlockedRes = await client.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM academic.krs_items ki
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         WHERE kh.student_id = $1 AND ki.is_grade_locked = FALSE`,
        [stu.id],
      );
      if (Number(unlockedRes.rows[0].total) > 0) {
        throw new BadRequestException('Masih terdapat nilai mata kuliah yang belum dikunci');
      }

      const pisnNumber = `PISN-${input.yudisiumDate.slice(0, 4)}-${input.nim}`;
      const gradRes = await client.query<{ id: string }>(
        `INSERT INTO academic.graduations (
           student_id, yudisium_decree_number, yudisium_date, final_ipk, total_sks,
           pisn_number, is_slims_cleared, is_finance_cleared
         )
         VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8)
         ON CONFLICT (student_id) DO UPDATE
           SET yudisium_decree_number = EXCLUDED.yudisium_decree_number,
               yudisium_date = EXCLUDED.yudisium_date,
               final_ipk = EXCLUDED.final_ipk,
               total_sks = EXCLUDED.total_sks,
               is_slims_cleared = EXCLUDED.is_slims_cleared,
               is_finance_cleared = EXCLUDED.is_finance_cleared
         RETURNING id`,
        [
          stu.id,
          input.yudisiumDecreeNumber,
          input.yudisiumDate,
          finalIpk,
          totalSks,
          pisnNumber,
          input.isSlimsCleared,
          input.isFinanceCleared,
        ],
      );

      await client.query(
        `UPDATE academic.students SET current_status = 'LULUS' WHERE id = $1`,
        [stu.id],
      );
      await client.query(
        `UPDATE academic.student_semester_statuses
         SET status = 'LULUS'
         WHERE student_id = $1 AND semester_id = $2`,
        [stu.id, stu.semester_id],
      );

      await this.enqueuePddiktiSync(client, {
        semesterId: stu.semester_id,
        entityType: 'LULUSAN',
        entityId: gradRes.rows[0].id,
        checkpoint: 2,
        payload: {
          nim: input.nim,
          yudisiumDecreeNumber: input.yudisiumDecreeNumber,
          yudisiumDate: input.yudisiumDate,
          finalIpk,
          totalSks,
          pisnNumber,
        },
      });

      await client.query(
        `INSERT INTO integration.outbox_events (aggregate_type, aggregate_id, event_name, payload)
         VALUES ('GRADUATION', $1, 'akademik.lulusan.yudisium', $2::jsonb)`,
        [
          gradRes.rows[0].id,
          JSON.stringify({ nim: input.nim, pisnNumber, finalIpk, totalSks }),
        ],
      );

      await client.query('COMMIT');
      return {
        id: gradRes.rows[0].id,
        nim: input.nim,
        fullName: stu.full_name,
        studyProgramName: stu.study_program_name,
        yudisiumDecreeNumber: input.yudisiumDecreeNumber,
        yudisiumDate: input.yudisiumDate,
        finalIpk,
        totalSks,
        pisnNumber,
        isSlimsCleared: input.isSlimsCleared,
        isFinanceCleared: input.isFinanceCleared,
        studentStatus: 'LULUS',
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listGraduations(): Promise<GraduationRecord[]> {
    const { rows } = await this.getPool().query<{
      id: string;
      nim: string;
      full_name: string;
      study_program_name: string;
      yudisium_decree_number: string;
      yudisium_date: Date;
      final_ipk: string;
      total_sks: number;
      pisn_number: string;
      is_slims_cleared: boolean;
      is_finance_cleared: boolean;
      current_status: string;
    }>(
      `SELECT g.id, s.nim, s.full_name, sp.name AS study_program_name,
              g.yudisium_decree_number, g.yudisium_date, g.final_ipk::text,
              g.total_sks, g.pisn_number, g.is_slims_cleared, g.is_finance_cleared,
              s.current_status
       FROM academic.graduations g
       JOIN academic.students s ON s.id = g.student_id
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       ORDER BY g.yudisium_date DESC`,
    );

    return rows.map((r) => ({
      id: r.id,
      nim: r.nim,
      fullName: r.full_name,
      studyProgramName: r.study_program_name,
      yudisiumDecreeNumber: r.yudisium_decree_number,
      yudisiumDate: r.yudisium_date.toISOString().slice(0, 10),
      finalIpk: Number(r.final_ipk),
      totalSks: r.total_sks,
      pisnNumber: r.pisn_number,
      isSlimsCleared: r.is_slims_cleared,
      isFinanceCleared: r.is_finance_cleared,
      studentStatus: r.current_status,
    }));
  }

  async queueKrsCheckpoint1(nim: string, semesterCode: string): Promise<void> {
    const client = await this.getPool().connect();
    try {
      const res = await client.query<{ id: string; semester_id: string; total_sks: number }>(
        `SELECT kh.id, kh.semester_id, kh.total_sks
         FROM academic.krs_headers kh
         JOIN academic.students s ON s.id = kh.student_id
         JOIN master.semesters sem ON sem.id = kh.semester_id
         WHERE s.nim = $1 AND sem.pddikti_semester_code = $2
         LIMIT 1`,
        [nim, semesterCode],
      );
      if (res.rows[0]) {
        await this.enqueuePddiktiSync(client, {
          semesterId: res.rows[0].semester_id,
          entityType: 'KRS',
          entityId: res.rows[0].id,
          checkpoint: 1,
          payload: { nim, semesterCode, totalSks: res.rows[0].total_sks },
        });
      }
    } finally {
      client.release();
    }
  }

  async listPddiktiQueue(semesterCode?: string): Promise<PddiktiQueueItem[]> {
    const { rows } = await this.getPool().query<{
      id: string;
      pddikti_semester_code: string;
      entity_type: string;
      entity_id: string;
      checkpoint: 1 | 2;
      sync_status: PddiktiQueueItem['syncStatus'];
      error_message: string | null;
      payload: Record<string, unknown>;
      last_synced_at: Date | null;
    }>(
      `SELECT q.id, sem.pddikti_semester_code, q.entity_type, q.entity_id,
              q.checkpoint, q.sync_status, q.error_message, q.payload, q.last_synced_at
       FROM integration.pddikti_sync_queue q
       JOIN master.semesters sem ON sem.id = q.semester_id
       WHERE ($1::text IS NULL OR sem.pddikti_semester_code = $1)
       ORDER BY q.checkpoint ASC, q.entity_type ASC`,
      [semesterCode ?? null],
    );

    return rows.map((r) => ({
      id: r.id,
      semesterCode: r.pddikti_semester_code,
      entityType: r.entity_type,
      entityId: r.entity_id,
      checkpoint: r.checkpoint,
      syncStatus: r.sync_status,
      errorMessage: r.error_message,
      payload: r.payload ?? {},
      lastSyncedAtIso: r.last_synced_at ? r.last_synced_at.toISOString() : null,
    }));
  }

  async syncPddiktiQueue(semesterCode?: string): Promise<{
    syncedCount: number;
    errorCount: number;
    items: PddiktiQueueItem[];
  }> {
    const client = await this.getPool().connect();
    let syncedCount = 0;
    let errorCount = 0;
    try {
      await client.query('BEGIN');
      const items = await client.query<{
        id: string;
        payload: { nim?: string };
      }>(
        `SELECT q.id, q.payload
         FROM integration.pddikti_sync_queue q
         JOIN master.semesters sem ON sem.id = q.semester_id
         WHERE q.sync_status IN ('QUEUED', 'VALIDATED', 'ERROR')
           AND ($1::text IS NULL OR sem.pddikti_semester_code = $1)`,
        [semesterCode ?? null],
      );

      for (const row of items.rows) {
        const nim = row.payload?.nim;
        let validationError: string | null = null;
        if (nim) {
          const stuRes = await client.query<{ nik: string; mother_maiden_name: string }>(
            'SELECT nik, mother_maiden_name FROM academic.students WHERE nim = $1 LIMIT 1',
            [nim],
          );
          const stu = stuRes.rows[0];
          if (!stu || stu.nik.length !== 16 || !stu.mother_maiden_name.trim()) {
            validationError = `Data PDDikti NIM ${nim} belum valid (NIK wajib 16 digit & nama ibu kandung wajib diisi)`;
          }
        }

        if (validationError) {
          errorCount += 1;
          await client.query(
            `UPDATE integration.pddikti_sync_queue
             SET sync_status = 'ERROR', error_message = $1
             WHERE id = $2`,
            [validationError, row.id],
          );
        } else {
          syncedCount += 1;
          await client.query(
            `UPDATE integration.pddikti_sync_queue
             SET sync_status = 'SYNCED', error_message = NULL, last_synced_at = NOW()
             WHERE id = $1`,
            [row.id],
          );
        }
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    return {
      syncedCount,
      errorCount,
      items: await this.listPddiktiQueue(semesterCode),
    };
  }

  // ---- Fase 2: komponen nilai, revisi nilai, evaluasi studi -------------

  async listGradeComponents(nim: string, semesterCode: string, classId: string) {
    const client = await this.getPool().connect();
    try {
      const cls = await this.resolveClass(client, classId);
      const { rows } = await client.query<{
        component_code: string; component_name: string; weight_percent: string; score: string | null;
      }>(
        `SELECT gc.component_code, gc.component_name, gc.weight_percent::text, gc.score::text
         FROM academic.grade_components gc
         JOIN academic.krs_items ki ON ki.id = gc.krs_item_id
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN academic.students s ON s.id = kh.student_id
         JOIN master.semesters sem ON sem.id = kh.semester_id
         WHERE s.nim = $1 AND sem.pddikti_semester_code = $2 AND ki.class_offering_id = $3
         ORDER BY gc.component_code`,
        [nim, semesterCode, cls.id],
      );
      return rows.map((r) => ({
        code: r.component_code,
        name: r.component_name,
        weightPercent: Number(r.weight_percent),
        score: r.score != null ? Number(r.score) : null,
      }));
    } finally {
      client.release();
    }
  }

  async upsertGradeComponents(input: {
    nim: string;
    semesterCode: string;
    classId: string;
    allowAttendanceException?: boolean;
    components: Array<{ code: string; name: string; weightPercent: number; score: number | null }>;
  }) {
    const totalWeight = input.components.reduce((sum, c) => sum + (c.weightPercent ?? 0), 0);
    const allScored = input.components.length > 0 && input.components.every((c) => c.score != null);
    if (allScored && Math.abs(totalWeight - 100) > 0.01) {
      throw new BadRequestException(
        `Total bobot komponen nilai harus 100% bila semua komponen sudah dinilai (sekarang ${totalWeight}%)`,
      );
    }
    const seen = new Set<string>();
    for (const c of input.components) {
      const code = (c.code ?? '').trim().toUpperCase();
      if (!code) throw new BadRequestException('Kode komponen nilai wajib diisi');
      if (seen.has(code)) throw new BadRequestException(`Kode komponen ${code} ganda`);
      seen.add(code);
      if (c.score != null && (c.score < 0 || c.score > 100)) {
        throw new BadRequestException(`Nilai komponen ${code} harus di antara 0 dan 100`);
      }
    }

    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const cls = await this.resolveClass(client, input.classId);
      const itemRes = await client.query<{
        krs_item_id: string; student_id: string; full_name: string;
        is_grade_locked: boolean; approval_status: string;
      }>(
        `SELECT ki.id AS krs_item_id, s.id AS student_id, s.full_name, ki.is_grade_locked, kh.approval_status
         FROM academic.krs_items ki
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN academic.students s ON s.id = kh.student_id
         JOIN master.semesters sem ON sem.id = kh.semester_id
         WHERE s.nim = $1 AND sem.pddikti_semester_code = $2 AND ki.class_offering_id = $3
         LIMIT 1`,
        [input.nim, input.semesterCode, cls.id],
      );
      const item = itemRes.rows[0];
      if (!item) {
        throw new NotFoundException(`Mahasiswa ${input.nim} tidak terdaftar pada kelas ${cls.course_code} semester ${input.semesterCode}`);
      }
      if (item.approval_status !== 'DISETUJUI_PA') {
        throw new ForbiddenException('Nilai komponen belum bisa diinput karena KRS belum berstatus DISETUJUI_PA');
      }
      if (item.is_grade_locked) {
        throw new ForbiddenException('Nilai sudah dikunci; perubahan komponen memerlukan Berita Acara Revisi Nilai');
      }

      let finalScore: number | null = null;
      if (allScored) {
        const attStats = await this.getStudentClassAttendanceStats(client, item.student_id, cls.id);
        if (attStats.totalSessions > 0 && !attStats.eligibleForExam && !input.allowAttendanceException) {
          throw new ForbiddenException(
            `Kehadiran mahasiswa ${input.nim} pada ${cls.course_code} baru ${attStats.percentage}% (< ${attStats.minPercent}% syarat ujian)`,
          );
        }
        finalScore = Number(
          input.components.reduce((sum, c) => sum + ((c.score ?? 0) * c.weightPercent) / 100, 0).toFixed(2),
        );
      }

      await client.query('DELETE FROM academic.grade_components WHERE krs_item_id = $1', [item.krs_item_id]);
      for (const c of input.components) {
        await client.query(
          `INSERT INTO academic.grade_components (krs_item_id, component_code, component_name, weight_percent, score)
           VALUES ($1, $2, $3, $4, $5)`,
          [item.krs_item_id, c.code.trim().toUpperCase(), c.name?.trim() || c.code.trim().toUpperCase(), c.weightPercent, c.score],
        );
      }

      let converted: { letterGrade: string; gradePoint: number; scaleId: string | null } | null = null;
      if (finalScore != null) {
        const scale = await this.loadDefaultGradeScale(client);
        converted = this.convertWithCampusScale(finalScore, scale);
        await client.query(
          `UPDATE academic.krs_items
           SET numeric_score = $1, letter_grade = $2, grade_point = $3, grade_scale_id = COALESCE($5, grade_scale_id), is_incomplete = FALSE
           WHERE id = $4`,
          [finalScore, converted.letterGrade, converted.gradePoint, item.krs_item_id, converted.scaleId],
        );
      }

      await client.query('COMMIT');
      return {
        nim: input.nim,
        semesterCode: input.semesterCode,
        classId: cls.external_code ?? cls.id,
        courseCode: cls.course_code,
        finalScore,
        letterGrade: converted?.letterGrade ?? null,
        gradePoint: converted?.gradePoint ?? null,
        components: input.components.map((c) => ({
          code: c.code.trim().toUpperCase(),
          name: c.name?.trim() || c.code.trim().toUpperCase(),
          weightPercent: c.weightPercent,
          score: c.score,
        })),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createGradeRevision(input: {
    nim: string; semesterCode: string; classId: string;
    requestedByEmployeeId: string; newNumericScore: number; reason: string;
  }) {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const cls = await this.resolveClass(client, input.classId);
      const itemRes = await client.query<{
        krs_item_id: string; numeric_score: string | null; letter_grade: string | null; grade_point: string | null;
      }>(
        `SELECT ki.id AS krs_item_id, ki.numeric_score::text, ki.letter_grade, ki.grade_point::text
         FROM academic.krs_items ki
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN academic.students s ON s.id = kh.student_id
         JOIN master.semesters sem ON sem.id = kh.semester_id
         WHERE s.nim = $1 AND sem.pddikti_semester_code = $2 AND ki.class_offering_id = $3
         LIMIT 1`,
        [input.nim, input.semesterCode, cls.id],
      );
      const item = itemRes.rows[0];
      if (!item) throw new NotFoundException(`Mahasiswa ${input.nim} tidak terdaftar pada kelas ${input.classId}`);
      const pending = await client.query(
        `SELECT id FROM academic.grade_revision_requests
         WHERE krs_item_id = $1 AND status = 'DIAJUKAN' LIMIT 1`,
        [item.krs_item_id],
      );
      if (pending.rows[0]) {
        throw new BadRequestException('Sudah ada pengajuan revisi nilai yang menunggu keputusan untuk mata kuliah ini');
      }
      const { rows } = await client.query<{
        id: string; status: string; old_numeric_score: string | null; new_numeric_score: string;
      }>(
        `INSERT INTO academic.grade_revision_requests
           (krs_item_id, requested_by_employee_id, reason, old_numeric_score, old_letter_grade, old_grade_point, new_numeric_score, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'DIAJUKAN')
         RETURNING id, status, old_numeric_score::text, new_numeric_score::text`,
        [
          item.krs_item_id, input.requestedByEmployeeId, input.reason,
          item.numeric_score, item.letter_grade, item.grade_point, input.newNumericScore,
        ],
      );
      const r = rows[0];
      await client.query('COMMIT');
      return {
        id: r.id,
        nim: input.nim,
        semesterCode: input.semesterCode,
        classId: cls.external_code ?? cls.id,
        courseCode: cls.course_code,
        requestedByEmployeeId: input.requestedByEmployeeId,
        reason: input.reason,
        oldNumericScore: r.old_numeric_score != null ? Number(r.old_numeric_score) : null,
        newNumericScore: Number(r.new_numeric_score),
        status: r.status,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listGradeRevisions(semesterCode?: string) {
    const { rows } = await this.getPool().query<{
      id: string; nim: string; full_name: string; course_code: string; course_name: string;
      semester_code: string; requested_by_employee_id: string; reason: string;
      old_numeric_score: string | null; old_letter_grade: string | null;
      new_numeric_score: string; status: string; decided_by_employee_id: string | null;
      decision_note: string | null; created_at: Date; study_program_key: string;
    }>(
      `SELECT gr.id, s.nim, s.full_name, co.course_code, co.course_name,
              sem.pddikti_semester_code AS semester_code, gr.requested_by_employee_id, gr.reason,
              gr.old_numeric_score::text, gr.old_letter_grade, gr.new_numeric_score::text,
              gr.status, gr.decided_by_employee_id, gr.decision_note, gr.created_at,
              COALESCE(sp.external_code, sp.pddikti_prodi_code) AS study_program_key
       FROM academic.grade_revision_requests gr
       JOIN academic.krs_items ki ON ki.id = gr.krs_item_id
       JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
       JOIN academic.students s ON s.id = kh.student_id
       JOIN academic.class_offerings co ON co.id = ki.class_offering_id
       JOIN master.semesters sem ON sem.id = kh.semester_id
       JOIN master.study_programs sp ON sp.id = s.study_program_id
       WHERE ($1::text IS NULL OR sem.pddikti_semester_code = $1)
       ORDER BY gr.created_at DESC`,
      [semesterCode ?? null],
    );
    return rows.map((r) => ({
      id: r.id,
      nim: r.nim,
      fullName: r.full_name,
      courseCode: r.course_code,
      courseName: r.course_name,
      semesterCode: r.semester_code,
      requestedByEmployeeId: r.requested_by_employee_id,
      reason: r.reason,
      oldNumericScore: r.old_numeric_score != null ? Number(r.old_numeric_score) : null,
      oldLetterGrade: r.old_letter_grade,
      newNumericScore: Number(r.new_numeric_score),
      status: r.status,
      decidedByEmployeeId: r.decided_by_employee_id,
      decisionNote: r.decision_note,
      createdAtIso: r.created_at.toISOString(),
      studyProgramKey: r.study_program_key,
    }));
  }

  async decideGradeRevision(input: {
    revisionId: string; decidedByEmployeeId: string; approve: boolean; decisionNote?: string | null;
    studyProgramKey?: string;
  }) {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const revRes = await client.query<{
        id: string; krs_item_id: string; status: string; new_numeric_score: string;
        student_id: string; semester_id: string; semester_code: string;
      }>(
        `SELECT gr.id, gr.krs_item_id, gr.status, gr.new_numeric_score::text,
                kh.student_id, kh.semester_id, sem.pddikti_semester_code AS semester_code
         FROM academic.grade_revision_requests gr
         JOIN academic.krs_items ki ON ki.id = gr.krs_item_id
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN master.semesters sem ON sem.id = kh.semester_id
         WHERE gr.id = $1 FOR UPDATE OF gr`,
        [input.revisionId],
      );
      const rev = revRes.rows[0];
      if (!rev) throw new NotFoundException('Pengajuan revisi nilai tidak ditemukan');
      if (rev.status !== 'DIAJUKAN') {
        throw new BadRequestException(`Pengajuan revisi ini sudah berstatus ${rev.status}`);
      }

      await client.query(
        `UPDATE academic.grade_revision_requests
         SET status = $2, decided_by_employee_id = $3, decided_at = NOW(), decision_note = $4, updated_at = NOW()
         WHERE id = $1`,
        [rev.id, input.approve ? 'DISETUJUI' : 'DITOLAK', input.decidedByEmployeeId, input.decisionNote ?? null],
      );

      if (input.approve) {
        const newScore = Number(rev.new_numeric_score);
        const scale = await this.loadDefaultGradeScale(client);
        const converted = this.convertWithCampusScale(newScore, scale);
        await client.query(
          `UPDATE academic.krs_items
           SET numeric_score = $1, letter_grade = $2, grade_point = $3, grade_scale_id = COALESCE($5, grade_scale_id),
               is_grade_locked = TRUE, is_incomplete = FALSE
           WHERE id = $4`,
          [newScore, converted.letterGrade, converted.gradePoint, rev.krs_item_id, converted.scaleId],
        );
        // Hitung ulang IPS/IPK semester dan evaluasi studi.
        const semGrades = await client.query<{ sks: number; grade_point: string }>(
          `SELECT co.sks, ki.grade_point::text AS grade_point
           FROM academic.krs_items ki
           JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
           JOIN academic.class_offerings co ON co.id = ki.class_offering_id
           WHERE kh.student_id = $1 AND kh.semester_id = $2 AND ki.grade_point IS NOT NULL`,
          [rev.student_id, rev.semester_id],
        );
        let semSks = 0;
        let semWeighted = 0;
        for (const g of semGrades.rows) {
          semSks += g.sks;
          semWeighted += g.sks * Number(g.grade_point);
        }
        const ips = semSks > 0 ? Number((semWeighted / semSks).toFixed(2)) : 0;
        const allGrades = await client.query<{ sks: number; grade_point: string }>(
          `SELECT co.sks, ki.grade_point::text AS grade_point
           FROM academic.krs_items ki
           JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
           JOIN academic.class_offerings co ON co.id = ki.class_offering_id
           WHERE kh.student_id = $1 AND ki.grade_point IS NOT NULL`,
          [rev.student_id],
        );
        let totalSks = 0;
        let totalWeighted = 0;
        for (const g of allGrades.rows) {
          totalSks += g.sks;
          totalWeighted += g.sks * Number(g.grade_point);
        }
        const ipk = totalSks > 0 ? Number((totalWeighted / totalSks).toFixed(2)) : 0;
        await client.query(
          `UPDATE academic.student_semester_statuses
           SET ips = $3, ipk = $4, semester_sks = $5, cumulative_sks = $6, max_allowed_sks = $7
           WHERE student_id = $1 AND semester_id = $2`,
          [rev.student_id, rev.semester_id, ips, ipk, semSks, totalSks, maxSksFromIps(ips)],
        );
        const progRes = await client.query<{ max_study_semesters: number }>(
          `SELECT sp.max_study_semesters FROM academic.students s
           JOIN master.study_programs sp ON sp.id = s.study_program_id WHERE s.id = $1`,
          [rev.student_id],
        );
        const takenRes = await client.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM academic.student_semester_statuses
           WHERE student_id = $1 AND semester_id IN (
             SELECT id FROM master.semesters WHERE pddikti_semester_code <= $2
           )`,
          [rev.student_id, rev.semester_code],
        );
        const evaluation = evaluateStudy({
          ips, ipk,
          semestersTaken: Number(takenRes.rows[0]?.count ?? 1),
          maxStudySemesters: progRes.rows[0]?.max_study_semesters ?? 14,
          cumulativeSks: totalSks,
        });
        await client.query(
          `INSERT INTO academic.study_evaluations
             (student_id, semester_id, ips, ipk, cumulative_sks, semesters_taken, outcome, reasons, evaluated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW())
           ON CONFLICT (student_id, semester_id) DO UPDATE
             SET ips = EXCLUDED.ips, ipk = EXCLUDED.ipk, cumulative_sks = EXCLUDED.cumulative_sks,
                 semesters_taken = EXCLUDED.semesters_taken, outcome = EXCLUDED.outcome,
                 reasons = EXCLUDED.reasons, evaluated_at = NOW()`,
          [rev.student_id, rev.semester_id, ips, ipk, totalSks, Number(takenRes.rows[0]?.count ?? 1), evaluation.outcome, JSON.stringify(evaluation.reasons)],
        );
      }

      await client.query('COMMIT');
      const all = await this.listGradeRevisions(rev.semester_code);
      return all.find((r) => r.id === rev.id)!;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getStudyEvaluations(nim: string) {
    const { rows } = await this.getPool().query<{
      semester_code: string; semester_name: string; ips: string; ipk: string;
      cumulative_sks: number; semesters_taken: number; outcome: string; reasons: string[];
      evaluated_at: Date;
    }>(
      `SELECT sem.pddikti_semester_code AS semester_code, sem.name AS semester_name,
              se.ips::text, se.ipk::text, se.cumulative_sks, se.semesters_taken, se.outcome, se.reasons, se.evaluated_at
       FROM academic.study_evaluations se
       JOIN academic.students s ON s.id = se.student_id
       JOIN master.semesters sem ON sem.id = se.semester_id
       WHERE s.nim = $1
       ORDER BY sem.pddikti_semester_code ASC`,
      [nim],
    );
    return rows.map((r) => ({
      semesterCode: r.semester_code,
      semesterName: r.semester_name,
      ips: Number(r.ips),
      ipk: Number(r.ipk),
      cumulativeSks: r.cumulative_sks,
      semestersTaken: r.semesters_taken,
      outcome: r.outcome,
      reasons: r.reasons ?? [],
      evaluatedAtIso: r.evaluated_at.toISOString(),
    }));
  }

  async recalculateStudyEvaluation(nim: string, semesterCode: string) {
    const client = await this.getPool().connect();
    try {
      await client.query('BEGIN');
      const stuRes = await client.query<{
        id: string; semester_id: string; max_study_semesters: number;
      }>(
        `SELECT s.id, sem.id AS semester_id, sp.max_study_semesters
         FROM academic.students s
         JOIN master.semesters sem ON sem.pddikti_semester_code = $2
         JOIN master.study_programs sp ON sp.id = s.study_program_id
         WHERE s.nim = $1 LIMIT 1`,
        [nim, semesterCode],
      );
      const stu = stuRes.rows[0];
      if (!stu) throw new NotFoundException(`Mahasiswa ${nim} atau semester ${semesterCode} tidak ditemukan`);

      // IPS dari nilai semester ini; IPK dan SKS kumulatif dari semua nilai.
      const semGrades = await client.query<{ sks: number; grade_point: string }>(
        `SELECT co.sks, ki.grade_point::text AS grade_point
         FROM academic.krs_items ki
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN academic.class_offerings co ON co.id = ki.class_offering_id
         WHERE kh.student_id = $1 AND kh.semester_id = $2 AND ki.grade_point IS NOT NULL`,
        [stu.id, stu.semester_id],
      );
      let semSks = 0;
      let semWeighted = 0;
      for (const g of semGrades.rows) { semSks += g.sks; semWeighted += g.sks * Number(g.grade_point); }
      const ips = semSks > 0 ? Number((semWeighted / semSks).toFixed(2)) : 0;

      const allGrades = await client.query<{ sks: number; grade_point: string }>(
        `SELECT co.sks, ki.grade_point::text AS grade_point
         FROM academic.krs_items ki
         JOIN academic.krs_headers kh ON kh.id = ki.krs_header_id
         JOIN academic.class_offerings co ON co.id = ki.class_offering_id
         WHERE kh.student_id = $1 AND ki.grade_point IS NOT NULL`,
        [stu.id],
      );
      let totalSks = 0;
      let totalWeighted = 0;
      for (const g of allGrades.rows) { totalSks += g.sks; totalWeighted += g.sks * Number(g.grade_point); }
      const ipk = totalSks > 0 ? Number((totalWeighted / totalSks).toFixed(2)) : 0;

      // Jumlah semester ditempuh dihitung dari baris status resmi mahasiswa.
      const statusCount = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM academic.student_semester_statuses sss
         JOIN master.semesters sem ON sem.id = sss.semester_id
         WHERE sss.student_id = $1 AND sem.pddikti_semester_code <= $2`,
        [stu.id, semesterCode],
      );
      const semestersTaken = Math.max(Number(statusCount.rows[0]?.count ?? 0), semGrades.rows.length > 0 ? 1 : 0);

      const evaluation = evaluateStudy({
        ips, ipk, semestersTaken,
        maxStudySemesters: stu.max_study_semesters,
        cumulativeSks: totalSks,
      });
      await client.query(
        `INSERT INTO academic.study_evaluations
           (student_id, semester_id, ips, ipk, cumulative_sks, semesters_taken, outcome, reasons, evaluated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW())
         ON CONFLICT (student_id, semester_id) DO UPDATE
           SET ips = EXCLUDED.ips, ipk = EXCLUDED.ipk, cumulative_sks = EXCLUDED.cumulative_sks,
               semesters_taken = EXCLUDED.semesters_taken, outcome = EXCLUDED.outcome,
               reasons = EXCLUDED.reasons, evaluated_at = NOW()`,
        [stu.id, stu.semester_id, ips, ipk, totalSks, semestersTaken, evaluation.outcome, JSON.stringify(evaluation.reasons)],
      );
      await client.query('COMMIT');
      const all = await this.getStudyEvaluations(nim);
      return all.find((e) => e.semesterCode === semesterCode) ?? {
        semesterCode, semesterName: semesterCode, ips, ipk,
        cumulativeSks: totalSks, semestersTaken, outcome: evaluation.outcome,
        reasons: evaluation.reasons, evaluatedAtIso: new Date().toISOString(),
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
