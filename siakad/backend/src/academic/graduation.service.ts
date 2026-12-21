import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { SlimsAdapter, SlimsClearanceResult } from '../adapters/slims.adapter';
import { HrisRestClient } from '../integrations/hris-rest.client';
import { KeuanganRestClient } from '../integrations/keuangan-rest.client';
import {
  AcademicLifecyclePgRepository,
  GraduationRecord,
} from './academic-lifecycle.pg.repository';
import { GradingService } from './grading.service';

export interface ProcessYudisiumDto {
  nim: string;
  semesterCode: string;
  yudisiumDecreeNumber: string;
  yudisiumDate?: string;
  approverEmployeeId: string;
  minTotalSks?: number;
}

@Injectable()
export class GraduationService {
  private readonly memoryGraduations = new Map<string, GraduationRecord>();

  constructor(
    private readonly slimsAdapter: SlimsAdapter,
    private readonly keuanganRestClient: KeuanganRestClient,
    private readonly hrisRestClient: HrisRestClient,
    private readonly gradingService: GradingService,
    @Optional() private readonly pgRepo?: AcademicLifecyclePgRepository,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  async checkSlimsClearance(
    nim: string,
    purpose: SlimsClearanceResult['purpose'] = 'YUDISIUM',
  ): Promise<SlimsClearanceResult> {
    const result = await this.slimsAdapter.checkClearance(nim, purpose);
    if (this.usePg()) {
      await this.pgRepo!.saveSlimsCheck(result);
    }
    return result;
  }

  async listGraduations(): Promise<GraduationRecord[]> {
    if (this.usePg()) {
      return this.pgRepo!.listGraduations();
    }
    return Array.from(this.memoryGraduations.values());
  }

  async processYudisium(dto: ProcessYudisiumDto): Promise<GraduationRecord> {
    if (!dto.yudisiumDecreeNumber?.trim()) {
      throw new BadRequestException('Nomor SK Yudisium wajib diisi');
    }

    const minTotalSks = Math.max(1, dto.minTotalSks ?? Number(process.env.MIN_GRADUATION_SKS ?? 144));
    const yudisiumDate = dto.yudisiumDate ?? new Date().toISOString().slice(0, 10);

    await this.hrisRestClient.verifyEmployeeRole(
      dto.approverEmployeeId,
      ['KAPRODI', 'DEKAN', 'REKTORAT', 'ADMIN_AKADEMIK'],
    );

    const slims = await this.checkSlimsClearance(dto.nim, 'YUDISIUM');
    if (!slims.isCleared) {
      throw new ForbiddenException(
        `Yudisium ditolak SLiMS: NIM ${dto.nim} masih memiliki ${slims.unreturnedBooksCount} pinjaman buku dan denda Rp ${slims.unpaidFinesAmount.toLocaleString('id-ID')}`,
      );
    }

    const finance = await this.keuanganRestClient.checkSemesterClearance(
      dto.nim,
      dto.semesterCode,
    );
    if (!finance.isCleared) {
      throw new ForbiddenException(
        `Yudisium ditolak Keuangan (${finance.reason}): NIM ${dto.nim} belum bebas tunggakan semester ${dto.semesterCode}`,
      );
    }

    if (this.usePg()) {
      return this.pgRepo!.recordGraduation({
        nim: dto.nim,
        semesterCode: dto.semesterCode,
        yudisiumDecreeNumber: dto.yudisiumDecreeNumber.trim(),
        yudisiumDate,
        minTotalSks,
        isSlimsCleared: slims.isCleared,
        isFinanceCleared: finance.isCleared,
      });
    }

    const khs = await this.gradingService.getKhs(dto.nim, dto.semesterCode);
    if (khs.items.length === 0) {
      throw new NotFoundException(`Belum ada riwayat nilai untuk NIM ${dto.nim}`);
    }
    if (khs.items.some((i) => !i.isGradeLocked)) {
      throw new BadRequestException('Masih terdapat nilai mata kuliah yang belum dikunci');
    }
    if (khs.cumulativeSks < minTotalSks) {
      throw new BadRequestException(
        `SKS kumulatif (${khs.cumulativeSks}) belum memenuhi syarat minimal yudisium (${minTotalSks} SKS)`,
      );
    }
    if (khs.ipk < 2.0) {
      throw new BadRequestException(`IPK (${khs.ipk}) belum memenuhi batas minimal kelulusan (2.00)`);
    }

    const record: GraduationRecord = {
      id: `mem-grad-${dto.nim}`,
      nim: dto.nim,
      fullName: khs.fullName,
      studyProgramName: khs.studyProgramName,
      yudisiumDecreeNumber: dto.yudisiumDecreeNumber.trim(),
      yudisiumDate,
      finalIpk: khs.ipk,
      totalSks: khs.cumulativeSks,
      pisnNumber: `PISN-${yudisiumDate.slice(0, 4)}-${dto.nim}`,
      isSlimsCleared: true,
      isFinanceCleared: true,
      studentStatus: 'LULUS',
    };
    this.memoryGraduations.set(dto.nim, record);
    return record;
  }
}
