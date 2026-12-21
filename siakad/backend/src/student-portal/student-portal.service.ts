import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AttendanceService } from '../academic/attendance.service';
import { calculateAttendancePercentage, AttendanceStatus } from '../academic/academic-rules';
import { GradingService } from '../academic/grading.service';
import { ClassOffering, KrsRecord, KrsService } from '../academic/krs.service';
import { KeuanganRestClient } from '../integrations/keuangan-rest.client';
import {
  SemesterRecord,
  SiakadPgRepository,
  StudentDetailRecord,
  StudentSemesterStatusRecord,
} from '../siakad.pg.repository';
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

function sortBySchedule(a: ClassOffering, b: ClassOffering): number {
  const da = DAY_ORDER[a.dayOfWeek ?? ''] ?? 99;
  const db = DAY_ORDER[b.dayOfWeek ?? ''] ?? 99;
  if (da !== db) return da - db;
  return (a.startTime ?? '').localeCompare(b.startTime ?? '');
}

function sameClassSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((x) => set.has(x));
}

@Injectable()
export class StudentPortalService {
  constructor(
    private readonly krsService: KrsService,
    private readonly gradingService: GradingService,
    private readonly attendanceService: AttendanceService,
    private readonly keuanganClient: KeuanganRestClient,
    @Optional() private readonly pgRepo?: SiakadPgRepository,
    @Optional() private readonly studentsService?: StudentsService,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  async getProfileDetail(nim: string): Promise<StudentDetailRecord> {
    if (this.usePg()) {
      const detail = await this.pgRepo!.getStudentDetail(nim);
      if (!detail) throw new NotFoundException(`Mahasiswa dengan NIM ${nim} tidak ditemukan`);
      return detail;
    }
    const students = this.studentsService ? await this.studentsService.listStudents() : [];
    const found = students.find((s) => s.nim === nim);
    if (!found) throw new NotFoundException(`Mahasiswa dengan NIM ${nim} tidak ditemukan`);
    const prodiKey =
      found.studyProgramCode === '55201'
        ? 'prodi-ti'
        : found.studyProgramCode === '57201'
          ? 'prodi-si'
          : found.studyProgramCode;
    return {
      nim: found.nim,
      fullName: found.fullName,
      email: found.email,
      registrationNo: found.registrationNo,
      admissionPath: found.admissionPath,
      status: found.status,
      uktGroup: null,
      isKipKuliah: false,
      advisorExternalEmployeeId: null,
      studyProgramCode: found.studyProgramCode,
      studyProgramKey: prodiKey,
      studyProgramName: found.studyProgramName,
      degreeLevel: 'S1',
      facultyName: null,
      admissionSemesterCode: found.academicSemesterCode,
      admissionSemesterName: found.academicSemesterCode,
      enrolledAtIso: found.enrolledAtIso,
    };
  }

  async listSemestersFor(nim: string): Promise<SemesterRecord[]> {
    if (this.usePg()) {
      return this.pgRepo!.listSemesters();
    }
    const profile = await this.getProfileDetail(nim);
    return [
      {
        code: profile.admissionSemesterCode,
        name: profile.admissionSemesterName,
        type: 'GANJIL',
        krsStartAtIso: null,
        krsEndAtIso: null,
        gradeLockAtIso: null,
        isActive: true,
      },
    ];
  }

  private async resolveSemester(nim: string, requested?: string): Promise<SemesterRecord> {
    const semesters = await this.listSemestersFor(nim);
    if (requested) {
      const found = semesters.find((s) => s.code === requested);
      if (!found) throw new NotFoundException(`Semester ${requested} tidak ditemukan`);
      return found;
    }
    return semesters.find((s) => s.isActive) ?? semesters[0];
  }

  private isKrsOpen(semester: SemesterRecord, hasExistingKrs = false): boolean {
    const now = Date.now();
    if (hasExistingKrs) {
      const revisionEnd = semester.krsRevisionEndAtIso ?? semester.krsEndAtIso;
      if (revisionEnd && now > new Date(revisionEnd).getTime()) return false;
      return true;
    }
    if (semester.krsStartAtIso && now < new Date(semester.krsStartAtIso).getTime()) return false;
    if (semester.krsEndAtIso && now > new Date(semester.krsEndAtIso).getTime()) return false;
    return true;
  }

  async getSemesterStatus(
    nim: string,
    semesterCode: string,
  ): Promise<StudentSemesterStatusRecord> {
    if (this.usePg()) {
      const status = await this.pgRepo!.getStudentSemesterStatus(nim, semesterCode);
      if (status) return status;
    }
    const profile = await this.getProfileDetail(nim);
    return {
      semesterCode,
      status: profile.status,
      ips: 0,
      ipk: 0,
      semesterSks: 0,
      cumulativeSks: 0,
      maxAllowedSks: 24,
    };
  }

  private async getKrsForSemester(
    nim: string,
    semesterCode: string,
  ): Promise<{ krs: KrsRecord | null; latestKrs: KrsRecord | null }> {
    const latest = await this.krsService.getKrs(nim);
    if (latest && latest.semesterCode === semesterCode) {
      return { krs: latest, latestKrs: latest };
    }
    return { krs: null, latestKrs: latest };
  }

  async getOverview(nim: string, semesterCode?: string) {
    const profile = await this.getProfileDetail(nim);
    const semester = await this.resolveSemester(nim, semesterCode);
    const [status, krsInfo, clearance, billing, khs] = await Promise.all([
      this.getSemesterStatus(nim, semester.code),
      this.getKrsForSemester(nim, semester.code),
      this.keuanganClient.checkSemesterClearanceSafe(nim, semester.code),
      this.keuanganClient.listStudentBilling(nim),
      this.gradingService.getKhs(nim, semester.code).catch(() => null),
    ]);

    const allClasses = await this.krsService.listClasses();
    const schedule = (krsInfo.krs?.classIds ?? [])
      .map((id) => allClasses.find((c) => c.id === id))
      .filter((c): c is ClassOffering => Boolean(c))
      .sort(sortBySchedule);

    const invoices = billing.invoices as Array<{ amount?: number; status?: string }>;
    const paidInvoices = invoices.filter((i) => i.status === 'PAID');
    const unpaidInvoices = invoices.filter((i) => i.status !== 'PAID');

    return {
      profile,
      semester,
      semesterStatus: status,
      krs: krsInfo.krs,
      clearance,
      khs,
      schedule,
      billingSummary: {
        keuanganAvailable: billing.keuanganAvailable,
        totalInvoices: invoices.length,
        paidCount: paidInvoices.length,
        unpaidCount: unpaidInvoices.length,
        totalAmount: invoices.reduce((acc, i) => acc + Number(i.amount ?? 0), 0),
        paidAmount: paidInvoices.reduce((acc, i) => acc + Number(i.amount ?? 0), 0),
        unpaidAmount: unpaidInvoices.reduce((acc, i) => acc + Number(i.amount ?? 0), 0),
      },
      semesters: await this.listSemestersFor(nim),
    };
  }

  async getKrsBundle(nim: string, semesterCode?: string) {
    const profile = await this.getProfileDetail(nim);
    const semester = await this.resolveSemester(nim, semesterCode);
    const [status, krsInfo, clearance] = await Promise.all([
      this.getSemesterStatus(nim, semester.code),
      this.getKrsForSemester(nim, semester.code),
      this.keuanganClient.checkSemesterClearanceSafe(nim, semester.code),
    ]);
    const allClasses = await this.krsService.listClasses();
    const offeredRaw = allClasses.filter(
      (c) =>
        c.semesterCode === semester.code && c.studyProgramId === profile.studyProgramKey,
    );
    const prerequisiteMap: Record<string, Array<{ prerequisiteCode: string; prerequisiteName: string; minGradePoint: number; met: boolean; latestGradePoint: number | null }>> = this.usePg()
      ? await this.pgRepo!.getPrerequisiteStatus(nim, offeredRaw.map((c) => c.courseCode)).catch(() => ({}))
      : {};
    const offered = offeredRaw.map((c) => ({
      ...c,
      selected: krsInfo.krs?.classIds.includes(c.id) ?? false,
      quotaLeft: Math.max(0, c.capacity - c.enrolledCount),
      prerequisites: prerequisiteMap[c.courseCode.toUpperCase()] ?? [],
    }));

    return {
      profile,
      semester,
      krsOpen: this.isKrsOpen(semester, Boolean(krsInfo.krs)),
      maxAllowedSks: status.maxAllowedSks,
      semesterStatus: status,
      clearance,
      currentKrs: krsInfo.krs,
      latestKrs: krsInfo.latestKrs,
      offeredClasses: offered,
      totalSelectedSks: krsInfo.krs?.totalSks ?? 0,
      semesters: await this.listSemestersFor(nim),
    };
  }

  /** Lembar KRS resmi: kop kampus, identitas, daftar kelas, dan ruang tanda tangan. */
  async getKrsSheet(nim: string, semesterCode?: string) {
    const profile = await this.getProfileDetail(nim);
    const semester = await this.resolveSemester(nim, semesterCode);
    const { krs } = await this.getKrsForSemester(nim, semester.code);
    if (!krs) {
      throw new BadRequestException(
        `Belum ada KRS untuk semester ${semester.code} (${semester.name}). Isi KRS terlebih dahulu sebelum mencetak.`,
      );
    }
    const status = await this.getSemesterStatus(nim, semester.code);
    const allClasses = await this.krsService.listClasses();
    const courses = krs.classIds
      .map((id) => allClasses.find((c) => c.id === id))
      .filter((c): c is ClassOffering => Boolean(c))
      .sort(sortBySchedule)
      .map((c) => ({
        courseCode: c.courseCode,
        courseName: c.courseName,
        sks: c.sks,
        className: c.className ?? null,
        dayOfWeek: c.dayOfWeek ?? null,
        startTime: c.startTime ?? null,
        endTime: c.endTime ?? null,
        room: c.room ?? null,
        lecturerName: c.lecturerName ?? null,
        lecturerNidn: c.lecturerNidn ?? null,
      }));
    const totalSks = courses.reduce((acc, c) => acc + c.sks, 0);

    const semesterTypeLabel =
      semester.type === 'GANJIL' ? 'Ganjil' : semester.type === 'GENAP' ? 'Genap' : 'Antara';
    const academicYearLabel =
      semester.academicYearLabel ??
      semester.name.replace(/\s+(GANJIL|GENAP|ANTARA)\s*$/i, '').trim();
    const semesters = await this.listSemestersFor(nim);
    const ascending = [...semesters].sort((a, b) => a.code.localeCompare(b.code));
    const admissionIndex = ascending.findIndex((s) => s.code === profile.admissionSemesterCode);
    const targetIndex = ascending.findIndex((s) => s.code === semester.code);
    const semesterNumber =
      admissionIndex >= 0 && targetIndex >= admissionIndex ? targetIndex - admissionIndex + 1 : null;
    let institution: { name: string; address: string | null } | null = null;
    if (this.usePg()) {
      institution = await this.pgRepo!.getInstitutionSummary().catch(() => null);
    }

    return {
      profile,
      semester,
      krs,
      courses,
      totalSks,
      maxAllowedSks: status.maxAllowedSks,
      institution,
      facultyName: profile.facultyName ?? null,
      programHeadName: profile.programHeadName ?? null,
      academicYearLabel,
      semesterTypeLabel,
      semesterNumber,
      printedAtIso: new Date().toISOString(),
    };
  }

  async submitKrsForStudent(nim: string, semesterCode: string, classIds: string[]) {
    if (!Array.isArray(classIds) || classIds.length === 0) {
      throw new BadRequestException('Pilih minimal satu mata kuliah untuk KRS.');
    }
    const profile = await this.getProfileDetail(nim);
    const semester = await this.resolveSemester(nim, semesterCode);
    const existing = await this.krsService.getKrs(nim);
    const hasExistingThisSemester = Boolean(existing && existing.semesterCode === semester.code);
    if (!this.isKrsOpen(semester, hasExistingThisSemester)) {
      throw new BadRequestException(
        hasExistingThisSemester
          ? `Masa revisi KRS semester ${semester.code} (${semester.name}) sudah ditutup. Hubungi BAAK bila perlu perubahan.`
          : `Masa pengisian KRS semester ${semester.code} (${semester.name}) sudah ditutup atau belum dibuka. Hubungi BAUK/BAAK bila ada dispensasi.`,
      );
    }
    if (existing && existing.semesterCode === semester.code) {
      if (existing.approvalStatus === 'DISETUJUI_PA') {
        throw new ForbiddenException(
          'KRS semester ini sudah disetujui dosen PA/Kaprodi dan tidak bisa diubah lagi.',
        );
      }
      if (sameClassSet(existing.classIds, classIds)) {
        return existing;
      }
    }

    const status = await this.getSemesterStatus(nim, semester.code);
    const allClasses = await this.krsService.listClasses();
    const chosen = classIds
      .map((id) => allClasses.find((c) => c.id === id))
      .filter((c): c is ClassOffering => Boolean(c));
    const totalSks = chosen.reduce((acc, c) => acc + c.sks, 0);
    if (totalSks > status.maxAllowedSks) {
      throw new BadRequestException(
        `Total SKS yang dipilih ${totalSks} melebihi batas izin semester ini ${status.maxAllowedSks} SKS (berdasarkan IPS/IPK sebelumnya). Kurangi mata kuliah yang dipilih.`,
      );
    }

    return this.krsService.submitKrs(nim, profile.studyProgramKey, semester.code, classIds);
  }

  async getSchedule(nim: string, semesterCode?: string) {
    const profile = await this.getProfileDetail(nim);
    const semester = await this.resolveSemester(nim, semesterCode);
    const { krs } = await this.getKrsForSemester(nim, semester.code);
    const allClasses = await this.krsService.listClasses();
    const schedule = (krs?.classIds ?? [])
      .map((id) => allClasses.find((c) => c.id === id))
      .filter((c): c is ClassOffering => Boolean(c))
      .sort(sortBySchedule);

    const sessionsByClass = [];
    for (const cls of schedule) {
      const sessions = await this.attendanceService.listSessions(cls.id).catch(() => []);
      sessionsByClass.push({
        classId: cls.id,
        courseCode: cls.courseCode,
        courseName: cls.courseName,
        sessions: sessions.map((s) => ({
          sessionNumber: s.sessionNumber,
          sessionDate: s.sessionDate,
          topic: s.topic,
          myStatus: s.attendances.find((a) => a.nim === nim)?.status ?? null,
        })),
      });
    }

    return { profile, semester, krs, schedule, sessionsByClass };
  }

  async getGrades(nim: string, semesterCode?: string) {
    await this.getProfileDetail(nim);
    const semester = await this.resolveSemester(nim, semesterCode);
    const khs = await this.gradingService.getKhs(nim, semester.code);
    return { semester, khs, semesters: await this.listSemestersFor(nim) };
  }

  async getAttendance(nim: string, semesterCode?: string) {
    const profile = await this.getProfileDetail(nim);
    const semester = await this.resolveSemester(nim, semesterCode);
    const { krs } = await this.getKrsForSemester(nim, semester.code);
    const allClasses = await this.krsService.listClasses();

    const perClass = [];
    for (const classId of krs?.classIds ?? []) {
      const cls = allClasses.find((c) => c.id === classId);
      const sessions = await this.attendanceService.listSessions(classId).catch(() => []);
      const details = sessions.map((s) => ({
        sessionNumber: s.sessionNumber,
        sessionDate: s.sessionDate,
        topic: s.topic,
        myStatus:
          (s.attendances.find((a) => a.nim === nim)?.status as AttendanceStatus | undefined) ??
          'ALPHA',
      }));
      const stats = calculateAttendancePercentage(details.map((d) => d.myStatus));
      const counts: Record<string, number> = { HADIR: 0, IZIN: 0, SAKIT: 0, ALPHA: 0 };
      for (const d of details) counts[d.myStatus] = (counts[d.myStatus] ?? 0) + 1;
      perClass.push({
        classId,
        courseCode: cls?.courseCode ?? classId,
        courseName: cls?.courseName ?? classId,
        sks: cls?.sks ?? 0,
        dayOfWeek: cls?.dayOfWeek ?? null,
        startTime: cls?.startTime ?? null,
        endTime: cls?.endTime ?? null,
        room: cls?.room ?? null,
        ...stats,
        counts,
        sessions: details,
      });
    }

    return { profile, semester, krs, perClass };
  }

  async getBilling(nim: string) {
    await this.getProfileDetail(nim);
    const billing = await this.keuanganClient.listStudentBilling(nim);
    const invoices = billing.invoices as Array<{ semesterCode?: string }>;
    const tuitionBills = billing.tuitionBills as Array<{ semesterCode?: string }>;
    const semesterCodes = Array.from(
      new Set(
        [...invoices, ...tuitionBills]
          .map((x) => x.semesterCode)
          .filter((c): c is string => Boolean(c)),
      ),
    ).sort();
    const clearances = [];
    for (const code of semesterCodes) {
      clearances.push(await this.keuanganClient.checkSemesterClearanceSafe(nim, code));
    }
    return { ...billing, clearances };
  }

  async getProfileFull(nim: string) {
    const profile = await this.getProfileDetail(nim);
    let history: StudentSemesterStatusRecord[] = [];
    if (this.usePg()) {
      history = await this.pgRepo!.listStudentSemesterHistory(nim);
    }
    const semesters = await this.listSemestersFor(nim);
    const activeSemester = semesters.find((s) => s.isActive) ?? semesters[0];
    return {
      profile,
      semesterHistory: history,
      semesters,
      activeSemesterCode: activeSemester?.code ?? profile.admissionSemesterCode,
    };
  }
}
