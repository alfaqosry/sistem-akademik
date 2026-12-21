import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { MinioStorageAdapter } from '../adapters/minio-storage.adapter';
import { HrisPgRepository } from './hris.pg.repository';
import {
  AssignPositionDto,
  AutoGenerateOrgStructureDto,
  AutoGenerateOrgStructureResult,
  CreateEmployeeDto,
  DocVerificationStatus,
  EmployeeCompensationDto,
  EmployeeDocumentDto,
  EmployeeMultiRoleProfile,
  EmploymentStatus,
  GeneratePayrollDto,
  OrgUnitDto,
  PayrollSlipDto,
  PayrollSlipStatus,
  PayrollSourceDto,
  PositionAllowanceTariffDto,
  PositionMasterDto,
  ScopedRoleClaim,
  TeachingRealizationDto,
  UpdateAssignmentSalaryDto,
  UpdateAssignmentTupoksiDto,
  UpdateEmployeeProfileDto,
  UploadEmployeeDocumentDto,
  UpsertEmployeeCompensationDto,
  UpsertOrgUnitDto,
  UpsertPositionAllowanceTariffDto,
  UpsertPositionMasterDto,
} from './hris.types';
import {
  buildAutoCompensationInput,
  buildSkSalaryBreakdown,
  effectiveAssignmentAmounts,
  computeCompensationTotals,
  computeSlipBreakdown,
  formatSlipNumber,
} from './hris.payroll.helper';

interface StoredAssignment extends ScopedRoleClaim {
  assignmentId: string;
  startDate: string;
  endDate: string | null;
  isActive: boolean;
}

interface StoredEmployee {
  employeeId: string;
  fullNameWithTitles: string;
  nidnOrNip: string;
  nip?: string | null;
  nik?: string | null;
  nuptk?: string | null;
  npwp?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  placeOfBirth?: string | null;
  dateOfBirth?: string | null;
  gender?: 'L' | 'P' | null;
  religion?: string | null;
  maritalStatus?: string | null;
  address?: string | null;
  employeeKind: 'DOSEN' | 'TENDIK';
  employmentType?: string | null;
  academicRank?: string | null;
  golonganPangkat?: string | null;
  highestEducation?: string | null;
  studyField?: string | null;
  serdosNumber?: string | null;
  bpjsKesehatan?: string | null;
  bpjsKetenagakerjaan?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountHolder?: string | null;
  photoDocumentId?: string | null;
  homebaseUnitCode: string | null;
  homebaseUnitName: string | null;
  employmentStatus: EmploymentStatus;
  assignments: StoredAssignment[];
}

interface StoredDocument extends EmployeeDocumentDto {
  contentBuffer?: Buffer;
}

@Injectable()
export class HrisService {
  private readonly employees = new Map<string, StoredEmployee>([
    [
      'emp-budi-001',
      {
        employeeId: 'emp-budi-001',
        fullNameWithTitles: 'Dr. Budi Santoso, M.Kom.',
        nidnOrNip: '0401018501',
        nip: '198501012015041001',
        nik: '3201010101850001',
        npwp: '09.254.294.3-424.000',
        email: 'budi.santoso@kampus.ac.id',
        phoneNumber: '081234567890',
        placeOfBirth: 'Bandung',
        dateOfBirth: '1985-01-01',
        gender: 'L',
        religion: 'Islam',
        maritalStatus: 'Menikah',
        address: 'Jl. Pendidikan No. 10, Bandung',
        employeeKind: 'DOSEN',
        employmentType: 'PNS',
        academicRank: 'Lektor',
        golonganPangkat: 'III/c',
        highestEducation: 'S3',
        studyField: 'Ilmu Komputer',
        serdosNumber: '1510401018501',
        bankName: 'BRI',
        bankAccountNumber: '001101009988501',
        bankAccountHolder: 'Budi Santoso',
        homebaseUnitCode: 'prodi-ti',
        homebaseUnitName: 'Program Studi Teknik Informatika',
        employmentStatus: 'AKTIF',
        assignments: [
          {
            assignmentId: 'assign-1',
            positionCode: 'JAB_DOSEN_TETAP',
            positionName: 'Dosen Tetap Prodi',
            roleCode: 'DOSEN',
            skNumber: 'SK/REK/010/2020',
            scopeType: 'PRODI',
            scopeUnitId: 'prodi-ti',
            scopeUnitName: 'Teknik Informatika',
            startDate: '2020-09-01',
            endDate: null,
            isActive: true,
            tupoksi: [
              'Melaksanakan pendidikan dan pengajaran sesuai RPS dan kalender akademik',
              'Melaksanakan penelitian dan publikasi ilmiah bereputasi',
            ],
            signerName: 'Prof. Dr. H. Ahmad Fauzi, M.Sc.',
            signerTitle: 'Rektor Universitas Nusantara',
            signerNip: '196805121993031002',
            isPrimarySalary: true,
            baseSalaryAmount: 5000000,
            allowanceAmount: 0,
          },
          {
            assignmentId: 'assign-2',
            positionCode: 'JAB_KAPRODI',
            positionName: 'Ketua Program Studi',
            roleCode: 'KAPRODI',
            skNumber: 'SK/REK/045/2026',
            scopeType: 'PRODI',
            scopeUnitId: 'prodi-ti',
            scopeUnitName: 'Teknik Informatika',
            startDate: '2026-01-01',
            endDate: '2030-01-01',
            isActive: true,
            tupoksi: [
              'Memimpin pengelolaan akademik, kurikulum, dan mutu Program Studi',
              'Memvalidasi KRS mahasiswa, penjadwalan dosen, serta pengawasan evaluasi studi',
              'Mengesahkan pengajuan ujian akhir dan yudisium tingkat Program Studi',
            ],
            signerName: 'Prof. Dr. H. Ahmad Fauzi, M.Sc.',
            signerTitle: 'Rektor Universitas Nusantara',
            signerNip: '196805121993031002',
            isPrimarySalary: false,
            baseSalaryAmount: null,
            allowanceAmount: 2750000,
          },
        ],
      },
    ],
  ]);

  private readonly orgUnits: OrgUnitDto[] = [
    { id: 'unit-univ', code: 'UNIV', name: 'Universitas Nusantara', unitType: 'UNIVERSITAS', parentId: null, parentCode: null, parentName: null, description: 'Institusi induk penyelenggara pendidikan tinggi', sortOrder: 1, isActive: true },
    { id: 'unit-rek', code: 'REK', name: 'Rektorat & Pimpinan Universitas', unitType: 'REKTORAT', parentId: 'unit-univ', parentCode: 'UNIV', parentName: 'Universitas Nusantara', description: 'Kantor Rektor dan Wakil Rektor I, II, dan III', sortOrder: 10, isActive: true },
    { id: 'unit-baak', code: 'BAAK', name: 'Biro Administrasi Akademik & Kemahasiswaan (BAAK)', unitType: 'BIRO', parentId: 'unit-univ', parentCode: 'UNIV', parentName: 'Universitas Nusantara', description: 'Pengelolaan administrasi akademik, registrasi, dan kemahasiswaan', sortOrder: 20, isActive: true },
    { id: 'unit-bag-akd', code: 'BAG-AKD', name: 'Bagian Administrasi Akademik & Registrasi', unitType: 'BAGIAN', parentId: 'unit-baak', parentCode: 'BAAK', parentName: 'Biro Administrasi Akademik & Kemahasiswaan (BAAK)', description: 'Koordinasi jadwal kuliah, KRS, KHS, dan kelulusan', sortOrder: 21, isActive: true },
    { id: 'unit-sub-reg', code: 'SUB-REG', name: 'Subbagian Registrasi, NIM & Pelaporan PDDikti', unitType: 'SUBBAGIAN', parentId: 'unit-bag-akd', parentCode: 'BAG-AKD', parentName: 'Bagian Administrasi Akademik & Registrasi', description: 'Pelayanan daftar ulang, penerbitan NIM, dan sinkronisasi Neo Feeder', sortOrder: 22, isActive: true },
    { id: 'unit-bauk', code: 'BAUK', name: 'Biro Administrasi Umum, SDM & Keuangan (BAUK)', unitType: 'BIRO', parentId: 'unit-univ', parentCode: 'UNIV', parentName: 'Universitas Nusantara', description: 'Pengelolaan kepegawaian, keuangan, dan sarana prasarana', sortOrder: 30, isActive: true },
    { id: 'unit-bag-sdm', code: 'BAG-SDM', name: 'Bagian Sumber Daya Manusia & Tata Usaha', unitType: 'BAGIAN', parentId: 'unit-bauk', parentCode: 'BAUK', parentName: 'Biro Administrasi Umum, SDM & Keuangan (BAUK)', description: 'Pengelolaan biodata pegawai, SK jabatan, BKD, dan persuratan', sortOrder: 31, isActive: true },
    { id: 'unit-lpm', code: 'LPM', name: 'Lembaga Penjaminan Mutu (LPM)', unitType: 'LEMBAGA', parentId: 'unit-univ', parentCode: 'UNIV', parentName: 'Universitas Nusantara', description: 'Audit mutu internal, SPMI, dan akreditasi BAN-PT / LAM', sortOrder: 40, isActive: true },
    { id: 'unit-upt-tik', code: 'UPT-TIK', name: 'UPT Teknologi Informasi & Pangkalan Data', unitType: 'UNIT', parentId: 'unit-univ', parentCode: 'UNIV', parentName: 'Universitas Nusantara', description: 'Pengelolaan sistem informasi kampus, jaringan, dan PDDikti', sortOrder: 50, isActive: true },
    { id: 'unit-ft', code: 'FT', name: 'Fakultas Teknik', unitType: 'FAKULTAS', parentId: 'unit-univ', parentCode: 'UNIV', parentName: 'Universitas Nusantara', description: 'Penyelenggara pendidikan tinggi tingkat fakultas bidang keteknikan', sortOrder: 60, isActive: true },
    { id: 'unit-ti', code: 'prodi-ti', name: 'Program Studi Teknik Informatika', unitType: 'PRODI', parentId: 'unit-ft', parentCode: 'FT', parentName: 'Fakultas Teknik', description: 'Program studi sarjana bidang rekayasa perangkat lunak dan sistem cerdas', sortOrder: 61, isActive: true },
    { id: 'unit-si', code: 'prodi-si', name: 'Program Studi Sistem Informasi', unitType: 'PRODI', parentId: 'unit-ft', parentCode: 'FT', parentName: 'Fakultas Teknik', description: 'Program studi sarjana bidang sistem informasi enterprise', sortOrder: 62, isActive: true },
  ];

  private readonly positions: PositionMasterDto[] = [
    {
      id: 'pos-rektor',
      code: 'JAB_REKTOR',
      name: 'Rektor',
      isStructural: true,
      bkdSksEquivalence: 12,
      category: 'PIMPINAN_UNIVERSITAS',
      defaultRoleCode: 'REKTORAT',
      defaultScopeType: 'UNIVERSITAS',
      parentPositionCode: null,
      sortOrder: 10,
      defaultTupoksi: [
        'Memimpin penyelenggaraan pendidikan, penelitian, dan pengabdian kepada masyarakat di tingkat Universitas',
        'Menetapkan kebijakan strategis serta menandatangani SK pengangkatan pejabat dan pegawai',
      ],
      authoritySummary: 'Otorisasi tertinggi Universitas dan penandatangan SK struktural',
    },
    {
      id: 'pos-warek1',
      code: 'JAB_WAREK_1',
      name: 'Wakil Rektor I (Bidang Akademik & Riset)',
      isStructural: true,
      bkdSksEquivalence: 10,
      category: 'PIMPINAN_UNIVERSITAS',
      defaultRoleCode: 'WAREK',
      defaultScopeType: 'UNIVERSITAS',
      parentPositionCode: 'JAB_REKTOR',
      sortOrder: 20,
      defaultTupoksi: [
        'Membantu Rektor memimpin perencanaan, pelaksanaan, dan evaluasi bidang akademik serta kurikulum',
        'Mengkoordinasikan Fakultas, Lembaga Penjaminan Mutu (LPM), LPPM, dan BAAK',
      ],
      authoritySummary: 'Koordinasi akademik lintas Fakultas, kurikulum, dan mutu pembelajaran',
    },
    {
      id: 'pos-warek2',
      code: 'JAB_WAREK_2',
      name: 'Wakil Rektor II (Bidang Administrasi Umum, SDM & Keuangan)',
      isStructural: true,
      bkdSksEquivalence: 10,
      category: 'PIMPINAN_UNIVERSITAS',
      defaultRoleCode: 'WAREK',
      defaultScopeType: 'UNIVERSITAS',
      parentPositionCode: 'JAB_REKTOR',
      sortOrder: 21,
      defaultTupoksi: [
        'Membantu Rektor mengelola anggaran, keuangan, SDM dosen/tendik, serta aset kampus',
      ],
      authoritySummary: 'Otorisasi kebijakan keuangan, kepegawaian SDM, dan aset universitas',
    },
    {
      id: 'pos-kabiro',
      code: 'JAB_KABIRO',
      name: 'Kepala Biro (Kabiro)',
      isStructural: true,
      bkdSksEquivalence: 0,
      category: 'BIRO_BAGIAN',
      defaultRoleCode: 'KABIRO',
      defaultScopeType: 'BIRO',
      parentPositionCode: 'JAB_WAREK_2',
      sortOrder: 30,
      defaultTupoksi: [
        'Memimpin dan mengkoordinasikan pelaksanaan tugas seluruh Bagian di lingkungan Biro',
        'Menyusun SOP layanan administratif dan membina Kepala Bagian',
      ],
      authoritySummary: 'Pimpinan unit administratif tingkat Biro (BAAK / BAUK)',
    },
    {
      id: 'pos-kabag',
      code: 'JAB_KABAG',
      name: 'Kepala Bagian (Kabag)',
      isStructural: true,
      bkdSksEquivalence: 0,
      category: 'BIRO_BAGIAN',
      defaultRoleCode: 'KABAG',
      defaultScopeType: 'BAGIAN',
      parentPositionCode: 'JAB_KABIRO',
      sortOrder: 35,
      defaultTupoksi: [
        'Memimpin operasional pada Bagian terkait dan mengkoordinasikan Kepala Subbagian',
      ],
      authoritySummary: 'Koordinasi operasional tingkat Bagian dan supervisi Kasubag',
    },
    {
      id: 'pos-kasubag',
      code: 'JAB_KASUBAG',
      name: 'Kepala Subbagian (Kasubag)',
      isStructural: true,
      bkdSksEquivalence: 0,
      category: 'BIRO_BAGIAN',
      defaultRoleCode: 'KASUBAG',
      defaultScopeType: 'SUBBAGIAN',
      parentPositionCode: 'JAB_KABAG',
      sortOrder: 38,
      defaultTupoksi: [
        'Melaksanakan layanan teknis administratif harian pada Subbagian dan membina staf pelaksana',
      ],
      authoritySummary: 'Eksekusi layanan teknis harian Subbagian',
    },
    {
      id: 'pos-dekan',
      code: 'JAB_DEKAN',
      name: 'Dekan Fakultas',
      isStructural: true,
      bkdSksEquivalence: 6,
      category: 'FAKULTAS_PRODI',
      defaultRoleCode: 'DEKAN',
      defaultScopeType: 'FAKULTAS',
      parentPositionCode: 'JAB_REKTOR',
      sortOrder: 40,
      defaultTupoksi: [
        'Memimpin penyelenggaraan tridarma tingkat Fakultas dan mengkoordinasikan Program Studi',
      ],
      authoritySummary: 'Otorisasi akademik tingkat Fakultas dan pengesahan yudisium',
    },
    {
      id: 'pos-2',
      code: 'JAB_KAPRODI',
      name: 'Ketua Program Studi (Kaprodi)',
      isStructural: true,
      bkdSksEquivalence: 4,
      category: 'FAKULTAS_PRODI',
      defaultRoleCode: 'KAPRODI',
      defaultScopeType: 'PRODI',
      parentPositionCode: 'JAB_DEKAN',
      sortOrder: 45,
      defaultTupoksi: [
        'Memimpin pengelolaan akademik, kurikulum, dan mutu Program Studi',
        'Memvalidasi KRS mahasiswa, penjadwalan dosen, serta pengawasan evaluasi studi',
      ],
      authoritySummary: 'Persetujuan KRS prodi dan pengesahan yudisium prodi',
    },
    {
      id: 'pos-sekprodi',
      code: 'JAB_SEKPRODI',
      name: 'Sekretaris Program Studi (Sekprodi)',
      isStructural: true,
      bkdSksEquivalence: 2,
      category: 'FAKULTAS_PRODI',
      defaultRoleCode: 'SEKPRODI',
      defaultScopeType: 'PRODI',
      parentPositionCode: 'JAB_KAPRODI',
      sortOrder: 48,
      defaultTupoksi: [
        'Membantu Kaprodi menyusun jadwal perkuliahan, distribusi beban mengajar dosen, dan administrasi akreditasi Prodi',
      ],
      authoritySummary: 'Administrasi operasional Prodi dan penyusunan jadwal perkuliahan',
    },
    {
      id: 'pos-3',
      code: 'JAB_KETUA_LPM',
      name: 'Ketua Lembaga Penjaminan Mutu (LPM)',
      isStructural: true,
      bkdSksEquivalence: 4,
      category: 'LEMBAGA_UNIT',
      defaultRoleCode: 'LPM',
      defaultScopeType: 'LEMBAGA',
      parentPositionCode: 'JAB_REKTOR',
      sortOrder: 50,
      defaultTupoksi: ['Menyusun standar mutu internal (SPMI) dan audit mutu akademik tahunan'],
      authoritySummary: 'Audit mutu internal dan pengendalian standar akademik',
    },
    {
      id: 'pos-kepala-unit',
      code: 'JAB_KEPALA_UNIT',
      name: 'Kepala Unit / Kepala UPT',
      isStructural: true,
      bkdSksEquivalence: 2,
      category: 'LEMBAGA_UNIT',
      defaultRoleCode: 'KEPALA_UNIT',
      defaultScopeType: 'UNIT',
      parentPositionCode: 'JAB_WAREK_2',
      sortOrder: 55,
      defaultTupoksi: ['Memimpin operasional unit pelaksana teknis (TIK, Perpustakaan, Lab, atau PMB)'],
      authoritySummary: 'Manajemen operasional Unit Pelaksana Teknis (UPT)',
    },
    {
      id: 'pos-4',
      code: 'JAB_TIM_PMB',
      name: 'Panitia PMB',
      isStructural: true,
      bkdSksEquivalence: 2,
      category: 'LEMBAGA_UNIT',
      defaultRoleCode: 'PMB',
      defaultScopeType: 'UNIT',
      parentPositionCode: 'JAB_WAREK_3',
      sortOrder: 58,
      defaultTupoksi: ['Melaksanakan verifikasi berkas pendaftar dan seleksi masuk mahasiswa baru'],
      authoritySummary: 'Seleksi dan verifikasi administrasi PMB',
    },
    {
      id: 'pos-1',
      code: 'JAB_DOSEN_TETAP',
      name: 'Dosen Tetap Prodi',
      isStructural: false,
      bkdSksEquivalence: 0,
      category: 'FUNGSIONAL',
      defaultRoleCode: 'DOSEN',
      defaultScopeType: 'PRODI',
      parentPositionCode: 'JAB_KAPRODI',
      sortOrder: 70,
      defaultTupoksi: [
        'Melaksanakan pendidikan dan pengajaran sesuai RPS dan kalender akademik',
        'Melaksanakan penelitian dan publikasi ilmiah bereputasi',
      ],
      authoritySummary: 'Mengampu perkuliahan, menyetujui KRS bimbingan PA, dan menilai mahasiswa kelas ampu',
    },
  ];

  private readonly documents = new Map<string, StoredDocument[]>();
  private readonly memoryBlobs = new Map<string, { buffer: Buffer; contentType: string; fileName: string }>();
  private readonly teachingRealizations: TeachingRealizationDto[] = [];
  private readonly allowanceTariffs = new Map<string, { baseSalarySuggestion: number; structuralAllowance: number; notes: string | null }>([
    ['JAB_REKTOR', { baseSalarySuggestion: 6500000, structuralAllowance: 12000000, notes: 'Tunjangan Rektor' }],
    ['JAB_WAREK_1', { baseSalarySuggestion: 6000000, structuralAllowance: 8500000, notes: 'Tunjangan Warek I' }],
    ['JAB_KABIRO', { baseSalarySuggestion: 5000000, structuralAllowance: 4500000, notes: 'Tunjangan Kabiro' }],
    ['JAB_DEKAN', { baseSalarySuggestion: 5500000, structuralAllowance: 5500000, notes: 'Tunjangan Dekan' }],
    ['JAB_KAPRODI', { baseSalarySuggestion: 4500000, structuralAllowance: 2750000, notes: 'Tunjangan Kaprodi' }],
    ['JAB_SEKPRODI', { baseSalarySuggestion: 4200000, structuralAllowance: 1650000, notes: 'Tunjangan Sekprodi' }],
    ['JAB_KABAG', { baseSalarySuggestion: 4200000, structuralAllowance: 2500000, notes: 'Tunjangan Kabag' }],
    ['JAB_KASUBAG', { baseSalarySuggestion: 3800000, structuralAllowance: 1500000, notes: 'Tunjangan Kasubag' }],
    ['JAB_KEPALA_UNIT', { baseSalarySuggestion: 4200000, structuralAllowance: 2200000, notes: 'Tunjangan Kepala Unit' }],
  ]);
  private readonly compensations = new Map<string, UpsertEmployeeCompensationDto & { updatedAtIso: string }>();
  private readonly payrollSlips: PayrollSlipDto[] = [];

  constructor(
    @Optional() private readonly pgRepo?: HrisPgRepository,
    @Optional() private readonly minioAdapter?: MinioStorageAdapter,
  ) {}

  private usePg(): boolean {
    return Boolean(this.pgRepo?.isEnabled());
  }

  isMinioEnabled(): boolean {
    return Boolean(this.minioAdapter?.isEnabled());
  }

  async listOrgUnits(): Promise<OrgUnitDto[]> {
    if (this.usePg()) {
      return this.pgRepo!.listOrgUnits();
    }
    return [...this.orgUnits].sort(
      (a, b) => (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.name.localeCompare(b.name),
    );
  }

  async upsertOrgUnit(input: UpsertOrgUnitDto): Promise<OrgUnitDto> {
    if (this.usePg()) {
      return this.pgRepo!.upsertOrgUnit(input);
    }
    const code = input.code.trim();
    if (!code || !input.name?.trim()) {
      throw new BadRequestException('Kode unit dan nama unit wajib diisi.');
    }
    if (input.parentCode && input.parentCode === code) {
      throw new BadRequestException('Unit induk tidak boleh menunjuk ke dirinya sendiri.');
    }
    const parent = input.parentCode
      ? this.orgUnits.find((u) => u.code === input.parentCode || u.id === input.parentCode)
      : undefined;
    if (input.parentCode && !parent) {
      throw new NotFoundException(`Unit induk ${input.parentCode} tidak ditemukan.`);
    }

    const idx = this.orgUnits.findIndex((u) => u.code === code);
    const record: OrgUnitDto = {
      id: idx >= 0 ? this.orgUnits[idx].id : `unit-${Date.now()}-${this.orgUnits.length + 1}`,
      code,
      name: input.name.trim(),
      unitType: input.unitType,
      parentId: parent?.id ?? null,
      parentCode: parent?.code ?? null,
      parentName: parent?.name ?? null,
      description: input.description?.trim() || null,
      sortOrder: input.sortOrder ?? 100,
      isActive: input.isActive ?? true,
    };
    if (idx >= 0) this.orgUnits[idx] = record;
    else this.orgUnits.push(record);
    return record;
  }

  async deleteOrgUnit(code: string): Promise<{ deleted: boolean; code: string }> {
    if (this.usePg()) {
      return this.pgRepo!.deleteOrgUnit(code);
    }
    const idx = this.orgUnits.findIndex((u) => u.code === code || u.id === code);
    if (idx < 0) {
      throw new NotFoundException(`Unit organisasi ${code} tidak ditemukan.`);
    }
    const target = this.orgUnits[idx];
    if (
      this.orgUnits.some(
        (u) => u.code !== target.code && (u.parentCode === target.code || u.parentId === target.id),
      )
    ) {
      throw new BadRequestException(`Unit ${target.name} masih memiliki sub-unit di bawahnya.`);
    }
    if (Array.from(this.employees.values()).some((e) => e.homebaseUnitCode === target.code)) {
      throw new BadRequestException(`Unit ${target.name} masih menjadi homebase pegawai/dosen.`);
    }
    if (
      Array.from(this.employees.values()).some((e) =>
        e.assignments.some((a) => a.isActive && a.scopeUnitId === target.code),
      )
    ) {
      throw new BadRequestException(`Unit ${target.name} masih memiliki SK jabatan aktif.`);
    }
    this.orgUnits.splice(idx, 1);
    return { deleted: true, code: target.code };
  }

  private slugifyCode(raw: string, prefix: string, maxLen = 28): string {
    const cleaned = raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const base = cleaned || `${prefix.toLowerCase()}-${Date.now()}`;
    const candidate = base.startsWith(`${prefix.toLowerCase()}-`)
      ? base
      : `${prefix.toLowerCase()}-${base}`;
    return candidate.slice(0, maxLen);
  }

  private makeUpperCode(raw: string, prefix: string, maxLen = 20): string {
    const cleaned = raw
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const base = cleaned || `${prefix}-${Date.now()}`;
    const candidate = base.startsWith(prefix) ? base : `${prefix}-${base}`;
    return candidate.slice(0, maxLen);
  }

  async autoGenerateOrgStructure(
    input: AutoGenerateOrgStructureDto,
  ): Promise<AutoGenerateOrgStructureResult> {
    const existing = await this.listOrgUnits();
    const existingCodes = new Set(existing.map((u) => u.code.toLowerCase()));
    const plan: UpsertOrgUnitDto[] = [];

    if (input.mode === 'STANDARD_KAMPUS') {
      const univName = input.universityName?.trim() || 'Universitas Nusantara';
      plan.push(
        {
          code: 'UNIV',
          name: univName,
          unitType: 'UNIVERSITAS',
          parentCode: null,
          description: 'Institusi induk penyelenggara pendidikan tinggi',
          sortOrder: 1,
        },
        {
          code: 'REK',
          name: 'Rektorat & Pimpinan Universitas',
          unitType: 'REKTORAT',
          parentCode: 'UNIV',
          description: 'Kantor Rektor dan Wakil Rektor I, II, dan III',
          sortOrder: 10,
        },
        {
          code: 'BAAK',
          name: 'Biro Administrasi Akademik & Kemahasiswaan (BAAK)',
          unitType: 'BIRO',
          parentCode: 'UNIV',
          description: 'Pengelolaan administrasi akademik, registrasi, dan kemahasiswaan',
          sortOrder: 20,
        },
        {
          code: 'BAG-AKD',
          name: 'Bagian Administrasi Akademik & Registrasi',
          unitType: 'BAGIAN',
          parentCode: 'BAAK',
          description: 'Koordinasi jadwal kuliah, KRS, KHS, dan kelulusan',
          sortOrder: 21,
        },
        {
          code: 'SUB-REG',
          name: 'Subbagian Registrasi, NIM & Pelaporan PDDikti',
          unitType: 'SUBBAGIAN',
          parentCode: 'BAG-AKD',
          description: 'Pelayanan daftar ulang, penerbitan NIM, dan sinkronisasi Neo Feeder',
          sortOrder: 22,
        },
        {
          code: 'SUB-EVAL',
          name: 'Subbagian Perkuliahan, Ujian & Yudisium',
          unitType: 'SUBBAGIAN',
          parentCode: 'BAG-AKD',
          description: 'Pelayanan presensi, KHS, transkrip, dan berkas yudisium',
          sortOrder: 23,
        },
        {
          code: 'BAG-MHS',
          name: 'Bagian Kemahasiswaan, Beasiswa & Alumni',
          unitType: 'BAGIAN',
          parentCode: 'BAAK',
          description: 'Layanan kemahasiswaan, beasiswa, dan tracer study',
          sortOrder: 25,
        },
        {
          code: 'BAUK',
          name: 'Biro Administrasi Umum, SDM & Keuangan (BAUK)',
          unitType: 'BIRO',
          parentCode: 'UNIV',
          description: 'Pengelolaan kepegawaian, keuangan, sarana prasarana, dan umum',
          sortOrder: 30,
        },
        {
          code: 'BAG-SDM',
          name: 'Bagian Sumber Daya Manusia & Tata Usaha',
          unitType: 'BAGIAN',
          parentCode: 'BAUK',
          description: 'Pengelolaan biodata pegawai, SK jabatan, BKD, dan persuratan',
          sortOrder: 31,
        },
        {
          code: 'SUB-KARIR',
          name: 'Subbagian Kepangkatan, SK & Arsip Pegawai',
          unitType: 'SUBBAGIAN',
          parentCode: 'BAG-SDM',
          description: 'Pengelolaan dokumen KTP/NPWP/ijazah, sertifikasi dosen, dan SK',
          sortOrder: 32,
        },
        {
          code: 'BAG-KEU',
          name: 'Bagian Keuangan, UKT & Honorarium',
          unitType: 'BAGIAN',
          parentCode: 'BAUK',
          description: 'Pengelolaan anggaran, tagihan UKT/BRIVA, dan penggajian/honor',
          sortOrder: 35,
        },
        {
          code: 'SUB-SPP',
          name: 'Subbagian Penerimaan UKT & Pembayaran Honor',
          unitType: 'SUBBAGIAN',
          parentCode: 'BAG-KEU',
          description: 'Verifikasi pembayaran mahasiswa dan pencairan honorarium dosen',
          sortOrder: 36,
        },
        {
          code: 'LPM',
          name: 'Lembaga Penjaminan Mutu (LPM)',
          unitType: 'LEMBAGA',
          parentCode: 'UNIV',
          description: 'Audit mutu internal, SPMI, dan akreditasi BAN-PT / LAM',
          sortOrder: 40,
        },
        {
          code: 'LPPM',
          name: 'Lembaga Penelitian & Pengabdian Masyarakat (LPPM)',
          unitType: 'LEMBAGA',
          parentCode: 'UNIV',
          description: 'Pengelolaan riset dosen, publikasi, dan KKN/pengabdian',
          sortOrder: 45,
        },
        {
          code: 'UPT-TIK',
          name: 'UPT Teknologi Informasi & Pangkalan Data',
          unitType: 'UNIT',
          parentCode: 'UNIV',
          description: 'Pengelolaan sistem informasi kampus, jaringan, dan PDDikti',
          sortOrder: 50,
        },
        {
          code: 'UPT-PERPUS',
          name: 'UPT Perpustakaan Pusat',
          unitType: 'UNIT',
          parentCode: 'UNIV',
          description: 'Layanan kepustakaan, repositori tugas akhir, dan bebas pustaka',
          sortOrder: 52,
        },
        {
          code: 'UPT-PMB',
          name: 'Unit Penerimaan Mahasiswa Baru (PMB)',
          unitType: 'UNIT',
          parentCode: 'UNIV',
          description: 'Promosi, seleksi mahasiswa baru, dan registrasi awal',
          sortOrder: 54,
        },
        {
          code: 'FT',
          name: 'Fakultas Teknik',
          unitType: 'FAKULTAS',
          parentCode: 'UNIV',
          description: 'Penyelenggara pendidikan tinggi tingkat fakultas bidang keteknikan',
          sortOrder: 60,
        },
        {
          code: 'prodi-ti',
          name: 'Program Studi Teknik Informatika',
          unitType: 'PRODI',
          parentCode: 'FT',
          description: 'Program studi sarjana bidang rekayasa perangkat lunak dan sistem cerdas',
          sortOrder: 61,
        },
        {
          code: 'prodi-si',
          name: 'Program Studi Sistem Informasi',
          unitType: 'PRODI',
          parentCode: 'FT',
          description: 'Program studi sarjana bidang sistem informasi enterprise',
          sortOrder: 62,
        },
      );
    } else if (input.mode === 'FAKULTAS_PRODI') {
      const facultyName = input.facultyName?.trim();
      const facultyCode = input.facultyCode?.trim().toUpperCase();
      if (!facultyName || !facultyCode) {
        throw new BadRequestException('Kode dan nama Fakultas wajib diisi.');
      }
      const parentCode = input.parentCode?.trim() || 'UNIV';
      const maxSort = existing.reduce((m, u) => Math.max(m, u.sortOrder ?? 100), 60);
      plan.push({
        code: facultyCode,
        name: facultyName,
        unitType: 'FAKULTAS',
        parentCode,
        description: `Penyelenggara pendidikan tinggi tingkat fakultas pada ${facultyName}`,
        sortOrder: maxSort + 1,
      });
      const prodis = (input.prodiNames ?? []).map((s) => s.trim()).filter(Boolean);
      prodis.forEach((rawProdi, idx) => {
        const cleanName = /^program\s+studi/i.test(rawProdi)
          ? rawProdi
          : `Program Studi ${rawProdi}`;
        const stripped = rawProdi.replace(/^program\s+studi\s+/i, '');
        const prodiCode = this.slugifyCode(stripped, 'prodi');
        plan.push({
          code: prodiCode,
          name: cleanName,
          unitType: 'PRODI',
          parentCode: facultyCode,
          description: `Program studi di bawah ${facultyName}`,
          sortOrder: maxSort + 2 + idx,
        });
      });
    } else if (input.mode === 'BIRO_BAGIAN') {
      const bureauName = input.bureauName?.trim();
      const bureauCode = input.bureauCode?.trim().toUpperCase();
      if (!bureauName || !bureauCode) {
        throw new BadRequestException('Kode dan nama Biro wajib diisi.');
      }
      const parentCode = input.parentCode?.trim() || 'UNIV';
      const maxSort = existing.reduce((m, u) => Math.max(m, u.sortOrder ?? 100), 30);
      plan.push({
        code: bureauCode,
        name: bureauName,
        unitType: 'BIRO',
        parentCode,
        description: `Unit biro administrasi ${bureauName}`,
        sortOrder: maxSort + 1,
      });
      let offset = 2;
      for (const bag of input.bagianList ?? []) {
        const bagName = bag.name?.trim();
        if (!bagName) continue;
        const bagCode = bag.code?.trim().toUpperCase() || this.makeUpperCode(bagName, 'BAG');
        plan.push({
          code: bagCode,
          name: /^bagian\s+/i.test(bagName) ? bagName : `Bagian ${bagName}`,
          unitType: 'BAGIAN',
          parentCode: bureauCode,
          description: `Bagian di bawah ${bureauName}`,
          sortOrder: maxSort + offset++,
        });
        for (const subRaw of bag.subbagianNames ?? []) {
          const subName = subRaw.trim();
          if (!subName) continue;
          const subCode = this.makeUpperCode(subName, 'SUB');
          plan.push({
            code: subCode,
            name: /^subbagian\s+/i.test(subName) ? subName : `Subbagian ${subName}`,
            unitType: 'SUBBAGIAN',
            parentCode: bagCode,
            description: `Subbagian pelaksana pada ${bagName}`,
            sortOrder: maxSort + offset++,
          });
        }
      }
    } else {
      throw new BadRequestException(`Mode generator tidak dikenal: ${String(input.mode)}`);
    }

    const createdUnits: OrgUnitDto[] = [];
    let skippedCount = 0;

    for (const item of plan) {
      const exists = existingCodes.has(item.code.toLowerCase());
      if (exists && !input.overwriteExisting) {
        skippedCount++;
        continue;
      }
      const saved = await this.upsertOrgUnit(item);
      existingCodes.add(saved.code.toLowerCase());
      createdUnits.push(saved);
    }

    const allUnits = await this.listOrgUnits();
    return {
      mode: input.mode,
      createdCount: createdUnits.length,
      skippedCount,
      createdUnits,
      allUnits,
    };
  }

  async listPositions(): Promise<PositionMasterDto[]> {
    if (this.usePg()) {
      return this.pgRepo!.listPositions();
    }
    return [...this.positions].sort(
      (a, b) => (a.sortOrder ?? 100) - (b.sortOrder ?? 100) || a.name.localeCompare(b.name),
    );
  }

  async upsertPosition(input: UpsertPositionMasterDto): Promise<PositionMasterDto> {
    if (this.usePg()) {
      return this.pgRepo!.upsertPosition(input);
    }
    const code = input.code.trim().toUpperCase();
    const idx = this.positions.findIndex((p) => p.code === code);
    const record: PositionMasterDto = {
      id: idx >= 0 ? this.positions[idx].id : `pos-${Date.now()}-${this.positions.length + 1}`,
      code,
      name: input.name.trim(),
      isStructural: input.isStructural,
      bkdSksEquivalence: input.bkdSksEquivalence,
      category: input.category ?? (input.isStructural ? 'LEMBAGA_UNIT' : 'FUNGSIONAL'),
      defaultRoleCode: input.defaultRoleCode ?? (input.isStructural ? 'KEPALA_UNIT' : 'DOSEN'),
      defaultScopeType: input.defaultScopeType ?? 'UNIT',
      parentPositionCode: input.parentPositionCode?.trim() || null,
      sortOrder: input.sortOrder ?? 100,
      defaultTupoksi: input.defaultTupoksi ?? [],
      authoritySummary: input.authoritySummary?.trim() || null,
    };
    if (idx >= 0) this.positions[idx] = record;
    else this.positions.push(record);
    return record;
  }

  async deletePosition(code: string): Promise<{ deleted: boolean; code: string }> {
    if (this.usePg()) {
      return this.pgRepo!.deletePosition(code);
    }
    const normalized = code.trim().toUpperCase();
    const idx = this.positions.findIndex((p) => p.code === normalized);
    if (idx < 0) {
      throw new NotFoundException(`Master jabatan ${normalized} tidak ditemukan.`);
    }
    if (
      Array.from(this.employees.values()).some((e) =>
        e.assignments.some((a) => a.positionCode === normalized),
      )
    ) {
      throw new BadRequestException(`Jabatan ${normalized} masih memiliki riwayat SK penugasan.`);
    }
    this.positions.splice(idx, 1);
    return { deleted: true, code: normalized };
  }

  async listEmployees(): Promise<EmployeeMultiRoleProfile[]> {
    if (this.usePg()) {
      return this.pgRepo!.listEmployees();
    }
    return Array.from(this.employees.values()).map((emp) => this.toProfile(emp));
  }

  async getEmployeeRoles(
    employeeId: string,
    asOfDate = new Date(),
  ): Promise<EmployeeMultiRoleProfile> {
    if (this.usePg()) {
      return this.pgRepo!.getEmployeeRoles(employeeId, asOfDate);
    }
    const emp = this.employees.get(employeeId);
    if (!emp) {
      throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
    }
    return this.toProfile(emp, asOfDate);
  }

  private hasInitialCompensation(input: CreateEmployeeDto): boolean {
    return (
      input.baseSalary !== undefined ||
      input.structuralAllowance !== undefined ||
      input.functionalAllowance !== undefined
    );
  }

  private async seedInitialCompensation(
    employeeId: string,
    input: CreateEmployeeDto,
  ): Promise<void> {
    const base = await this.autoCalculateEmployeeCompensation(employeeId);
    await this.upsertEmployeeCompensation(employeeId, {
      baseSalary: input.baseSalary ?? base.baseSalary,
      structuralAllowance: input.structuralAllowance ?? base.structuralAllowance,
      functionalAllowance: input.functionalAllowance ?? base.functionalAllowance,
      serdosAllowance: base.serdosAllowance,
      familyAllowance: base.familyAllowance,
      mealTransportAllowance: base.mealTransportAllowance,
      honorPerSksRate: base.honorPerSksRate,
      bpjsHealthDeduction: base.bpjsHealthDeduction,
      bpjsEmploymentDeduction: base.bpjsEmploymentDeduction,
      pph21RatePercent: base.pph21RatePercent,
      otherDeduction: base.otherDeduction,
      notes: input.initialCompensationNotes?.trim() || 'Gaji awal ditetapkan saat rekrutmen',
    });
  }

  async createEmployee(input: CreateEmployeeDto): Promise<EmployeeMultiRoleProfile> {
    if (this.usePg()) {
      const profile = await this.pgRepo!.createEmployee(input);
      if (this.hasInitialCompensation(input)) {
        await this.seedInitialCompensation(profile.employeeId, input);
      }
      return profile;
    }
    const employeeId = input.externalCode ?? `emp-${Date.now()}-${this.employees.size + 1}`;
    const unit = this.orgUnits.find((u) => u.code === input.homebaseUnitCode);
    const stored: StoredEmployee = {
      employeeId,
      fullNameWithTitles: input.fullNameWithTitles,
      nidnOrNip: input.nidnOrNip ?? input.nip ?? input.nik,
      nip: input.nip ?? null,
      nik: input.nik,
      nuptk: input.nuptk ?? null,
      npwp: input.npwp ?? null,
      email: input.email,
      phoneNumber: input.phoneNumber ?? null,
      placeOfBirth: input.placeOfBirth ?? null,
      dateOfBirth: input.dateOfBirth ?? null,
      gender: input.gender ?? null,
      religion: input.religion ?? null,
      maritalStatus: input.maritalStatus ?? null,
      address: input.address ?? null,
      employeeKind: input.employeeKind,
      employmentType: input.employmentType ?? 'TETAP_YAYASAN',
      academicRank: input.academicRank ?? null,
      golonganPangkat: input.golonganPangkat ?? null,
      highestEducation: input.highestEducation ?? null,
      studyField: input.studyField ?? null,
      serdosNumber: input.serdosNumber ?? null,
      bpjsKesehatan: input.bpjsKesehatan ?? null,
      bpjsKetenagakerjaan: input.bpjsKetenagakerjaan ?? null,
      bankName: input.bankName ?? null,
      bankAccountNumber: input.bankAccountNumber ?? null,
      bankAccountHolder: input.bankAccountHolder ?? null,
      homebaseUnitCode: unit?.code ?? input.homebaseUnitCode ?? null,
      homebaseUnitName: unit?.name ?? null,
      employmentStatus: input.employmentStatus ?? 'AKTIF',
      assignments: [],
    };
    this.employees.set(employeeId, stored);
    if (this.hasInitialCompensation(input)) {
      await this.seedInitialCompensation(employeeId, input);
    }
    return this.toProfile(stored);
  }

  async updateEmployeeProfile(
    employeeId: string,
    input: UpdateEmployeeProfileDto,
  ): Promise<EmployeeMultiRoleProfile> {
    if (this.usePg()) {
      return this.pgRepo!.updateEmployeeProfile(employeeId, input);
    }
    const emp = this.employees.get(employeeId);
    if (!emp) {
      throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
    }
    const unit = input.homebaseUnitCode
      ? this.orgUnits.find((u) => u.code === input.homebaseUnitCode)
      : undefined;
    Object.assign(emp, {
      ...input,
      homebaseUnitCode: unit ? unit.code : input.homebaseUnitCode ?? emp.homebaseUnitCode,
      homebaseUnitName: unit ? unit.name : emp.homebaseUnitName,
    });
    return this.toProfile(emp);
  }

  async updateEmployeeStatus(
    employeeId: string,
    employmentStatus: EmploymentStatus,
  ): Promise<{ profile: EmployeeMultiRoleProfile; webhookDelivered: boolean }> {
    const profile = this.usePg()
      ? await this.pgRepo!.updateEmployeeStatus(employeeId, employmentStatus)
      : (() => {
          const emp = this.employees.get(employeeId);
          if (!emp) {
            throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
          }
          emp.employmentStatus = employmentStatus;
          return this.toProfile(emp);
        })();

    const webhookDelivered = await this.notifySiakadWebhook(profile);
    return { profile, webhookDelivered };
  }

  async assignPosition(
    employeeId: string,
    input: AssignPositionDto,
  ): Promise<{ profile: EmployeeMultiRoleProfile; webhookDelivered: boolean }> {
    const profile = this.usePg()
      ? await this.pgRepo!.assignPosition(employeeId, input)
      : (() => {
          const emp = this.employees.get(employeeId);
          if (!emp) {
            throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
          }
          for (const amount of [input.baseSalaryAmount, input.allowanceAmount]) {
            if (amount != null && (!Number.isFinite(Number(amount)) || Number(amount) < 0)) {
              throw new BadRequestException('Nominal gaji per SK tidak boleh negatif.');
            }
          }
          const master = this.positions.find((p) => p.code === input.positionCode);
          const hasPrimary = emp.assignments.some((a) => a.isActive && a.isPrimarySalary);
          const effectivePrimarySalary = input.isPrimarySalary ?? !hasPrimary;
          if (effectivePrimarySalary) {
            for (const assignment of emp.assignments) {
              if (assignment.isActive && assignment.isPrimarySalary) {
                assignment.isPrimarySalary = false;
                assignment.baseSalaryAmount = null;
              }
            }
          }
          emp.assignments.push({
            assignmentId: `assign-${Date.now()}-${emp.assignments.length + 1}`,
            positionCode: input.positionCode,
            positionName: input.positionName,
            roleCode: input.roleCode,
            skNumber: input.skNumber,
            scopeType: input.scopeType,
            scopeUnitId: input.scopeUnitId,
            scopeUnitName: input.scopeUnitName,
            startDate: input.startDate,
            endDate: input.endDate ?? null,
            isActive: true,
            tupoksi:
              input.tupoksi && input.tupoksi.length > 0
                ? input.tupoksi
                : master?.defaultTupoksi ?? [],
            consideringNotes:
              input.consideringNotes ??
              'Bahwa untuk kelancaran pelaksanaan tridarma perguruan tinggi dipandang perlu menetapkan penugasan jabatan ini.',
            legalBasis:
              input.legalBasis ??
              '1. UU No. 12 Tahun 2012 tentang Pendidikan Tinggi; 2. Statuta Universitas.',
            signerName: input.signerName ?? 'Prof. Dr. H. Ahmad Fauzi, M.Sc.',
            signerTitle: input.signerTitle ?? 'Rektor Universitas Nusantara',
            signerNip: input.signerNip ?? '196805121993031002',
            isPrimarySalary: effectivePrimarySalary,
            baseSalaryAmount:
              effectivePrimarySalary && input.baseSalaryAmount != null
                ? Number(input.baseSalaryAmount)
                : null,
            allowanceAmount:
              input.allowanceAmount != null ? Number(input.allowanceAmount) : null,
          });
          return this.toProfile(emp);
        })();

    try {
      await this.autoCalculateEmployeeCompensation(employeeId);
    } catch {
      // Total gaji tetap diturunkan dari SK aktif saat daftar kompensasi dibaca.
    }
    const webhookDelivered = await this.notifySiakadWebhook(profile);
    return { profile, webhookDelivered };
  }

  async updateAssignmentSalary(
    employeeId: string,
    assignmentId: string,
    input: UpdateAssignmentSalaryDto,
  ): Promise<EmployeeMultiRoleProfile> {
    const baseSalaryAmount = input.baseSalaryAmount;
    const allowanceAmount = input.allowanceAmount ?? input.monthlySalaryAmount;
    for (const amount of [baseSalaryAmount, allowanceAmount]) {
      if (amount != null && (!Number.isFinite(Number(amount)) || Number(amount) < 0)) {
        throw new BadRequestException('Nominal gaji per SK tidak boleh negatif.');
      }
    }
    if (this.usePg()) {
      const profile = await this.pgRepo!.updateAssignmentSalary(employeeId, assignmentId, input);
      try {
        await this.autoCalculateEmployeeCompensation(employeeId);
      } catch {
        // Daftar kompensasi tetap menurunkan total dari SK aktif.
      }
      return profile;
    }
    const emp = this.employees.get(employeeId);
    if (!emp) {
      throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
    }
    const target = emp.assignments.find((a) => a.assignmentId === assignmentId);
    if (!target) {
      throw new NotFoundException(`Penugasan jabatan ${assignmentId} tidak ditemukan`);
    }
    if (!target.isActive) {
      throw new BadRequestException('Gaji tidak dapat diubah karena SK sudah tidak aktif.');
    }
    const targetPrimary =
      input.isPrimarySalary !== undefined ? Boolean(input.isPrimarySalary) : Boolean(target.isPrimarySalary);
    if (!targetPrimary && target.isPrimarySalary) {
      throw new BadRequestException(
        'SK utama tidak dapat diturunkan. Tetapkan SK lain sebagai SK utama terlebih dahulu.',
      );
    }
    if (targetPrimary) {
      for (const assignment of emp.assignments) {
        if (assignment !== target && assignment.isActive && assignment.isPrimarySalary) {
          assignment.isPrimarySalary = false;
          assignment.baseSalaryAmount = null;
        }
      }
    }
    target.isPrimarySalary = targetPrimary;
    if (targetPrimary) {
      if (baseSalaryAmount !== undefined) {
        target.baseSalaryAmount = baseSalaryAmount == null ? null : Number(baseSalaryAmount);
      }
    } else {
      target.baseSalaryAmount = null;
    }
    if (allowanceAmount !== undefined) {
      target.allowanceAmount = allowanceAmount == null ? null : Number(allowanceAmount);
    }
    try {
      await this.autoCalculateEmployeeCompensation(employeeId);
    } catch {
      // Daftar kompensasi tetap menurunkan total dari SK aktif.
    }
    return this.toProfile(emp);
  }

  async updateAssignmentTupoksi(
    employeeId: string,
    assignmentId: string,
    input: UpdateAssignmentTupoksiDto,
  ): Promise<EmployeeMultiRoleProfile> {
    if (this.usePg()) {
      return this.pgRepo!.updateAssignmentTupoksi(employeeId, assignmentId, input);
    }
    const emp = this.employees.get(employeeId);
    if (!emp) {
      throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
    }
    const target = emp.assignments.find((a) => a.assignmentId === assignmentId);
    if (!target) {
      throw new NotFoundException(`Penugasan jabatan ${assignmentId} tidak ditemukan`);
    }
    target.tupoksi = input.tupoksi;
    if (input.consideringNotes !== undefined) target.consideringNotes = input.consideringNotes;
    if (input.legalBasis !== undefined) target.legalBasis = input.legalBasis;
    if (input.signerName !== undefined) target.signerName = input.signerName;
    if (input.signerTitle !== undefined) target.signerTitle = input.signerTitle;
    if (input.signerNip !== undefined) target.signerNip = input.signerNip;
    return this.toProfile(emp);
  }

  async revokePosition(
    employeeId: string,
    assignmentId: string,
  ): Promise<{ profile: EmployeeMultiRoleProfile; webhookDelivered: boolean }> {
    const profile = this.usePg()
      ? await this.pgRepo!.revokePosition(employeeId, assignmentId)
      : (() => {
          const emp = this.employees.get(employeeId);
          if (!emp) {
            throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
          }
          const target = emp.assignments.find((a) => a.assignmentId === assignmentId);
          if (!target) {
            throw new NotFoundException(`Penugasan jabatan ${assignmentId} tidak ditemukan`);
          }
          const wasPrimary = Boolean(target.isPrimarySalary);
          target.isActive = false;
          if (wasPrimary) {
            const next = emp.assignments.find((a) => a.isActive);
            if (next) {
              next.isPrimarySalary = true;
              next.baseSalaryAmount = null;
            }
          }
          return this.toProfile(emp);
        })();

    try {
      await this.autoCalculateEmployeeCompensation(employeeId);
    } catch {
      // Total gaji tetap diturunkan dari SK aktif saat daftar kompensasi dibaca.
    }
    const webhookDelivered = await this.notifySiakadWebhook(profile);
    return { profile, webhookDelivered };
  }

  async listEmployeeDocuments(employeeId: string): Promise<EmployeeDocumentDto[]> {
    if (this.usePg()) {
      return this.pgRepo!.listEmployeeDocuments(employeeId);
    }
    if (!this.employees.has(employeeId)) {
      throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
    }
    return (this.documents.get(employeeId) ?? []).map(({ contentBuffer: _b, ...doc }) => doc);
  }

  async uploadEmployeeDocument(
    employeeId: string,
    input: UploadEmployeeDocumentDto,
  ): Promise<{ document: EmployeeDocumentDto; storedInMinio: boolean }> {
    const safeName = (input.fileName?.trim() || `${input.docType.toLowerCase()}.pdf`).replace(
      /[^a-zA-Z0-9._-]/g,
      '_',
    );
    const contentType = input.contentType || 'application/pdf';
    const objectKey = `hris/${employeeId}/${input.docType.toLowerCase()}-${Date.now()}-${safeName}`;

    const putRes = this.minioAdapter
      ? await this.minioAdapter.putObject({
          objectKey,
          contentBase64: input.contentBase64,
          contentType,
          metadataNote: `${input.docType} — ${input.title}`,
        })
      : {
          storedInMinio: false,
          objectKey,
          size: input.contentBase64 ? Buffer.from(input.contentBase64, 'base64').length : 64,
        };

    const buffer = input.contentBase64
      ? Buffer.from(input.contentBase64, 'base64')
      : Buffer.from(`Arsip kepegawaian: ${input.title}`, 'utf8');
    this.memoryBlobs.set(objectKey, { buffer, contentType, fileName: safeName });

    if (this.usePg()) {
      const document = await this.pgRepo!.createEmployeeDocument(employeeId, {
        docType: input.docType,
        title: input.title,
        documentNumber: input.documentNumber,
        issuer: input.issuer,
        issuedDate: input.issuedDate,
        fileName: safeName,
        contentType,
        fileSize: putRes.size,
        objectStorageKey: objectKey,
        verificationStatus: input.verificationStatus ?? 'TERVERIFIKASI',
        notes: input.notes,
      });
      return { document, storedInMinio: putRes.storedInMinio };
    }

    const emp = this.employees.get(employeeId);
    if (!emp) {
      throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan`);
    }
    const list = this.documents.get(employeeId) ?? [];
    const doc: StoredDocument = {
      id: `doc-${Date.now()}-${list.length + 1}`,
      employeeId,
      docType: input.docType,
      title: input.title,
      documentNumber: input.documentNumber ?? null,
      issuer: input.issuer ?? null,
      issuedDate: input.issuedDate ?? null,
      fileName: safeName,
      contentType,
      fileSize: putRes.size,
      objectStorageKey: objectKey,
      verificationStatus: input.verificationStatus ?? 'TERVERIFIKASI',
      notes: input.notes ?? null,
      uploadedAtIso: new Date().toISOString(),
      contentBuffer: buffer,
    };
    list.unshift(doc);
    this.documents.set(employeeId, list);
    if (input.docType === 'PAS_FOTO') {
      emp.photoDocumentId = doc.id;
    }
    const { contentBuffer: _b, ...clean } = doc;
    return { document: clean, storedInMinio: putRes.storedInMinio };
  }

  async getEmployeeDocumentFile(
    employeeId: string,
    docId: string,
  ): Promise<{ document: EmployeeDocumentDto; buffer: Buffer }> {
    const doc = this.usePg()
      ? await this.pgRepo!.getEmployeeDocument(employeeId, docId)
      : (() => {
          const found = (this.documents.get(employeeId) ?? []).find((d) => d.id === docId);
          if (!found) {
            throw new NotFoundException(`Dokumen pegawai ${docId} tidak ditemukan`);
          }
          return found;
        })();

    const fromMinio = this.minioAdapter
      ? await this.minioAdapter.getObjectBuffer(doc.objectStorageKey)
      : null;
    if (fromMinio) {
      return { document: doc, buffer: fromMinio };
    }

    const mem = this.memoryBlobs.get(doc.objectStorageKey);
    if (mem) {
      return { document: doc, buffer: mem.buffer };
    }

    if ('contentBuffer' in doc && Buffer.isBuffer((doc as StoredDocument).contentBuffer)) {
      return { document: doc, buffer: (doc as StoredDocument).contentBuffer! };
    }

    return {
      document: doc,
      buffer: Buffer.from(`Arsip ${doc.title} (${doc.fileName})`, 'utf8'),
    };
  }

  async verifyEmployeeDocument(
    employeeId: string,
    docId: string,
    verificationStatus: DocVerificationStatus,
    notes?: string,
  ): Promise<EmployeeDocumentDto> {
    if (this.usePg()) {
      return this.pgRepo!.verifyEmployeeDocument(employeeId, docId, verificationStatus, notes);
    }
    const found = (this.documents.get(employeeId) ?? []).find((d) => d.id === docId);
    if (!found) {
      throw new NotFoundException(`Dokumen pegawai ${docId} tidak ditemukan`);
    }
    found.verificationStatus = verificationStatus;
    if (notes !== undefined) found.notes = notes;
    const { contentBuffer: _b, ...clean } = found;
    return clean;
  }

  async deleteEmployeeDocument(employeeId: string, docId: string): Promise<{ deleted: boolean }> {
    let deletedDoc: EmployeeDocumentDto;
    if (this.usePg()) {
      deletedDoc = await this.pgRepo!.deleteEmployeeDocument(employeeId, docId);
    } else {
      const list = this.documents.get(employeeId) ?? [];
      const idx = list.findIndex((d) => d.id === docId);
      if (idx < 0) {
        throw new NotFoundException(`Dokumen pegawai ${docId} tidak ditemukan`);
      }
      deletedDoc = list[idx];
      list.splice(idx, 1);
    }

    if (this.minioAdapter) {
      await this.minioAdapter.deleteObject(deletedDoc.objectStorageKey);
    }
    this.memoryBlobs.delete(deletedDoc.objectStorageKey);
    return { deleted: true };
  }

  async recordTeachingRealization(dto: TeachingRealizationDto) {
    if (this.usePg()) {
      return this.pgRepo!.recordTeachingRealization(dto);
    }
    if (!this.employees.has(dto.employeeId)) {
      throw new NotFoundException(`Pegawai ${dto.employeeId} tidak ditemukan`);
    }
    this.teachingRealizations.push(dto);
    return {
      status: 'RECORDED',
      totalEntries: this.teachingRealizations.length,
      entry: dto,
    };
  }

  async listTeachingRealizations(): Promise<TeachingRealizationDto[]> {
    if (this.usePg()) {
      return this.pgRepo!.listTeachingRealizations();
    }
    return [...this.teachingRealizations];
  }

  async listAllowanceTariffs(): Promise<PositionAllowanceTariffDto[]> {
    if (this.usePg()) {
      return this.pgRepo!.listAllowanceTariffs();
    }
    return this.positions.map((p) => {
      const tariff = this.allowanceTariffs.get(p.code);
      return {
        positionCode: p.code,
        positionName: p.name,
        isStructural: p.isStructural,
        baseSalarySuggestion: tariff?.baseSalarySuggestion ?? 3500000,
        structuralAllowance: tariff?.structuralAllowance ?? 0,
        notes: tariff?.notes ?? null,
      };
    });
  }

  async upsertAllowanceTariff(
    input: UpsertPositionAllowanceTariffDto,
  ): Promise<PositionAllowanceTariffDto> {
    if (this.usePg()) {
      return this.pgRepo!.upsertAllowanceTariff(input);
    }
    const pos = this.positions.find((p) => p.code === input.positionCode);
    if (!pos) {
      throw new NotFoundException(`Master jabatan ${input.positionCode} tidak ditemukan.`);
    }
    this.allowanceTariffs.set(input.positionCode, {
      baseSalarySuggestion: Number(input.baseSalarySuggestion || 0),
      structuralAllowance: Number(input.structuralAllowance || 0),
      notes: input.notes?.trim() || null,
    });
    const list = await this.listAllowanceTariffs();
    return list.find((t) => t.positionCode === input.positionCode)!;
  }

  async listEmployeeCompensations(): Promise<EmployeeCompensationDto[]> {
    if (this.usePg()) {
      return this.pgRepo!.listEmployeeCompensations();
    }
    const employees = await this.listEmployees();
    const tariffs = await this.listAllowanceTariffs();
    const tariffMap = new Map(tariffs.map((t) => [t.positionCode, t]));

    return employees.map((emp) => {
      const saved = this.compensations.get(emp.employeeId);
      const source = saved ?? {
        ...buildAutoCompensationInput(emp, tariffMap),
        updatedAtIso: new Date().toISOString(),
      };
      const skBreakdown = buildSkSalaryBreakdown(emp, tariffMap);
      if (emp.activePositions.length > 0) {
        source.baseSalary = skBreakdown.baseSalary;
        source.structuralAllowance = skBreakdown.structuralAllowance;
      }
      const totals = computeCompensationTotals(source);
      return {
        employeeId: emp.employeeId,
        employeeName: emp.fullNameWithTitles,
        nidnOrNip: emp.nidnOrNip,
        employeeKind: emp.employeeKind ?? 'DOSEN',
        academicRank: emp.academicRank ?? null,
        serdosNumber: emp.serdosNumber ?? null,
        homebaseUnitName: emp.homebaseUnitName ?? null,
        bankName: emp.bankName ?? null,
        bankAccountNumber: emp.bankAccountNumber ?? null,
        npwp: emp.npwp ?? null,
        activePositionNames: Array.from(new Set(emp.activePositions.map((p) => p.positionName))),
        skSalaries: skBreakdown.skSalaries,
        baseSalary: source.baseSalary,
        structuralAllowance: source.structuralAllowance,
        functionalAllowance: source.functionalAllowance,
        serdosAllowance: source.serdosAllowance,
        familyAllowance: source.familyAllowance,
        mealTransportAllowance: source.mealTransportAllowance,
        honorPerSksRate: source.honorPerSksRate,
        bpjsHealthDeduction: source.bpjsHealthDeduction,
        bpjsEmploymentDeduction: source.bpjsEmploymentDeduction,
        pph21RatePercent: source.pph21RatePercent,
        otherDeduction: source.otherDeduction,
        estimatedGross: totals.estimatedGross,
        estimatedDeductions: totals.estimatedDeductions,
        estimatedNet: totals.estimatedNet,
        notes: source.notes ?? null,
        updatedAtIso: source.updatedAtIso,
      };
    });
  }

  async upsertEmployeeCompensation(
    employeeId: string,
    input: UpsertEmployeeCompensationDto,
  ): Promise<EmployeeCompensationDto> {
    if (this.usePg()) {
      return this.pgRepo!.upsertEmployeeCompensation(employeeId, input);
    }
    if (!this.employees.has(employeeId)) {
      throw new NotFoundException(`Pegawai ${employeeId} tidak ditemukan.`);
    }
    this.compensations.set(employeeId, {
      ...input,
      updatedAtIso: new Date().toISOString(),
    });
    const list = await this.listEmployeeCompensations();
    return list.find((c) => c.employeeId === employeeId)!;
  }

  async autoCalculateEmployeeCompensation(
    employeeId: string,
  ): Promise<EmployeeCompensationDto> {
    if (this.usePg()) {
      return this.pgRepo!.autoCalculateEmployeeCompensation(employeeId);
    }
    const profile = await this.getEmployeeRoles(employeeId);
    const tariffs = await this.listAllowanceTariffs();
    const tariffMap = new Map(tariffs.map((t) => [t.positionCode, t]));
    const existing = this.compensations.get(employeeId);
    const computed = buildAutoCompensationInput(profile, tariffMap, existing);
    return this.upsertEmployeeCompensation(employeeId, computed);
  }

  async listPayrollSources(): Promise<PayrollSourceDto[]> {
    const [employees, compensations, realizations] = await Promise.all([
      this.listEmployees(),
      this.listEmployeeCompensations(),
      this.listTeachingRealizations(),
    ]);

    const compMap = new Map(compensations.map((c) => [c.employeeId, c]));

    return employees
      .filter((emp) => emp.employmentStatus === 'AKTIF' && compMap.has(emp.employeeId))
      .map((emp) => {
        const comp = compMap.get(emp.employeeId)!;
        const teachingSks = realizations
          .filter((r) => r.employeeId === emp.employeeId)
          .reduce((sum, r) => sum + Number(r.sks || 0), 0);
        const positionParts = Array.from(
          new Set(emp.activePositions.map((p) => `${p.positionName} (${p.scopeUnitName})`)),
        );
        const positionSummary =
          positionParts.join('; ') ||
          emp.academicRank ||
          emp.employeeKind ||
          'Pegawai Kampus';

        return {
          employeeId: emp.employeeId,
          employeeName: emp.fullNameWithTitles,
          nidnOrNip: emp.nidnOrNip,
          employeeKind: emp.employeeKind ?? 'DOSEN',
          employmentStatus: emp.employmentStatus,
          unitName: emp.homebaseUnitName ?? null,
          positionSummary,
          activePositionNames: Array.from(new Set(emp.activePositions.map((p) => p.positionName))),
          skSalaries: comp.skSalaries,
          bankName: emp.bankName ?? null,
          bankAccountNumber: emp.bankAccountNumber ?? null,
          npwp: emp.npwp ?? null,
          baseSalary: comp.baseSalary,
          structuralAllowance: comp.structuralAllowance,
          functionalAllowance: comp.functionalAllowance,
          serdosAllowance: comp.serdosAllowance,
          familyAllowance: comp.familyAllowance,
          mealTransportAllowance: comp.mealTransportAllowance,
          honorPerSksRate: comp.honorPerSksRate,
          teachingSks,
          teachingHonorAmount: teachingSks * Number(comp.honorPerSksRate || 0),
          bpjsHealthDeduction: comp.bpjsHealthDeduction,
          bpjsEmploymentDeduction: comp.bpjsEmploymentDeduction,
          pph21RatePercent: comp.pph21RatePercent,
          otherDeduction: comp.otherDeduction,
          notes: comp.notes,
        };
      });
  }

  async listPayrollSlips(periodMonth?: string): Promise<PayrollSlipDto[]> {
    if (this.usePg()) {
      return this.pgRepo!.listPayrollSlips(periodMonth);
    }
    const filtered = periodMonth?.trim()
      ? this.payrollSlips.filter((s) => s.periodMonth === periodMonth.trim())
      : [...this.payrollSlips];
    return filtered.sort((a, b) => b.periodMonth.localeCompare(a.periodMonth));
  }

  async generatePayrollSlips(input: GeneratePayrollDto): Promise<PayrollSlipDto[]> {
    if (this.usePg()) {
      return this.pgRepo!.generatePayrollSlips(input);
    }
    const periodMonth = input.periodMonth.trim();
    if (!/^\d{4}-\d{2}$/.test(periodMonth)) {
      throw new BadRequestException('Format periode harus YYYY-MM, misalnya 2026-12.');
    }
    const [employees, compensations, realizations] = await Promise.all([
      this.listEmployees(),
      this.listEmployeeCompensations(),
      this.listTeachingRealizations(),
    ]);
    const targets = input.employeeId
      ? employees.filter((e) => e.employeeId === input.employeeId)
      : employees.filter((e) => e.employmentStatus === 'AKTIF');
    if (targets.length === 0) {
      throw new NotFoundException('Tidak ada pegawai aktif yang memenuhi kriteria penggajian.');
    }

    const compMap = new Map(compensations.map((c) => [c.employeeId, c]));
    for (const emp of targets) {
      const comp = compMap.get(emp.employeeId);
      if (!comp) continue;
      const empSks = realizations
        .filter((r) => r.employeeId === emp.employeeId)
        .reduce((sum, r) => sum + Number(r.sks || 0), 0);
      const teachingHonorAmount =
        input.teachingHonorAmount !== undefined
          ? Number(input.teachingHonorAmount)
          : empSks * Number(comp.honorPerSksRate || 0);
      const otherAllowance = Number(input.otherAllowance ?? 0);
      const breakdown = computeSlipBreakdown({
        baseSalary: comp.baseSalary,
        structuralAllowance: comp.structuralAllowance,
        functionalAllowance: comp.functionalAllowance,
        serdosAllowance: comp.serdosAllowance,
        familyAllowance: comp.familyAllowance,
        mealTransportAllowance: comp.mealTransportAllowance,
        teachingHonorAmount,
        otherAllowance,
        bpjsHealthDeduction: comp.bpjsHealthDeduction,
        bpjsEmploymentDeduction: comp.bpjsEmploymentDeduction,
        pph21RatePercent: comp.pph21RatePercent,
        otherDeduction: comp.otherDeduction,
      });

      const existingIdx = this.payrollSlips.findIndex(
        (s) => s.employeeId === emp.employeeId && s.periodMonth === periodMonth,
      );
      if (existingIdx >= 0 && this.payrollSlips[existingIdx].status !== 'DRAFT') {
        continue;
      }

      const slip: PayrollSlipDto = {
        id:
          existingIdx >= 0
            ? this.payrollSlips[existingIdx].id
            : `slip-${Date.now()}-${this.payrollSlips.length + 1}`,
        slipNumber:
          existingIdx >= 0
            ? this.payrollSlips[existingIdx].slipNumber
            : formatSlipNumber(periodMonth, this.payrollSlips.length + 1),
        employeeId: emp.employeeId,
        periodMonth,
        employeeNameSnapshot: emp.fullNameWithTitles,
        nidnNipSnapshot: emp.nidnOrNip,
        unitNameSnapshot: emp.homebaseUnitName ?? 'Universitas Nusantara',
        positionSummarySnapshot:
          emp.activePositions.map((p) => `${p.positionName} (${p.scopeUnitName})`).join('; ') ||
          emp.academicRank ||
          emp.employeeKind ||
          'Pegawai Kampus',
        bankNameSnapshot: emp.bankName ?? null,
        bankAccountSnapshot: emp.bankAccountNumber ?? null,
        npwpSnapshot: emp.npwp ?? null,
        baseSalary: comp.baseSalary,
        structuralAllowance: comp.structuralAllowance,
        functionalAllowance: comp.functionalAllowance,
        serdosAllowance: comp.serdosAllowance,
        familyAllowance: comp.familyAllowance,
        mealTransportAllowance: comp.mealTransportAllowance,
        teachingHonorAmount,
        otherAllowance,
        grossAmount: breakdown.grossAmount,
        bpjsHealthDeduction: comp.bpjsHealthDeduction,
        bpjsEmploymentDeduction: comp.bpjsEmploymentDeduction,
        pph21Deduction: breakdown.pph21Deduction,
        otherDeduction: comp.otherDeduction,
        totalDeductions: breakdown.totalDeductions,
        netAmount: breakdown.netAmount,
        status: 'DRAFT',
        notes: input.notes?.trim() || null,
        syncedToKeuangan: false,
        generatedAtIso: new Date().toISOString(),
        paidAtIso: null,
      };
      if (existingIdx >= 0) this.payrollSlips[existingIdx] = slip;
      else this.payrollSlips.push(slip);
    }

    return this.listPayrollSlips(periodMonth);
  }

  async updatePayrollSlipStatus(
    slipId: string,
    status: PayrollSlipStatus,
    syncedToKeuangan?: boolean,
  ): Promise<PayrollSlipDto> {
    if (this.usePg()) {
      return this.pgRepo!.updatePayrollSlipStatus(slipId, status, syncedToKeuangan);
    }
    const slip = this.payrollSlips.find((s) => s.id === slipId);
    if (!slip) {
      throw new NotFoundException(`Slip gaji ${slipId} tidak ditemukan.`);
    }
    slip.status = status;
    if (syncedToKeuangan !== undefined) slip.syncedToKeuangan = syncedToKeuangan;
    if (status === 'DIBAYAR') slip.paidAtIso = new Date().toISOString();
    return slip;
  }

  async deletePayrollSlip(slipId: string): Promise<{ deleted: boolean; id: string }> {
    if (this.usePg()) {
      return this.pgRepo!.deletePayrollSlip(slipId);
    }
    const idx = this.payrollSlips.findIndex((s) => s.id === slipId);
    if (idx < 0) {
      throw new NotFoundException(`Slip gaji ${slipId} tidak ditemukan.`);
    }
    if (this.payrollSlips[idx].status !== 'DRAFT') {
      throw new BadRequestException('Hanya slip gaji berstatus DRAFT yang dapat dihapus.');
    }
    this.payrollSlips.splice(idx, 1);
    return { deleted: true, id: slipId };
  }

  private async notifySiakadWebhook(profile: EmployeeMultiRoleProfile): Promise<boolean> {
    const webhookUrl = process.env.SIAKAD_WEBHOOK_URL;
    if (!webhookUrl) {
      return false;
    }

    try {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-api-key': process.env.SERVICE_API_KEY ?? 'kampus-internal-rest-key',
        },
        body: JSON.stringify({
          event: 'sdm.jabatan_role.diperbarui',
          data: profile,
        }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  private toProfile(emp: StoredEmployee, asOfDate = new Date()): EmployeeMultiRoleProfile {
    const todayIso = asOfDate.toISOString().slice(0, 10);
    const activeAssignments = emp.assignments.filter(
      (item) =>
        item.isActive &&
        item.startDate <= todayIso &&
        (item.endDate === null || item.endDate >= todayIso),
    );
    const explicitPrimaryIndex = activeAssignments.findIndex((a) => a.isPrimarySalary);
    const activePositions: ScopedRoleClaim[] = activeAssignments.map((item, index) => {
      const { isActive: _a, ...claim } = item;
      const isPrimarySalary =
        explicitPrimaryIndex >= 0 ? Boolean(item.isPrimarySalary) : index === 0;
      const pos = this.positions.find((p) => p.code === item.positionCode);
      const tariffEntry = this.allowanceTariffs.get(item.positionCode);
      const tariff = pos
        ? {
            positionCode: item.positionCode,
            positionName: item.positionName,
            isStructural: pos.isStructural,
            baseSalarySuggestion: tariffEntry?.baseSalarySuggestion ?? 3500000,
            structuralAllowance: tariffEntry?.structuralAllowance ?? 0,
            notes: tariffEntry?.notes ?? null,
          }
        : undefined;
      const amounts = effectiveAssignmentAmounts(
        claim,
        tariff,
        isPrimarySalary,
        emp.employeeKind === 'TENDIK' ? 3500000 : 4500000,
      );
      return {
        ...claim,
        isPrimarySalary,
        effectiveBaseSalaryAmount: amounts.effectiveBaseSalaryAmount,
        effectiveAllowanceAmount: amounts.effectiveAllowanceAmount,
        effectiveMonthlySalaryAmount:
          amounts.effectiveBaseSalaryAmount + amounts.effectiveAllowanceAmount,
      };
    });

    const docs = this.documents.get(emp.employeeId) ?? [];

    return {
      employeeId: emp.employeeId,
      fullNameWithTitles: emp.fullNameWithTitles,
      nidnOrNip: emp.nidnOrNip,
      nip: emp.nip ?? null,
      nik: emp.nik ?? null,
      nuptk: emp.nuptk ?? null,
      npwp: emp.npwp ?? null,
      email: emp.email ?? null,
      phoneNumber: emp.phoneNumber ?? null,
      placeOfBirth: emp.placeOfBirth ?? null,
      dateOfBirth: emp.dateOfBirth ?? null,
      gender: emp.gender ?? null,
      religion: emp.religion ?? null,
      maritalStatus: emp.maritalStatus ?? null,
      address: emp.address ?? null,
      employeeKind: emp.employeeKind,
      employmentType: emp.employmentType ?? null,
      academicRank: emp.academicRank ?? null,
      golonganPangkat: emp.golonganPangkat ?? null,
      highestEducation: emp.highestEducation ?? null,
      studyField: emp.studyField ?? null,
      serdosNumber: emp.serdosNumber ?? null,
      bpjsKesehatan: emp.bpjsKesehatan ?? null,
      bpjsKetenagakerjaan: emp.bpjsKetenagakerjaan ?? null,
      bankName: emp.bankName ?? null,
      bankAccountNumber: emp.bankAccountNumber ?? null,
      bankAccountHolder: emp.bankAccountHolder ?? null,
      photoDocumentId: emp.photoDocumentId ?? null,
      documentCount: docs.length,
      verifiedDocumentCount: docs.filter((d) => d.verificationStatus === 'TERVERIFIKASI').length,
      homebaseUnitCode: emp.homebaseUnitCode,
      homebaseUnitName: emp.homebaseUnitName,
      employmentStatus: emp.employmentStatus,
      activePositions,
    };
  }
}
