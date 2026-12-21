export type PayrollSlipStatus = 'DRAFT' | 'DISETUJUI' | 'DIBAYAR';

/** Data pegawai + komponen gaji yang dikirim SIMPEG ke BAUK. */
export interface PayrollSource {
  employeeId: string;
  employeeName: string;
  nidnOrNip: string;
  employeeKind: string;
  employmentStatus: string;
  unitName: string | null;
  positionSummary: string;
  activePositionNames: string[];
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

export interface PayrollSlip {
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
  generatedAtIso: string;
  approvedAtIso: string | null;
  paidAtIso: string | null;
  disbursementBatchId: string | null;
  briReferenceNo: string | null;
  disbursedAtIso: string | null;
}

export interface GeneratePayrollDto {
  periodMonth: string;
  employeeId?: string;
  otherAllowance?: number;
  notes?: string;
}

export interface PayrollBreakdown {
  grossAmount: number;
  pph21Deduction: number;
  totalDeductions: number;
  netAmount: number;
}


export interface PayrollSettings {
  autoEnabled: boolean;
  payDay: number;
  payHour: number;
  paymentMode: string;
  lastRunPeriod: string | null;
  updatedAtIso: string;
}

export type PayrollBatchStatus = 'DIPROSES' | 'BERHASIL' | 'SEBAGIAN' | 'GAGAL';

export interface PayrollDisbursementBatch {
  id: string;
  batchReference: string;
  periodMonth: string;
  paymentMode: string;
  triggerSource: 'MANUAL' | 'JADWAL';
  status: PayrollBatchStatus;
  totalEmployees: number;
  totalAmount: number;
  notes: string | null;
  executedAtIso: string;
}

export interface SalaryTransferRequest {
  batchReference: string;
  periodMonth: string;
  employeeId: string;
  employeeName: string;
  bankName: string | null;
  bankAccountNumber: string | null;
  amount: number;
}

export interface SalaryTransferResult {
  referenceNo: string;
  status: 'SUCCESS' | 'FAILED';
  paymentMode: string;
  simulated: boolean;
  message?: string;
}

export interface PayrollRunResult {
  periodMonth: string;
  batch: PayrollDisbursementBatch | null;
  paidCount: number;
  failedCount: number;
  totalAmount: number;
  message: string;
}
