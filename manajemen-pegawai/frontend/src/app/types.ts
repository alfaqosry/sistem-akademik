export type NavTab = 'overview' | 'employees' | 'positions' | 'org-units' | 'bkd-honor' | 'payroll';
export type DrawerTab = 'profil' | 'berkas' | 'sk' | 'gaji' | 'bkd';
export type EmploymentStatus = 'AKTIF' | 'TUGAS_BELAJAR' | 'CUTI' | 'PENSIUN' | 'NON_AKTIF';

export type OrgUnitType =
  | 'UNIVERSITAS'
  | 'REKTORAT'
  | 'BIRO'
  | 'BAGIAN'
  | 'SUBBAGIAN'
  | 'FAKULTAS'
  | 'PRODI'
  | 'LEMBAGA'
  | 'UNIT';

export type ScopeType = OrgUnitType;

export type EmployeeDocType =
  | 'PAS_FOTO'
  | 'KTP'
  | 'NPWP'
  | 'IJAZAH_S1'
  | 'IJAZAH_S2'
  | 'IJAZAH_S3'
  | 'SK_CPNS_TETAP'
  | 'SK_JABATAN'
  | 'SERDOS'
  | 'BPJS'
  | 'REKENING'
  | 'LAINNYA';

export type DocVerificationStatus = 'MENUNGGU' | 'TERVERIFIKASI' | 'DITOLAK';

export interface ScopedRoleClaim {
  assignmentId?: string;
  roleCode: string;
  positionCode: string;
  positionName: string;
  skNumber: string;
  scopeType: ScopeType;
  scopeUnitId: string | null;
  scopeUnitName: string;
  startDate?: string;
  endDate?: string | null;
  tupoksi?: string[];
  consideringNotes?: string | null;
  legalBasis?: string | null;
  signerName?: string | null;
  signerTitle?: string | null;
  signerNip?: string | null;
  isPrimarySalary?: boolean;
  baseSalaryAmount?: number | null;
  allowanceAmount?: number | null;
  effectiveBaseSalaryAmount?: number;
  effectiveAllowanceAmount?: number;
  effectiveMonthlySalaryAmount?: number;
}

export interface EmployeeProfile {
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
  employeeKind?: 'DOSEN' | 'TENDIK';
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
  documentCount?: number;
  verifiedDocumentCount?: number;
  homebaseUnitCode?: string | null;
  homebaseUnitName?: string | null;
  employmentStatus: EmploymentStatus;
  activePositions: ScopedRoleClaim[];
}

export interface EmployeeDocumentDto {
  id: string;
  employeeId: string;
  docType: EmployeeDocType;
  title: string;
  documentNumber: string | null;
  issuer: string | null;
  issuedDate: string | null;
  fileName: string;
  contentType: string;
  fileSize: number;
  objectStorageKey: string;
  verificationStatus: DocVerificationStatus;
  notes: string | null;
  uploadedAtIso: string;
}

export interface OrgUnitDto {
  id: string;
  code: string;
  name: string;
  unitType: OrgUnitType;
  parentId?: string | null;
  parentCode?: string | null;
  parentName?: string | null;
  description?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}

export interface PositionMasterDto {
  id: string;
  code: string;
  name: string;
  isStructural: boolean;
  bkdSksEquivalence: number;
  category?: string;
  defaultRoleCode?: string;
  defaultScopeType?: ScopeType;
  parentPositionCode?: string | null;
  sortOrder?: number;
  defaultTupoksi: string[];
  authoritySummary: string | null;
}

export interface TeachingRealizationDto {
  employeeId: string;
  semesterCode: string;
  courseCode: string;
  sks: number;
  sessionsCompleted: number;
}

export interface AssignmentWithEmployee extends ScopedRoleClaim {
  employeeId: string;
  employeeName: string;
  employee: EmployeeProfile;
}

export interface PositionAllowanceTariffDto {
  positionCode: string;
  positionName: string;
  isStructural: boolean;
  baseSalarySuggestion: number;
  structuralAllowance: number;
  notes: string | null;
}

export interface AssignmentSalaryDto {
  assignmentId?: string;
  skNumber: string;
  positionCode: string;
  positionName: string;
  scopeUnitName: string;
  isPrimarySalary: boolean;
  explicitBaseSalaryAmount: number | null;
  explicitAllowanceAmount: number | null;
  effectiveBaseSalaryAmount: number;
  effectiveAllowanceAmount: number;
  monthlySalaryAmount: number;
}

export interface EmployeeCompensationDto {
  employeeId: string;
  employeeName: string;
  nidnOrNip: string;
  employeeKind: 'DOSEN' | 'TENDIK';
  academicRank: string | null;
  serdosNumber: string | null;
  homebaseUnitName: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  npwp: string | null;
  activePositionNames: string[];
  skSalaries: AssignmentSalaryDto[];
  baseSalary: number;
  structuralAllowance: number;
  functionalAllowance: number;
  serdosAllowance: number;
  familyAllowance: number;
  mealTransportAllowance: number;
  honorPerSksRate: number;
  bpjsHealthDeduction: number;
  bpjsEmploymentDeduction: number;
  pph21RatePercent: number;
  otherDeduction: number;
  estimatedGross: number;
  estimatedDeductions: number;
  estimatedNet: number;
  notes: string | null;
  updatedAtIso: string;
}

export type PayrollSlipStatus =
  | 'DRAFT'
  | 'DISETUJUI'
  | 'DIAJUKAN_KEUANGAN'
  | 'DIBAYAR';

export interface PayrollSlipDto {
  id: string;
  slipNumber: string;
  employeeId: string;
  periodMonth: string;
  employeeNameSnapshot: string;
  nidnNipSnapshot: string;
  unitNameSnapshot: string | null;
  positionSummarySnapshot: string | null;
  bankNameSnapshot: string | null;
  bankAccountSnapshot: string | null;
  npwpSnapshot: string | null;
  baseSalary: number;
  structuralAllowance: number;
  functionalAllowance: number;
  serdosAllowance: number;
  familyAllowance: number;
  mealTransportAllowance: number;
  teachingHonorAmount: number;
  otherAllowance: number;
  grossAmount: number;
  bpjsHealthDeduction: number;
  bpjsEmploymentDeduction: number;
  pph21Deduction: number;
  otherDeduction: number;
  totalDeductions: number;
  netAmount: number;
  status: PayrollSlipStatus;
  notes: string | null;
  syncedToKeuangan: boolean;
  generatedAtIso: string;
  paidAtIso: string | null;
}

export const ORG_UNIT_TYPES: Array<{ value: OrgUnitType; label: string; suggestedChild?: OrgUnitType }> = [
  { value: 'UNIVERSITAS', label: 'Universitas (Induk)', suggestedChild: 'BIRO' },
  { value: 'REKTORAT', label: 'Rektorat & Pimpinan', suggestedChild: 'UNIT' },
  { value: 'BIRO', label: 'Biro (BAAK / BAUK / SDM)', suggestedChild: 'BAGIAN' },
  { value: 'BAGIAN', label: 'Bagian (Kabag)', suggestedChild: 'SUBBAGIAN' },
  { value: 'SUBBAGIAN', label: 'Subbagian (Kasubag)', suggestedChild: 'SUBBAGIAN' },
  { value: 'FAKULTAS', label: 'Fakultas (Dekanat)', suggestedChild: 'PRODI' },
  { value: 'PRODI', label: 'Program Studi (Kaprodi / Sekprodi)', suggestedChild: 'UNIT' },
  { value: 'LEMBAGA', label: 'Lembaga (LPM / LPPM)', suggestedChild: 'UNIT' },
  { value: 'UNIT', label: 'Unit / UPT Pelaksana Teknis', suggestedChild: 'UNIT' },
];

export const POSITION_CATEGORIES: Array<{ code: string; label: string }> = [
  { code: 'PIMPINAN_UNIVERSITAS', label: 'Pimpinan Universitas (Rektor & Wakil Rektor)' },
  { code: 'BIRO_BAGIAN', label: 'Biro, Bagian & Subbagian (Kabiro, Kabag, Kasubag)' },
  { code: 'FAKULTAS_PRODI', label: 'Fakultas & Program Studi (Dekan, Wadek, Kaprodi, Sekprodi)' },
  { code: 'LEMBAGA_UNIT', label: 'Lembaga & Manajemen Unit / UPT' },
  { code: 'FUNGSIONAL', label: 'Fungsional Dosen & Pelaksana Tendik' },
];

export const ROLE_OPTIONS = [
  { code: 'SUPER_ADMIN', label: 'SUPER_ADMIN — Super Admin Sistem (Profil Kampus)' },
  { code: 'REKTORAT', label: 'REKTORAT — Rektor / Pimpinan Universitas' },
  { code: 'WAREK', label: 'WAREK — Wakil Rektor' },
  { code: 'KABIRO', label: 'KABIRO — Kepala Biro (BAAK / BAUK)' },
  { code: 'KABAG', label: 'KABAG — Kepala Bagian' },
  { code: 'KASUBAG', label: 'KASUBAG — Kepala Subbagian' },
  { code: 'DEKAN', label: 'DEKAN — Dekan Fakultas' },
  { code: 'WADEK', label: 'WADEK — Wakil Dekan Fakultas' },
  { code: 'KAPRODI', label: 'KAPRODI — Ketua Program Studi' },
  { code: 'SEKPRODI', label: 'SEKPRODI — Sekretaris Program Studi' },
  { code: 'LPM', label: 'LPM — Lembaga Penjaminan Mutu' },
  { code: 'LPPM', label: 'LPPM — Penelitian & Pengabdian' },
  { code: 'KEPALA_UNIT', label: 'KEPALA_UNIT — Kepala Unit / UPT' },
  { code: 'PMB', label: 'PMB — Panitia Penerimaan Mahasiswa Baru' },
  { code: 'KEUANGAN', label: 'KEUANGAN — Bendahara / Operator Keuangan' },
  { code: 'ADMIN_AKADEMIK', label: 'ADMIN_AKADEMIK — Operator Akademik' },
  { code: 'HRIS', label: 'HRIS — Operator Kepegawaian (SIMPEG)' },
  { code: 'DOSEN', label: 'DOSEN — Dosen Pengampu / PA' },
  { code: 'TENDIK', label: 'TENDIK — Tenaga Kependidikan / Staf' },
];
