import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { HrisRestClient } from '../integrations/hris-rest.client';
import {
  AcademicLifecyclePgRepository,
  GradeEntryRecord,
  KhsReport,
} from './academic-lifecycle.pg.repository';
import {
  calculateAttendancePercentage,
  maxSksFromIps,
  scoreToGrade,
} from './academic-rules';
import { AttendanceService } from './attendance.service';
import { KrsService } from './krs.service';
import { SsoCaller } from '../siakad.types';
import { RoleFamily } from '../auth/role-context';

export interface InputGradeDto {
  nim: string;
  semesterCode: string;
  classId: string;
  numericScore: number;
  lecturerEmployeeId: string;
  allowAttendanceException?: boolean;
}

@Injectable()
export class GradingService {
  private readonly memoryGrades = new Map<string, GradeEntryRecord>();

  constructor(
    private readonly hrisRestClient: HrisRestClient,
    private readonly krsService: KrsService,
    private readonly attendanceService: AttendanceService,
    @Optional() private readonly pgRepo?: AcademicLifecyclePgRepository,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  private async assertCallerIdentity(
    caller: SsoCaller | undefined,
    employeeId: string,
    allowed: RoleFamily[],
    action: string,
  ) {
    if (caller?.employeeId && employeeId !== caller.employeeId) {
      throw new ForbiddenException(`Akses ditolak: ${action} hanya boleh dilakukan atas nama pegawai yang login.`);
    }
    await this.hrisRestClient.assertActiveRole(caller, allowed, action);
  }

  /** Nilai hanya boleh diinput pengampu kelasnya sendiri (Portal Dosen, Tahap 3). */
  private assertClassLecturer(
    cls: { courseCode: string; lecturerEmployeeId: string; lecturerName?: string | null } | undefined,
    employeeId: string,
    action: string,
  ) {
    if (cls && cls.lecturerEmployeeId !== employeeId) {
      throw new ForbiddenException(
        `Akses ditolak: ${action} kelas ${cls.courseCode} hanya boleh dilakukan pengampu kelasnya (${cls.lecturerName ?? cls.lecturerEmployeeId}). Kaprodi dapat melihat nilai prodinya sebagai pengawas tanpa menginput nilai kelas orang lain.`,
      );
    }
  }

  async inputGrade(dto: InputGradeDto, caller?: SsoCaller): Promise<GradeEntryRecord> {
    if (dto.numericScore < 0 || dto.numericScore > 100 || Number.isNaN(dto.numericScore)) {
      throw new BadRequestException('Nilai angka harus berada di antara 0 dan 100');
    }
    await this.assertCallerIdentity(caller, dto.lecturerEmployeeId, ['DOSEN'], 'menginput nilai');

    const classes = await this.krsService.listClasses();
    const cls = classes.find((c) => c.id === dto.classId);
    this.assertClassLecturer(cls, dto.lecturerEmployeeId, 'menginput nilai');
    await this.hrisRestClient.verifyEmployeeRole(
      dto.lecturerEmployeeId,
      ['DOSEN', 'KAPRODI'],
      cls?.studyProgramId,
    );

    if (this.usePg()) {
      return this.pgRepo!.upsertGrade({
        nim: dto.nim,
        semesterCode: dto.semesterCode,
        classId: dto.classId,
        numericScore: dto.numericScore,
        allowAttendanceException: dto.allowAttendanceException,
      });
    }

    const krs = await this.krsService.getKrs(dto.nim);
    if (!krs || !krs.classIds.includes(dto.classId)) {
      throw new NotFoundException(
        `Mahasiswa ${dto.nim} belum mengambil kelas ${dto.classId} di KRS`,
      );
    }
    if (krs.approvalStatus !== 'DISETUJUI_PA') {
      throw new ForbiddenException(`KRS NIM ${dto.nim} belum berstatus DISETUJUI_PA`);
    }

    const key = `${dto.nim}:${dto.semesterCode}:${dto.classId}`;
    const existing = this.memoryGrades.get(key);
    if (existing?.isGradeLocked) {
      throw new ForbiddenException(
        `Nilai ${dto.classId} untuk NIM ${dto.nim} sudah dikunci`,
      );
    }

    const sessions = await this.attendanceService.listSessions(dto.classId);
    const statuses = sessions.map((s) => {
      const found = s.attendances.find((a) => a.nim === dto.nim);
      return found?.status ?? 'ALPHA';
    });
    const attStats = calculateAttendancePercentage(statuses);

    if (attStats.totalSessions > 0 && !attStats.eligibleForExam && !dto.allowAttendanceException) {
      throw new ForbiddenException(
        `Kehadiran mahasiswa ${dto.nim} pada ${dto.classId} baru ${attStats.percentage}% (< 75% syarat ujian SN-Dikti)`,
      );
    }

    const converted = scoreToGrade(dto.numericScore);
    const entry: GradeEntryRecord = {
      nim: dto.nim,
      fullName: dto.nim,
      classId: dto.classId,
      courseCode: cls?.courseCode ?? dto.classId,
      courseName: cls?.courseName ?? dto.classId,
      sks: cls?.sks ?? 3,
      semesterCode: dto.semesterCode,
      numericScore: dto.numericScore,
      letterGrade: converted.letterGrade,
      gradePoint: converted.gradePoint,
      isGradeLocked: false,
      attendancePercentage: attStats.percentage,
      eligibleForExam: attStats.eligibleForExam,
    };
    this.memoryGrades.set(key, entry);
    return entry;
  }

  async lockGrades(
    nim: string,
    semesterCode: string,
    approverEmployeeId: string,
    caller?: SsoCaller,
  ): Promise<KhsReport> {
    await this.assertCallerIdentity(caller, approverEmployeeId, ['DOSEN', 'PRODI'], 'mengunci nilai');
    const krs = await this.krsService.getKrs(nim);
    // Sebagai konteks Dosen, penguncian nilai satu mahasiswa hanya boleh bila
    // ia pengampu seluruh kelas pada KRS mahasiswa itu (kunci berlaku per KHS).
    // Konteks Prodi tetap dapat mengunci sebagai pengawas prodinya.
    if (caller?.activeRoleFamily?.trim().toUpperCase() === 'DOSEN' && krs) {
      const allClasses = await this.krsService.listClasses();
      for (const classId of krs.classIds) {
        const cls = allClasses.find((c) => c.id === classId);
        this.assertClassLecturer(cls, approverEmployeeId, 'mengunci nilai');
      }
    }
    await this.hrisRestClient.verifyEmployeeRole(
      approverEmployeeId,
      ['DOSEN', 'KAPRODI'],
      krs?.studyProgramId,
    );

    if (this.usePg()) {
      return this.pgRepo!.lockGradesAndRecalculateKhs(nim, semesterCode);
    }

    if (!krs) {
      throw new NotFoundException(`KRS untuk NIM ${nim} tidak ditemukan`);
    }

    for (const classId of krs.classIds) {
      const key = `${nim}:${semesterCode}:${classId}`;
      const grade = this.memoryGrades.get(key);
      if (!grade || grade.numericScore === null) {
        throw new BadRequestException(`Nilai kelas ${classId} belum diisi`);
      }
      grade.isGradeLocked = true;
    }

    return this.getKhs(nim, semesterCode);
  }

  private requirePgRepo(): AcademicLifecyclePgRepository {
    if (!this.usePg()) {
      throw new BadRequestException('Fitur Fase 2 tersedia saat database SIAKAD aktif');
    }
    return this.pgRepo!;
  }

  async listGradeComponents(nim: string, semesterCode: string, classId: string) {
    return this.requirePgRepo().listGradeComponents(nim, semesterCode, classId);
  }

  async upsertGradeComponents(dto: {
    nim: string;
    semesterCode: string;
    classId: string;
    lecturerEmployeeId: string;
    allowAttendanceException?: boolean;
    components: Array<{ code: string; name: string; weightPercent: number; score: number | null }>;
    caller?: SsoCaller;
  }) {
    await this.assertCallerIdentity(dto.caller, dto.lecturerEmployeeId, ['DOSEN'], 'menginput komponen nilai');
    const classes = await this.krsService.listClasses();
    const cls = classes.find((c) => c.id === dto.classId);
    this.assertClassLecturer(cls, dto.lecturerEmployeeId, 'menginput komponen nilai');
    await this.hrisRestClient.verifyEmployeeRole(
      dto.lecturerEmployeeId,
      ['DOSEN', 'KAPRODI'],
      cls?.studyProgramId,
    );
    return this.requirePgRepo().upsertGradeComponents({
      nim: dto.nim,
      semesterCode: dto.semesterCode,
      classId: dto.classId,
      allowAttendanceException: dto.allowAttendanceException,
      components: dto.components,
    });
  }

  async createGradeRevision(dto: {
    nim: string;
    semesterCode: string;
    classId: string;
    lecturerEmployeeId: string;
    newNumericScore: number;
    reason: string;
    caller?: SsoCaller;
  }) {
    await this.assertCallerIdentity(dto.caller, dto.lecturerEmployeeId, ['DOSEN'], 'mengajukan revisi nilai');
    if (!dto.reason?.trim()) throw new BadRequestException('Alasan revisi nilai wajib diisi (berita acara)');
    if (dto.newNumericScore < 0 || dto.newNumericScore > 100 || Number.isNaN(dto.newNumericScore)) {
      throw new BadRequestException('Nilai revisi harus di antara 0 dan 100');
    }
    const classes = await this.krsService.listClasses();
    const cls = classes.find((c) => c.id === dto.classId);
    this.assertClassLecturer(cls, dto.lecturerEmployeeId, 'mengajukan revisi nilai');
    await this.hrisRestClient.verifyEmployeeRole(
      dto.lecturerEmployeeId,
      ['DOSEN', 'KAPRODI'],
      cls?.studyProgramId,
    );
    return this.requirePgRepo().createGradeRevision({
      nim: dto.nim,
      semesterCode: dto.semesterCode,
      classId: dto.classId,
      requestedByEmployeeId: dto.lecturerEmployeeId,
      newNumericScore: dto.newNumericScore,
      reason: dto.reason.trim(),
    });
  }

  async listGradeRevisions(semesterCode?: string) {
    return this.requirePgRepo().listGradeRevisions(semesterCode);
  }

  async decideGradeRevision(dto: {
    revisionId: string;
    approverEmployeeId: string;
    approve: boolean;
    decisionNote?: string | null;
    semesterCode?: string;
    caller?: SsoCaller;
  }) {
    await this.assertCallerIdentity(dto.caller, dto.approverEmployeeId, ['PRODI'], 'memutus revisi nilai');
    const repo = this.requirePgRepo();
    const revisions = await repo.listGradeRevisions(dto.semesterCode);
    const target = revisions.find((r) => r.id === dto.revisionId);
    await this.hrisRestClient.verifyEmployeeRole(
      dto.approverEmployeeId,
      ['KAPRODI'],
      target?.studyProgramKey,
    );
    return repo.decideGradeRevision({
      revisionId: dto.revisionId,
      decidedByEmployeeId: dto.approverEmployeeId,
      approve: dto.approve,
      decisionNote: dto.decisionNote ?? null,
    });
  }

  async getStudyEvaluations(nim: string) {
    return this.requirePgRepo().getStudyEvaluations(nim);
  }

  async recalculateStudyEvaluation(nim: string, semesterCode: string) {
    return this.requirePgRepo().recalculateStudyEvaluation(nim, semesterCode);
  }

  async getKhs(nim: string, semesterCode: string): Promise<KhsReport> {
    if (this.usePg()) {
      return this.pgRepo!.getKhs(nim, semesterCode);
    }

    const krs = await this.krsService.getKrs(nim);
    if (!krs) {
      throw new NotFoundException(`KHS untuk NIM ${nim} belum tersedia`);
    }

    const items: GradeEntryRecord[] = [];
    let totalSks = 0;
    let weighted = 0;

    for (const classId of krs.classIds) {
      const entry = this.memoryGrades.get(`${nim}:${semesterCode}:${classId}`);
      if (entry) {
        items.push(entry);
        if (entry.gradePoint !== null) {
          totalSks += entry.sks;
          weighted += entry.sks * entry.gradePoint;
        }
      }
    }

    const ips = totalSks > 0 ? Number((weighted / totalSks).toFixed(2)) : 0;
    return {
      nim,
      fullName: nim,
      studyProgramName: krs.studyProgramId,
      semesterCode,
      semesterName: semesterCode,
      ips,
      ipk: ips,
      semesterSks: totalSks,
      cumulativeSks: totalSks,
      maxAllowedSks: maxSksFromIps(ips),
      items,
    };
  }
}
