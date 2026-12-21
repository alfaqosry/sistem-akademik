import {
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { SsoCaller } from '../siakad.types';
import { HrisRestClient } from '../integrations/hris-rest.client';
import {
  AcademicLifecyclePgRepository,
  ClassSessionRecord,
} from './academic-lifecycle.pg.repository';
import { AttendanceStatus } from './academic-rules';
import { KrsService } from './krs.service';

export interface RecordClassSessionDto {
  sessionNumber: number;
  sessionDate?: string;
  topic: string;
  lecturerEmployeeId: string;
  attendances: Array<{
    nim: string;
    status: AttendanceStatus;
    notes?: string;
  }>;
  syncToHris?: boolean;
}

@Injectable()
export class AttendanceService {
  private readonly memorySessions = new Map<string, ClassSessionRecord[]>();

  constructor(
    private readonly hrisRestClient: HrisRestClient,
    private readonly krsService: KrsService,
    @Optional() private readonly pgRepo?: AcademicLifecyclePgRepository,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  async recordSession(
    classId: string,
    dto: RecordClassSessionDto,
    caller?: SsoCaller,
  ): Promise<{
    session: ClassSessionRecord;
    totalCompletedSessions: number;
    hrisSynced: boolean;
  }> {
    if (caller?.employeeId && dto.lecturerEmployeeId !== caller.employeeId) {
      throw new ForbiddenException('Akses ditolak: presensi hanya boleh diisi atas nama dosen yang login.');
    }
    await this.hrisRestClient.assertActiveRole(caller, ['DOSEN'], 'mengisi presensi kelas');
    const classes = await this.krsService.listClasses();
    const cls = classes.find((c) => c.id === classId);
    if (cls && cls.lecturerEmployeeId !== dto.lecturerEmployeeId) {
      throw new ForbiddenException(
        `Akses ditolak: presensi kelas ${cls.courseCode} hanya boleh diisi pengampu kelasnya (${cls.lecturerName ?? cls.lecturerEmployeeId}).`,
      );
    }
    const scopeProdi = cls?.studyProgramId;

    await this.hrisRestClient.verifyEmployeeRole(
      dto.lecturerEmployeeId,
      ['DOSEN', 'KAPRODI'],
      scopeProdi,
    );

    const sessionDate = dto.sessionDate ?? new Date().toISOString().slice(0, 10);
    const shouldSync = dto.syncToHris !== false;

    if (this.usePg()) {
      const saved = await this.pgRepo!.recordClassSession({
        classId,
        sessionNumber: dto.sessionNumber,
        sessionDate,
        topic: dto.topic,
        lecturerEmployeeId: dto.lecturerEmployeeId,
        attendances: dto.attendances,
      });

      let hrisSynced = false;
      if (shouldSync) {
        hrisSynced = await this.hrisRestClient.sendTeachingRealization({
          employeeId: dto.lecturerEmployeeId,
          semesterCode: saved.semesterCode,
          courseCode: saved.courseCode,
          sks: saved.sks,
          sessionsCompleted: saved.totalCompletedSessions,
        });
        if (hrisSynced) {
          await this.pgRepo!.markClassSessionsSyncedToHris(classId);
          saved.session.syncedToHris = true;
        }
      }

      return {
        session: saved.session,
        totalCompletedSessions: saved.totalCompletedSessions,
        hrisSynced,
      };
    }

    const existing = this.memorySessions.get(classId) ?? [];
    const filtered = existing.filter((s) => s.sessionNumber !== dto.sessionNumber);
    const record: ClassSessionRecord = {
      id: `mem-sess-${classId}-${dto.sessionNumber}`,
      classId,
      courseCode: cls?.courseCode ?? classId,
      courseName: cls?.courseName ?? classId,
      semesterCode: cls?.semesterCode ?? '20261',
      sks: cls?.sks ?? 3,
      sessionNumber: dto.sessionNumber,
      sessionDate,
      topic: dto.topic,
      lecturerEmployeeId: dto.lecturerEmployeeId,
      syncedToHris: false,
      attendances: dto.attendances.map((a) => ({
        nim: a.nim,
        fullName: a.nim,
        status: a.status,
        notes: a.notes,
      })),
    };
    const next = [...filtered, record].sort((a, b) => a.sessionNumber - b.sessionNumber);
    this.memorySessions.set(classId, next);

    let hrisSynced = false;
    if (shouldSync) {
      hrisSynced = await this.hrisRestClient.sendTeachingRealization({
        employeeId: dto.lecturerEmployeeId,
        semesterCode: record.semesterCode,
        courseCode: record.courseCode,
        sks: record.sks,
        sessionsCompleted: next.length,
      });
      if (hrisSynced) {
        record.syncedToHris = true;
      }
    }

    return {
      session: record,
      totalCompletedSessions: next.length,
      hrisSynced,
    };
  }

  async listSessions(classId: string): Promise<ClassSessionRecord[]> {
    if (this.usePg()) {
      return this.pgRepo!.listClassSessions(classId);
    }
    return this.memorySessions.get(classId) ?? [];
  }
}
