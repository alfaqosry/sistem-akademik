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

export type PositionCategory =
  | 'PIMPINAN_UNIVERSITAS'
  | 'BIRO_BAGIAN'
  | 'FAKULTAS_PRODI'
  | 'LEMBAGA_UNIT'
  | 'FUNGSIONAL';

export type EmploymentStatus =
  | 'AKTIF'
  | 'TUGAS_BELAJAR'
  | 'CUTI'
  | 'PENSIUN'
  | 'NON_AKTIF';

export type EmployeeKind = 'DOSEN' | 'TENDIK';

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

export interface EmployeeMultiRoleProfile {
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
  employeeKind?: EmployeeKind;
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

export interface CreateEmployeeDto {
  externalCode?: string;
  nip?: string;
  nik: string;
  nidnOrNip?: string;
  nuptk?: string;
  npwp?: string;
  fullNameWithTitles: string;
  email: string;
  phoneNumber?: string;
  placeOfBirth?: string;
  dateOfBirth?: string;
  gender?: 'L' | 'P';
  religion?: string;
  maritalStatus?: string;
  address?: string;
  employeeKind: EmployeeKind;
  employmentType?: string;
  homebaseUnitCode?: string;
  academicRank?: string;
  golonganPangkat?: string;
  highestEducation?: string;
  studyField?: string;
  serdosNumber?: string;
  bpjsKesehatan?: string;
  bpjsKetenagakerjaan?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankAccountHolder?: string;
  employmentStatus?: EmploymentStatus;
  /** Komponen gaji awal saat rekrutmen (opsional, diinput Biro Kepegawaian). */
  baseSalary?: number;
  structuralAllowance?: number;
  functionalAllowance?: number;
  initialCompensationNotes?: string;
}

export interface UpdateEmployeeProfileDto {
  fullNameWithTitles?: string;
  email?: string;
  nip?: string | null;
  nik?: string;
  nidnOrNip?: string | null;
  nuptk?: string | null;
  npwp?: string | null;
  phoneNumber?: string | null;
  placeOfBirth?: string | null;
  dateOfBirth?: string | null;
  gender?: 'L' | 'P' | null;
  religion?: string | null;
  maritalStatus?: string | null;
  address?: string | null;
  employeeKind?: EmployeeKind;
  employmentType?: string | null;
  homebaseUnitCode?: string | null;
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
}

export interface AssignPositionDto {
  positionCode: string;
  positionName: string;
  roleCode: string;
  skNumber: string;
  scopeType: ScopeType;
  scopeUnitId: string | null;
  scopeUnitName: string;
  startDate: string;
  endDate?: string | null;
  tupoksi?: string[];
  consideringNotes?: string;
  legalBasis?: string;
  signerName?: string;
  signerTitle?: string;
  signerNip?: string;
  isPrimarySalary?: boolean;
  baseSalaryAmount?: number | null;
  allowanceAmount?: number | null;
}

export interface UpdateAssignmentSalaryDto {
  monthlySalaryAmount?: number | null;
  baseSalaryAmount?: number | null;
  allowanceAmount?: number | null;
  isPrimarySalary?: boolean;
}

export interface UpdateAssignmentTupoksiDto {
  tupoksi: string[];
  consideringNotes?: string;
  legalBasis?: string;
  signerName?: string;
  signerTitle?: string;
  signerNip?: string;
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

export interface UpsertOrgUnitDto {
  code: string;
  name: string;
  unitType: OrgUnitType;
  parentCode?: string | null;
  description?: string;
  sortOrder?: number;
  isActive?: boolean;
}

export type AutoGenerateOrgMode =
  | 'STANDARD_KAMPUS'
  | 'FAKULTAS_PRODI'
  | 'BIRO_BAGIAN';

export interface AutoGenerateOrgStructureDto {
  mode: AutoGenerateOrgMode;
  universityName?: string;
  parentCode?: string;
  facultyCode?: string;
  facultyName?: string;
  prodiNames?: string[];
  bureauCode?: string;
  bureauName?: string;
  bagianList?: Array<{
    code?: string;
    name: string;
    subbagianNames?: string[];
  }>;
  overwriteExisting?: boolean;
}

export interface AutoGenerateOrgStructureResult {
  mode: AutoGenerateOrgMode;
  createdCount: number;
  skippedCount: number;
  createdUnits: OrgUnitDto[];
  allUnits: OrgUnitDto[];
}

export interface PositionMasterDto {
  id: string;
  code: string;
  name: string;
  isStructural: boolean;
  bkdSksEquivalence: number;
  category: PositionCategory | string;
  defaultRoleCode: string;
  defaultScopeType: ScopeType;
  parentPositionCode: string | null;
  sortOrder: number;
  defaultTupoksi: string[];
  authoritySummary: string | null;
}

export interface UpsertPositionMasterDto {
  code: string;
  name: string;
  isStructural: boolean;
  bkdSksEquivalence: number;
  category?: PositionCategory | string;
  defaultRoleCode?: string;
  defaultScopeType?: ScopeType;
  parentPositionCode?: string | null;
  sortOrder?: number;
  defaultTupoksi: string[];
  authoritySummary?: string;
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

export interface UploadEmployeeDocumentDto {
  docType: EmployeeDocType;
  title: string;
  documentNumber?: string;
  issuer?: string;
  issuedDate?: string;
  fileName?: string;
  contentType?: string;
  contentBase64?: string;
  verificationStatus?: DocVerificationStatus;
  notes?: string;
}

export interface TeachingRealizationDto {
  employeeId: string;
  semesterCode: string;
  courseCode: string;
  sks: number;
  sessionsCompleted: number;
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

export interface PositionAllowanceTariffDto {
  positionCode: string;
  positionName: string;
  isStructural: boolean;
  baseSalarySuggestion: number;
  structuralAllowance: number;
  notes: string | null;
}

export interface UpsertPositionAllowanceTariffDto {
  positionCode: string;
  baseSalarySuggestion: number;
  structuralAllowance: number;
  notes?: string;
}

export interface EmployeeCompensationDto {
  employeeId: string;
  employeeName: string;
  nidnOrNip: string;
  employeeKind: EmployeeKind;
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

export interface UpsertEmployeeCompensationDto {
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
  notes?: string;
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

export interface GeneratePayrollDto {
  periodMonth: string;
  employeeId?: string;
  teachingHonorAmount?: number;
  otherAllowance?: number;
  notes?: string;
}

/**
 * Sumber data penggajian untuk BAUK Keuangan.
 * SIMPEG tetap pemilik master gaji & tunjangan pegawai; BAUK hanya menerbitkan slip.
 */
export interface PayrollSourceDto {
  employeeId: string;
  employeeName: string;
  nidnOrNip: string;
  employeeKind: EmployeeKind;
  employmentStatus: EmploymentStatus;
  unitName: string | null;
  positionSummary: string;
  activePositionNames: string[];
  skSalaries: AssignmentSalaryDto[];
  bankName: string | null;
  bankAccountNumber: string | null;
  npwp: string | null;
  baseSalary: number;
  structuralAllowance: number;
  functionalAllowance: number;
  serdosAllowance: number;
  familyAllowance: number;
  mealTransportAllowance: number;
  honorPerSksRate: number;
  teachingSks: number;
  teachingHonorAmount: number;
  bpjsHealthDeduction: number;
  bpjsEmploymentDeduction: number;
  pph21RatePercent: number;
  otherDeduction: number;
  notes: string | null;
}
