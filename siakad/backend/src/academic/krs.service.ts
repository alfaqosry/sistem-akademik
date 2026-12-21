import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { LmsAdapter, LmsEnrollmentResult } from '../adapters/lms.adapter';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { KeuanganRestClient } from '../integrations/keuangan-rest.client';
import { SiakadPgRepository } from '../siakad.pg.repository';
import { findDuplicateCourseCodes, findScheduleConflicts } from './academic-rules';
import { AcademicLifecyclePgRepository } from './academic-lifecycle.pg.repository';
import { SsoCaller } from '../siakad.types';

export interface ClassOffering {
  id: string;
  courseId?: string | null;
  semesterCode: string;
  studyProgramId: string;
  courseCode: string;
  courseName: string;
  sks: number;
  lecturerEmployeeId: string;
  lecturerName?: string | null;
  lecturerNidn?: string | null;
  capacity: number;
  enrolledCount: number;
  className?: string;
  dayOfWeek?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  room?: string | null;
}

export interface KrsRecord {
  nim: string;
  studyProgramId: string;
  semesterCode: string;
  classIds: string[];
  totalSks: number;
  approvalStatus: 'DIAJUKAN' | 'DISETUJUI_PA';
  approvedByPosition?: string;
  lmsEnrollments: LmsEnrollmentResult[];
}

@Injectable()
export class KrsService {
  private readonly classes: ClassOffering[] = [
    {
      id: 'cls-if101-a',
      semesterCode: '20261',
      studyProgramId: 'prodi-ti',
      courseCode: 'IF101',
      courseName: 'Algoritma dan Pemrograman',
      sks: 3,
      lecturerEmployeeId: 'emp-budi-001',
      lecturerName: 'Dr. Budi Santoso, M.Kom.',
      lecturerNidn: '0401018501',
      capacity: 40,
      enrolledCount: 0,
      className: 'TI-A',
      dayOfWeek: 'SENIN',
      startTime: '08:00',
      endTime: '10:30',
      room: 'Ruang 3.01',
    },
    {
      id: 'cls-if102-a',
      semesterCode: '20261',
      studyProgramId: 'prodi-ti',
      courseCode: 'IF102',
      courseName: 'Basis Data',
      sks: 3,
      lecturerEmployeeId: 'emp-budi-001',
      lecturerName: 'Dr. Budi Santoso, M.Kom.',
      lecturerNidn: '0401018501',
      capacity: 40,
      enrolledCount: 0,
      className: 'TI-A',
      dayOfWeek: 'RABU',
      startTime: '08:00',
      endTime: '10:30',
      room: 'Ruang 3.02',
    },
  ];

  private readonly krsStore = new Map<string, KrsRecord>();

  constructor(
    private readonly keuanganRestClient: KeuanganRestClient,
    private readonly lmsAdapter: LmsAdapter,
    private readonly hrisRestClient: HrisRestClient,
    @Optional() private readonly pgRepo?: SiakadPgRepository,
    @Optional() private readonly lifecycleRepo?: AcademicLifecyclePgRepository,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  async listClasses(semesterCode?: string, programId?: string): Promise<ClassOffering[]> {
    let all: ClassOffering[];
    if (this.usePg()) {
      all = await this.pgRepo!.listClasses();
    } else {
      all = this.classes;
    }
    return all.filter(
      (c) =>
        (!semesterCode || c.semesterCode === semesterCode) &&
        (!programId || c.studyProgramId === programId),
    );
  }

  async getKrs(nim: string): Promise<KrsRecord | null> {
    if (this.usePg()) {
      return this.pgRepo!.getKrs(nim);
    }
    return this.krsStore.get(nim) ?? null;
  }

  async submitKrs(
    nim: string,
    studyProgramId: string,
    semesterCode: string,
    classIds: string[],
  ): Promise<KrsRecord> {
    const clearance = await this.keuanganRestClient.checkSemesterClearance(
      nim,
      semesterCode,
    );
    if (this.usePg()) {
      await this.pgRepo!.saveFinanceClearanceCache(
        nim,
        semesterCode,
        clearance.isCleared,
        clearance.reason,
      );
    }

    if (!clearance.isCleared) {
      throw new ForbiddenException(
        `KRS terkunci (${clearance.reason}): tagihan UKT semester ${semesterCode} untuk NIM ${nim} belum lunas/dispensasi`,
      );
    }

    if (this.usePg()) {
      return this.pgRepo!.submitKrsFase2(
        nim,
        studyProgramId,
        semesterCode,
        classIds,
      );
    }

    const selectedClasses = classIds.map((id) => {
      const cls = this.classes.find((c) => c.id === id);
      if (!cls) {
        throw new NotFoundException(`Kelas ${id} tidak ditemukan`);
      }
      if (cls.enrolledCount >= cls.capacity) {
        throw new BadRequestException(`Kuota kelas ${cls.courseCode} sudah penuh`);
      }
      return cls;
    });

    const dupes = findDuplicateCourseCodes(selectedClasses);
    if (dupes.length > 0) {
      throw new BadRequestException(`Mata kuliah ${dupes.join(', ')} diambil dua kali dalam satu KRS`);
    }
    const conflicts = findScheduleConflicts(selectedClasses);
    if (conflicts.length > 0) {
      const [a, b] = conflicts[0];
      throw new BadRequestException(`Jadwal bentrok antara ${a.courseCode} dan ${b.courseCode}`);
    }

    const totalSks = selectedClasses.reduce((sum, c) => sum + c.sks, 0);
    if (totalSks > 24) {
      throw new BadRequestException('Batas maksimal pengambilan SKS per semester adalah 24 SKS');
    }

    for (const cls of selectedClasses) {
      cls.enrolledCount += 1;
    }

    const record: KrsRecord = {
      nim,
      studyProgramId,
      semesterCode,
      classIds,
      totalSks,
      approvalStatus: 'DIAJUKAN',
      lmsEnrollments: [],
    };
    this.krsStore.set(nim, record);
    return record;
  }

  async approveKrsWithHrisCheck(
    nim: string,
    approverEmployeeId: string,
    caller?: SsoCaller,
  ): Promise<KrsRecord> {
    if (caller?.employeeId && approverEmployeeId !== caller.employeeId) {
      throw new ForbiddenException('Akses ditolak: persetujuan KRS hanya boleh dilakukan atas nama pegawai yang login.');
    }
    await this.hrisRestClient.assertActiveRole(caller, ['DOSEN', 'PRODI'], 'menyetujui KRS');
    const record = await this.getKrs(nim);
    if (!record) {
      throw new NotFoundException(`Pengajuan KRS untuk NIM ${nim} belum ada`);
    }

    const { profile, positionLabel } = await this.hrisRestClient.verifyEmployeeRole(
      approverEmployeeId,
      ['KAPRODI', 'DOSEN'],
      record.studyProgramId,
    );
    if (this.usePg()) {
      await this.pgRepo!.saveHrisEmployeeCache(profile);
    }

    const availableClasses = await this.listClasses();
    const lmsEnrollments: LmsEnrollmentResult[] = [];
    for (const classId of record.classIds) {
      const cls = availableClasses.find((c) => c.id === classId);
      if (cls) {
        lmsEnrollments.push(
          await this.lmsAdapter.enrollStudentToClass(cls.id, cls.courseCode, nim),
        );
      }
    }

    if (this.usePg()) {
      const updated = await this.pgRepo!.markKrsApproved(
        nim,
        record.semesterCode,
        positionLabel,
        lmsEnrollments,
        record.classIds,
      );
      if (this.lifecycleRepo?.isEnabled()) {
        await this.lifecycleRepo.queueKrsCheckpoint1(nim, record.semesterCode);
      }
      return updated;
    }

    record.approvalStatus = 'DISETUJUI_PA';
    record.approvedByPosition = positionLabel;
    record.lmsEnrollments = lmsEnrollments;
    return record;
  }
}
