import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { SsoCaller } from '../siakad.types';
import { SiakadPgRepository } from '../siakad.pg.repository';
import {
  AcademicSettingsRecord,
  ClassOfferingsPgRepository,
} from './class-offerings.pg.repository';

export interface ClassOfferingInput {
  semesterCode?: string;
  studyProgramId?: string;
  courseId?: string | null;
  courseCode?: string;
  courseName?: string;
  sks?: number;
  className?: string;
  lecturerExternalEmployeeId?: string;
  capacity?: number;
  externalCode?: string | null;
  dayOfWeek?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  room?: string | null;
  notes?: string | null;
}

@Injectable()
export class ClassOfferingsService {
  constructor(
    private readonly hrisRestClient: HrisRestClient,
    @Optional() private readonly repo?: ClassOfferingsPgRepository,
    @Optional() private readonly siakadRepo?: SiakadPgRepository,
  ) {}

  private requireRepo(): ClassOfferingsPgRepository {
    if (!this.repo?.isEnabled()) {
      throw new BadRequestException('Database SIAKAD belum aktif untuk penawaran kelas');
    }
    return this.repo;
  }

  private normalize(value: string | null | undefined): string | null {
    const trimmed = (value ?? '').trim();
    return trimmed === '' ? null : trimmed;
  }

  private async prepare(input: ClassOfferingInput) {
    const semesterCode = input.semesterCode?.trim();
    const studyProgramId = input.studyProgramId?.trim();
    const className = input.className?.trim();
    const lecturerExternalEmployeeId = input.lecturerExternalEmployeeId?.trim();
    if (!semesterCode || !studyProgramId || !className || !lecturerExternalEmployeeId) {
      throw new BadRequestException('Semester, prodi, nama kelas, dan dosen pengampu wajib diisi');
    }

    const dayOfWeek = this.normalize(input.dayOfWeek)?.toUpperCase() ?? null;
    const startTime = this.normalize(input.startTime);
    const endTime = this.normalize(input.endTime);
    const hasSchedule = Boolean(dayOfWeek || startTime || endTime);
    const fullSchedule = Boolean(dayOfWeek && startTime && endTime);
    if (hasSchedule && !fullSchedule) {
      throw new BadRequestException('Jadwal kelas harus lengkap: hari, jam mulai, dan jam selesai sekaligus, atau kosongkan ketiganya');
    }
    if (fullSchedule && endTime! <= startTime!) {
      throw new BadRequestException('Jam selesai harus setelah jam mulai');
    }

    const capacity = Number(input.capacity ?? 40);
    if (!Number.isInteger(capacity) || capacity < 1) {
      throw new BadRequestException('Kapasitas kelas harus bilangan bulat minimal 1');
    }

    let courseCode = input.courseCode?.trim().toUpperCase() ?? '';
    let courseName = input.courseName?.trim() ?? '';
    let sks = Number(input.sks);

    if (input.courseId) {
      const course = await this.requireRepo().resolveCourse(input.courseId);
      if (!course.is_active) {
        throw new BadRequestException('Mata kuliah kurikulum tersebut sedang nonaktif');
      }
      courseCode = course.code.toUpperCase();
      courseName = course.name;
      const total = Number(course.total_sks);
      if (!Number.isInteger(total)) {
        throw new BadRequestException(
          `Total SKS mata kuliah ${course.code} adalah ${total} (pecahan). Penawaran kelas saat ini hanya mendukung SKS bilangan bulat.`,
        );
      }
      sks = total;
    }

    if (!courseCode || !courseName) {
      throw new BadRequestException('Kode dan nama mata kuliah wajib diisi (atau pilih dari kurikulum)');
    }
    if (!Number.isInteger(sks) || sks < 1) {
      throw new BadRequestException('SKS mata kuliah harus bilangan bulat minimal 1');
    }

    // Dosen pengampu harus pegawai aktif SIMPEG dengan jabatan DOSEN/KAPRODI
    // pada prodi ini (atau cakupan universitas).
    await this.hrisRestClient.verifyEmployeeRole(
      lecturerExternalEmployeeId,
      ['DOSEN', 'KAPRODI'],
      studyProgramId,
    );

    return {
      semesterCode,
      studyProgramId,
      courseId: input.courseId ?? null,
      courseCode,
      courseName,
      sks,
      className,
      lecturerExternalEmployeeId,
      capacity,
      externalCode: this.normalize(input.externalCode),
      dayOfWeek,
      startTime,
      endTime,
      room: this.normalize(input.room),
      notes: this.normalize(input.notes),
    };
  }

  /** Daftar dosen aktif dari SIMPEG; nama/NIDN ikut disimpan ke cache lokal SIAKAD. */
  async listLecturers() {
    const lecturers = await this.hrisRestClient.listLecturers();
    if (this.siakadRepo?.isEnabled()) {
      for (const lecturer of lecturers) {
        const profile = this.hrisRestClient.getCachedProfile(lecturer.employeeId);
        if (profile) {
          await this.siakadRepo.saveHrisEmployeeCache(profile).catch(() => undefined);
        }
      }
    }
    return lecturers;
  }

  /**
   * Jadwal kelas hanya boleh dibuat/diubah Admin Akademik atau
   * Kaprodi/Sekretaris Prodi dari prodi kelas itu (jabatan menurut SIMPEG).
   */
  private async assertCanSchedule(caller: SsoCaller | undefined, studyProgramId?: string) {
    const programKey = studyProgramId?.trim();
    if (!programKey) return;
    await this.hrisRestClient.assertCanManageProgram(
      caller,
      programKey,
      'membuat atau mengubah jadwal kelas prodi ini',
    );
  }

  async create(input: ClassOfferingInput, caller?: SsoCaller) {
    await this.assertCanSchedule(caller, input.studyProgramId);
    const prepared = await this.prepare(input);
    return this.requireRepo().create(prepared);
  }

  async update(key: string, input: ClassOfferingInput, caller?: SsoCaller) {
    await this.assertCanSchedule(caller, input.studyProgramId);
    const prepared = await this.prepare(input);
    return this.requireRepo().update(key, prepared);
  }

  async deactivate(key: string, caller?: SsoCaller) {
    const existing = await this.requireRepo().findRecordByKey(key);
    if (existing) {
      await this.assertCanSchedule(caller, existing.studyProgramId);
    }
    return this.requireRepo().deactivate(key);
  }

  getSettings(): Promise<AcademicSettingsRecord> {
    return this.requireRepo().getSettings();
  }

  async updateSettings(input: Partial<AcademicSettingsRecord>, caller?: SsoCaller) {
    await this.hrisRestClient.assertCampusAcademic(caller, 'mengubah setelan akademik');
    return this.requireRepo().updateSettings(input);
  }
}
