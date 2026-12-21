import { ForbiddenException, Injectable, Optional } from '@nestjs/common';
import { AttendanceService } from '../academic/attendance.service';
import { calculateAttendancePercentage } from '../academic/academic-rules';
import { GradingService } from '../academic/grading.service';
import { ClassOffering, KrsService } from '../academic/krs.service';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { SiakadPgRepository } from '../siakad.pg.repository';
import { HrisEmployeeProfile, SsoCaller } from '../siakad.types';
import { StudentsService } from '../students/students.service';

const DAY_ORDER: Record<string, number> = {
  SENIN: 1,
  SELASA: 2,
  RABU: 3,
  KAMIS: 4,
  JUMAT: 5,
  SABTU: 6,
  MINGGU: 7,
};

/** Nama hari Indonesia berdasarkan getDay() JavaScript (0 = Minggu). */
const JS_DAY_TO_ID: Record<number, string> = {
  0: 'MINGGU',
  1: 'SENIN',
  2: 'SELASA',
  3: 'RABU',
  4: 'KAMIS',
  5: 'JUMAT',
  6: 'SABTU',
};

function sortBySchedule(a: ClassOffering, b: ClassOffering): number {
  const da = DAY_ORDER[a.dayOfWeek ?? ''] ?? 99;
  const db = DAY_ORDER[b.dayOfWeek ?? ''] ?? 99;
  if (da !== db) return da - db;
  return (a.startTime ?? '').localeCompare(b.startTime ?? '');
}

interface ParticipantRow {
  nim: string;
  fullName: string;
  email?: string | null;
  status?: string;
  studyProgramName?: string;
  approvalStatus?: string;
  classId: string;
}

@Injectable()
export class LecturerPortalService {
  constructor(
    private readonly krsService: KrsService,
    private readonly attendanceService: AttendanceService,
    private readonly gradingService: GradingService,
    private readonly hrisRestClient: HrisRestClient,
    private readonly studentsService: StudentsService,
    @Optional() private readonly pgRepo?: SiakadPgRepository,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  /**
   * Pegawai yang login adalah dosen pemilik portal. employeeId dari
   * query hanya diterima pada mode demo tanpa identitas SSO; bila token
   * membawa identitas, nilainya wajib sama dengan pegawai dari token.
   */
  async resolveLecturer(
    caller: SsoCaller | undefined,
    requestedEmployeeId?: string,
  ): Promise<string> {
    await this.hrisRestClient.assertActiveRole(caller, ['DOSEN'], 'membuka Portal Dosen');
    const requested = requestedEmployeeId?.trim();
    const resolved =
      caller?.employeeId?.trim() ?? (await this.hrisRestClient.findEmployeeIdByEmail(caller?.email));
    const hasSsoIdentity = Boolean(caller?.sub || caller?.username || (caller?.roles?.length ?? 0) > 0);
    if (resolved && requested && requested !== resolved) {
      throw new ForbiddenException(
        'Akses ditolak: Portal Dosen hanya boleh dibuka untuk dosen yang login.',
      );
    }
    const employeeId = resolved ?? (hasSsoIdentity ? undefined : requested);
    if (!employeeId) {
      throw new ForbiddenException(
        hasSsoIdentity
          ? 'Akses ditolak: akun login tidak terhubung ke pegawai dosen di SIMPEG sehingga Portal Dosen tidak dapat dibuka.'
          : 'Parameter employeeId wajib diisi untuk Portal Dosen (mode demo tanpa login).',
      );
    }
    return employeeId;
  }

  private async fetchProfile(employeeId: string): Promise<HrisEmployeeProfile | null> {
    try {
      const profile = await this.hrisRestClient.fetchEmployeeRoles(employeeId);
      if (profile.employmentStatus !== 'AKTIF') {
        throw new ForbiddenException(
          `Pegawai ${profile.fullNameWithTitles} berstatus ${profile.employmentStatus}, Portal Dosen tidak dapat dibuka.`,
        );
      }
      return profile;
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      return null; // SIMPEG tak terjangkau: lanjut dengan data kelas lokal
    }
  }

  private photoUrlFor(profile: HrisEmployeeProfile | null): string | null {
    if (!profile?.photoDocumentId) return null;
    const base = (
      process.env.HRIS_REST_API_URL ?? 'http://localhost:4002/api/v1'
    ).replace(/\/$/, '');
    return `${base}/employees/${encodeURIComponent(profile.employeeId)}/documents/${encodeURIComponent(profile.photoDocumentId)}/file`;
  }

  private slimProfile(profile: HrisEmployeeProfile | null, employeeId: string) {
    return {
      employeeId,
      fullNameWithTitles: profile?.fullNameWithTitles ?? employeeId,
      nidnOrNip: profile?.nidnOrNip ?? null,
      email: profile?.email ?? null,
      employeeKind: profile?.employeeKind ?? null,
      homebaseUnitName: profile?.homebaseUnitName ?? null,
      employmentStatus: profile?.employmentStatus ?? null,
      photoDocumentId: profile?.photoDocumentId ?? null,
      // Foto profil dosen dibaca dari SIMPEG (sumber tunggal); diganti di SIMPEG.
      photoUrl: this.photoUrlFor(profile),
      activePositions: profile?.activePositions ?? [],
    };
  }

  private async myClasses(employeeId: string, semesterCode?: string): Promise<ClassOffering[]> {
    const all = await this.krsService.listClasses(semesterCode);
    return all
      .filter((c) => c.lecturerEmployeeId === employeeId)
      .sort(sortBySchedule);
  }

  private async participantsFor(
    employeeId: string,
    classes: ClassOffering[],
    semesterCode?: string,
  ): Promise<Map<string, ParticipantRow[]>> {
    const byClass = new Map<string, ParticipantRow[]>();
    for (const cls of classes) byClass.set(cls.id, []);

    if (this.usePg()) {
      const rows = await this.pgRepo!.listLecturerClassParticipants(employeeId, semesterCode);
      for (const r of rows) {
        byClass.get(r.classId)?.push({
          nim: r.nim,
          fullName: r.fullName,
          email: r.email,
          status: r.status,
          studyProgramName: r.studyProgramName,
          approvalStatus: r.approvalStatus,
          classId: r.classId,
        });
      }
      return byClass;
    }

    const students = await this.studentsService.listStudents(undefined, true);
    for (const s of students) {
      const krs = await this.krsService.getKrs(s.nim).catch(() => null);
      if (!krs) continue;
      if (semesterCode && krs.semesterCode !== semesterCode) continue;
      for (const classId of krs.classIds) {
        byClass.get(classId)?.push({
          nim: s.nim,
          fullName: s.fullName,
          email: s.email,
          status: s.status,
          studyProgramName: s.studyProgramName,
          approvalStatus: krs.approvalStatus,
          classId,
        });
      }
    }
    return byClass;
  }

  /** Kelas ampu lengkap dengan roster, presensi, dan status nilai tiap mahasiswa peserta. */
  private async buildClasses(employeeId: string, semesterCode?: string) {
    const classes = await this.myClasses(employeeId, semesterCode);
    const effectiveSemester = semesterCode ?? classes[0]?.semesterCode;
    const participants = await this.participantsFor(employeeId, classes, effectiveSemester);

    const enriched = [];
    for (const cls of classes) {
      const sessions = await this.attendanceService.listSessions(cls.id).catch(() => []);
      const roster = [];
      for (const p of participants.get(cls.id) ?? []) {
        const statuses = sessions.map(
          (s) => s.attendances.find((a) => a.nim === p.nim)?.status ?? 'ALPHA',
        );
        const att = calculateAttendancePercentage(
          statuses as Array<'HADIR' | 'IZIN' | 'SAKIT' | 'ALPHA'>,
        );
        let grade: {
          numericScore: number | null;
          letterGrade: string | null;
          isGradeLocked: boolean;
        } | null = null;
        if (effectiveSemester) {
          try {
            const khs = await this.gradingService.getKhs(p.nim, effectiveSemester);
            const item = khs.items.find((i) => i.classId === cls.id);
            if (item) {
              grade = {
                numericScore: item.numericScore,
                letterGrade: item.letterGrade,
                isGradeLocked: item.isGradeLocked,
              };
            }
          } catch {
            grade = null;
          }
        }
        roster.push({
          nim: p.nim,
          fullName: p.fullName,
          email: p.email ?? null,
          status: p.status ?? null,
          studyProgramName: p.studyProgramName ?? null,
          krsApprovalStatus: p.approvalStatus ?? null,
          // Tanpa pertemuan tercatat, kehadiran adalah 0% (belum ada data),
          // bukan 100% bawaan hitungan kosong.
          attendancePercentage: sessions.length > 0 ? att.percentage : 0,
          attendanceTotalSessions: att.totalSessions || sessions.length,
          eligibleForExam: sessions.length > 0 && att.eligibleForExam,
          grade,
        });
      }
      enriched.push({
        ...cls,
        // Saat ini satu pengampu utama per kelas; tim pengajar banyak dosen
        // (koordinator/pengajar praktik/pembimbing klinik) menyusul di Tahap 7,
        // dengan bentuk medan yang sama agar layar tidak berubah total.
        myRole: 'KOORDINATOR',
        sessionCount: sessions.length,
        participants: roster,
        participantCount: roster.length,
        averageAttendancePercentage:
          roster.length > 0 && sessions.length > 0
            ? Math.round(roster.reduce((a, r) => a + r.attendancePercentage, 0) / roster.length)
            : 0,
      });
    }
    return { classes: enriched, semesterCode: effectiveSemester };
  }

  private async buildAdvisees(employeeId: string, semesterCode?: string) {
    const students = await this.studentsService.listStudents(undefined, true);
    const advisees = students.filter((s) => s.advisorExternalEmployeeId === employeeId);

    let pending: Array<{
      nim: string;
      fullName: string;
      studyProgramName: string;
      semesterCode: string;
      totalSks: number;
      approvalStatus: string;
      classIds: string[];
    }>;
    if (this.usePg()) {
      pending = await this.pgRepo!.listPendingKrsForAdvisor(employeeId, semesterCode);
    } else {
      pending = [];
      for (const s of advisees) {
        const krs = await this.krsService.getKrs(s.nim).catch(() => null);
        if (
          krs &&
          krs.approvalStatus === 'DIAJUKAN' &&
          (!semesterCode || krs.semesterCode === semesterCode)
        ) {
          pending.push({
            nim: s.nim,
            fullName: s.fullName,
            studyProgramName: s.studyProgramName,
            semesterCode: krs.semesterCode,
            totalSks: krs.totalSks,
            approvalStatus: krs.approvalStatus,
            classIds: krs.classIds,
          });
        }
      }
    }
    const pendingNims = new Set(pending.map((p) => p.nim));

    const withStatus = [];
    for (const s of advisees) {
      let ips: number | null = null;
      let ipk: number | null = null;
      let krsStatus: string | null = null;
      let krsTotalSks: number | null = null;
      const krs = await this.krsService.getKrs(s.nim).catch(() => null);
      if (krs) {
        krsStatus = krs.approvalStatus;
        krsTotalSks = krs.totalSks;
        try {
          const khs = await this.gradingService.getKhs(s.nim, krs.semesterCode);
          ips = khs.ips;
          ipk = khs.ipk;
        } catch {
          // KHS belum tersedia: IPS/IPK tetap null
        }
      }
      withStatus.push({
        nim: s.nim,
        fullName: s.fullName,
        email: s.email,
        status: s.status,
        studyProgramName: s.studyProgramName,
        studyProgramCode: s.studyProgramCode,
        admissionSemesterCode: s.academicSemesterCode,
        ips,
        ipk,
        krsStatus,
        krsTotalSks,
        /** KRS terbaru masih menunggu persetujuan PA. */
        krsPendingApproval: pendingNims.has(s.nim),
      });
    }
    return { advisees: withStatus, pendingKrs: pending };
  }

  async getOverview(caller: SsoCaller | undefined, requestedId?: string, semesterCode?: string) {
    const employeeId = await this.resolveLecturer(caller, requestedId);
    const profile = await this.fetchProfile(employeeId);
    const [built, adv] = await Promise.all([
      this.buildClasses(employeeId, semesterCode),
      this.buildAdvisees(employeeId, semesterCode),
    ]);
    const classes = built.classes;

    const uniqueParticipants = new Set(classes.flatMap((c) => c.participants.map((p) => p.nim)));
    const classesWithoutAttendance = classes.filter((c) => c.sessionCount === 0);
    const incompleteGradeClasses = classes.filter((c) =>
      c.participants.some((p) => !p.grade || p.grade.numericScore === null),
    );
    const unlockedGradeClasses = classes.filter((c) =>
      c.participants.some((p) => p.grade && !p.grade.isGradeLocked),
    );
    const lowAttendance = classes.flatMap((c) =>
      c.participants
        .filter((p) => c.sessionCount > 0 && p.attendancePercentage < 75)
        .map((p) => ({
          nim: p.nim,
          fullName: p.fullName,
          courseCode: c.courseCode,
          courseName: c.courseName,
          attendancePercentage: p.attendancePercentage,
        })),
    );
    const lowIpsAdvisees = adv.advisees.filter((a) => a.ips !== null && a.ips < 2);
    const todayId = JS_DAY_TO_ID[new Date().getDay()];
    const todayClasses = classes.filter((c) => c.dayOfWeek === todayId);

    return {
      profile: this.slimProfile(profile, employeeId),
      employeeId,
      semesterCode: built.semesterCode ?? null,
      counts: {
        teachingClasses: classes.length,
        participants: uniqueParticipants.size,
        teachingSks: classes.reduce((a, c) => a + c.sks, 0),
        advisees: adv.advisees.length,
        pendingKrsApprovals: adv.pendingKrs.length,
        classesWithoutAttendance: classesWithoutAttendance.length,
        incompleteGradeClasses: incompleteGradeClasses.length,
        unlockedGradeClasses: unlockedGradeClasses.length,
      },
      tasks: {
        classesWithoutAttendance: classesWithoutAttendance.map((c) => ({
          classId: c.id,
          courseCode: c.courseCode,
          courseName: c.courseName,
        })),
        incompleteGradeClasses: incompleteGradeClasses.map((c) => ({
          classId: c.id,
          courseCode: c.courseCode,
          courseName: c.courseName,
        })),
        unlockedGradeClasses: unlockedGradeClasses.map((c) => ({
          classId: c.id,
          courseCode: c.courseCode,
          courseName: c.courseName,
        })),
        pendingKrs: adv.pendingKrs,
      },
      warnings: { lowAttendance, lowIpsAdvisees },
      todaySchedule: todayClasses.map((c) => ({
        classId: c.id,
        courseCode: c.courseCode,
        courseName: c.courseName,
        dayOfWeek: c.dayOfWeek ?? null,
        startTime: c.startTime ?? null,
        endTime: c.endTime ?? null,
        room: c.room ?? null,
        participantCount: c.participantCount,
      })),
      attendanceByClass: classes.map((c) => ({
        classId: c.id,
        courseCode: c.courseCode,
        courseName: c.courseName,
        averageAttendancePercentage: c.averageAttendancePercentage,
        sessionCount: c.sessionCount,
      })),
      classes,
      advisees: adv.advisees,
    };
  }

  async getSchedule(caller: SsoCaller | undefined, requestedId?: string, semesterCode?: string) {
    const employeeId = await this.resolveLecturer(caller, requestedId);
    const classes = await this.myClasses(employeeId, semesterCode);
    const todayId = JS_DAY_TO_ID[new Date().getDay()];
    return {
      employeeId,
      semesterCode: semesterCode ?? classes[0]?.semesterCode ?? null,
      todayDayOfWeek: todayId,
      schedule: classes.map((c) => ({ ...c, myRole: 'KOORDINATOR' })),
      todaySchedule: classes.filter((c) => c.dayOfWeek === todayId),
      thisWeekSchedule: classes,
    };
  }

  async getClasses(caller: SsoCaller | undefined, requestedId?: string, semesterCode?: string) {
    const employeeId = await this.resolveLecturer(caller, requestedId);
    const built = await this.buildClasses(employeeId, semesterCode);
    return { employeeId, semesterCode: built.semesterCode ?? null, classes: built.classes };
  }

  async getAdvisees(caller: SsoCaller | undefined, requestedId?: string, semesterCode?: string) {
    const employeeId = await this.resolveLecturer(caller, requestedId);
    const built = await this.buildAdvisees(employeeId, semesterCode);
    return { employeeId, semesterCode: semesterCode ?? null, ...built };
  }

  async getProfile(caller: SsoCaller | undefined, requestedId?: string) {
    const employeeId = await this.resolveLecturer(caller, requestedId);
    const profile = await this.fetchProfile(employeeId);
    const classes = await this.myClasses(employeeId);
    const bkd = await this.hrisRestClient.listTeachingRealizationsFor(employeeId).catch(() => []);
    return {
      employeeId,
      profile: this.slimProfile(profile, employeeId),
      teachingClasses: classes.map((c) => ({
        classId: c.id,
        courseCode: c.courseCode,
        courseName: c.courseName,
        sks: c.sks,
        semesterCode: c.semesterCode,
      })),
      teachingSks: classes.reduce((a, c) => a + c.sks, 0),
      // Realisasi BKD yang sudah tersinkron dari SIMPEG (dikirim saat presensi).
      bkdRealizations: bkd,
      // Foto profil hanya dibaca dari SIMPEG; perubahan dilakukan di SIMPEG.
      photoSource: 'SIMPEG',
    };
  }
}
