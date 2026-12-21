import {
  AssignmentSalaryDto,
  EmployeeMultiRoleProfile,
  PayrollSlipDto,
  PositionAllowanceTariffDto,
  UpsertEmployeeCompensationDto,
} from './hris.types';

export function suggestFunctionalAllowance(
  employeeKind: 'DOSEN' | 'TENDIK' | undefined,
  academicRank: string | null | undefined,
): number {
  const rank = (academicRank ?? '').toLowerCase();
  if (rank.includes('guru besar')) return 3000000;
  if (rank.includes('lektor kepala')) return 2000000;
  if (rank.includes('lektor')) return 1200000;
  if (rank.includes('asisten ahli')) return 750000;
  return employeeKind === 'DOSEN' ? 500000 : 400000;
}

export function effectiveAssignmentAmounts(
  claim: {
    baseSalaryAmount?: number | null;
    allowanceAmount?: number | null;
  },
  tariff: PositionAllowanceTariffDto | undefined,
  isPrimarySalary: boolean,
  fallbackBaseSalary: number,
): { effectiveBaseSalaryAmount: number; effectiveAllowanceAmount: number } {
  const effectiveBaseSalaryAmount = isPrimarySalary
    ? claim.baseSalaryAmount != null
      ? Number(claim.baseSalaryAmount)
      : tariff?.baseSalarySuggestion ?? fallbackBaseSalary
    : 0;
  const effectiveAllowanceAmount =
    claim.allowanceAmount != null
      ? Number(claim.allowanceAmount)
      : tariff?.isStructural
        ? Number(tariff.structuralAllowance || 0)
        : 0;
  return { effectiveBaseSalaryAmount, effectiveAllowanceAmount };
}

export function buildSkSalaryBreakdown(
  profile: EmployeeMultiRoleProfile,
  tariffsByCode: Map<string, PositionAllowanceTariffDto>,
): { baseSalary: number; structuralAllowance: number; skSalaries: AssignmentSalaryDto[] } {
  const fallbackBaseSalary = profile.employeeKind === 'TENDIK' ? 3500000 : 4500000;
  const positions = profile.activePositions ?? [];
  const explicitPrimaryIndex = positions.findIndex((p) => p.isPrimarySalary);
  const primaryIndex = explicitPrimaryIndex >= 0 ? explicitPrimaryIndex : positions.length > 0 ? 0 : -1;

  const skSalaries = positions.map((claim, index) => {
    const isPrimarySalary = index === primaryIndex;
    const tariff = tariffsByCode.get(claim.positionCode);
    const amounts = effectiveAssignmentAmounts(claim, tariff, isPrimarySalary, fallbackBaseSalary);
    return {
      assignmentId: claim.assignmentId,
      skNumber: claim.skNumber,
      positionCode: claim.positionCode,
      positionName: claim.positionName,
      scopeUnitName: claim.scopeUnitName,
      isPrimarySalary,
      explicitBaseSalaryAmount: claim.baseSalaryAmount != null ? Number(claim.baseSalaryAmount) : null,
      explicitAllowanceAmount: claim.allowanceAmount != null ? Number(claim.allowanceAmount) : null,
      effectiveBaseSalaryAmount: amounts.effectiveBaseSalaryAmount,
      effectiveAllowanceAmount: amounts.effectiveAllowanceAmount,
      monthlySalaryAmount:
        amounts.effectiveBaseSalaryAmount + amounts.effectiveAllowanceAmount,
    } satisfies AssignmentSalaryDto;
  });

  return {
    baseSalary:
      primaryIndex >= 0
        ? skSalaries[primaryIndex].effectiveBaseSalaryAmount
        : fallbackBaseSalary,
    structuralAllowance: skSalaries.reduce(
      (sum, item) => sum + item.effectiveAllowanceAmount,
      0,
    ),
    skSalaries,
  };
}

export function buildAutoCompensationInput(
  profile: EmployeeMultiRoleProfile,
  tariffsByCode: Map<string, PositionAllowanceTariffDto>,
  existing?: Partial<UpsertEmployeeCompensationDto>,
): UpsertEmployeeCompensationDto {
  const skBreakdown = buildSkSalaryBreakdown(profile, tariffsByCode);
  let baseSalary = skBreakdown.baseSalary;
  let structuralAllowance = skBreakdown.structuralAllowance;
  // Pegawai tanpa SK aktif tetap boleh memakai gaji awal dari rekrutmen/manual.
  if (profile.activePositions.length === 0 && existing) {
    baseSalary = existing.baseSalary ?? baseSalary;
    structuralAllowance = existing.structuralAllowance ?? structuralAllowance;
  }

  const functionalAllowance = suggestFunctionalAllowance(
    profile.employeeKind,
    profile.academicRank,
  );
  const serdosAllowance = profile.serdosNumber?.trim() ? 3500000 : 0;

  return {
    baseSalary,
    structuralAllowance,
    functionalAllowance,
    serdosAllowance,
    familyAllowance: existing?.familyAllowance ?? 450000,
    mealTransportAllowance: existing?.mealTransportAllowance ?? 750000,
    honorPerSksRate: existing?.honorPerSksRate ?? (profile.employeeKind === 'DOSEN' ? 175000 : 0),
    bpjsHealthDeduction: existing?.bpjsHealthDeduction ?? 75000,
    bpjsEmploymentDeduction: existing?.bpjsEmploymentDeduction ?? 125000,
    pph21RatePercent: existing?.pph21RatePercent ?? 5,
    otherDeduction: existing?.otherDeduction ?? 0,
    notes:
      existing?.notes ??
      'Dihitung otomatis dari jabatan struktural aktif, jenjang akademik, dan status Serdos',
  };
}

export function computeCompensationTotals(comp: {
  baseSalary: number;
  structuralAllowance: number;
  functionalAllowance: number;
  serdosAllowance: number;
  familyAllowance: number;
  mealTransportAllowance: number;
  bpjsHealthDeduction: number;
  bpjsEmploymentDeduction: number;
  pph21RatePercent: number;
  otherDeduction: number;
}) {
  const estimatedGross =
    Number(comp.baseSalary || 0) +
    Number(comp.structuralAllowance || 0) +
    Number(comp.functionalAllowance || 0) +
    Number(comp.serdosAllowance || 0) +
    Number(comp.familyAllowance || 0) +
    Number(comp.mealTransportAllowance || 0);

  const pph21Amount = Math.round((estimatedGross * Number(comp.pph21RatePercent || 0)) / 100);
  const estimatedDeductions =
    Number(comp.bpjsHealthDeduction || 0) +
    Number(comp.bpjsEmploymentDeduction || 0) +
    pph21Amount +
    Number(comp.otherDeduction || 0);
  const estimatedNet = Math.max(0, estimatedGross - estimatedDeductions);

  return { estimatedGross, pph21Amount, estimatedDeductions, estimatedNet };
}

export function computeSlipBreakdown(params: {
  baseSalary: number;
  structuralAllowance: number;
  functionalAllowance: number;
  serdosAllowance: number;
  familyAllowance: number;
  mealTransportAllowance: number;
  teachingHonorAmount: number;
  otherAllowance: number;
  bpjsHealthDeduction: number;
  bpjsEmploymentDeduction: number;
  pph21RatePercent: number;
  otherDeduction: number;
}) {
  const grossAmount =
    Number(params.baseSalary || 0) +
    Number(params.structuralAllowance || 0) +
    Number(params.functionalAllowance || 0) +
    Number(params.serdosAllowance || 0) +
    Number(params.familyAllowance || 0) +
    Number(params.mealTransportAllowance || 0) +
    Number(params.teachingHonorAmount || 0) +
    Number(params.otherAllowance || 0);

  const pph21Deduction = Math.round((grossAmount * Number(params.pph21RatePercent || 0)) / 100);
  const totalDeductions =
    Number(params.bpjsHealthDeduction || 0) +
    Number(params.bpjsEmploymentDeduction || 0) +
    pph21Deduction +
    Number(params.otherDeduction || 0);
  const netAmount = Math.max(0, grossAmount - totalDeductions);

  return { grossAmount, pph21Deduction, totalDeductions, netAmount };
}

export function formatSlipNumber(periodMonth: string, indexOrSeq: number | string): string {
  const cleanPeriod = periodMonth.replace('-', '');
  return `SLIP/${cleanPeriod}/${String(indexOrSeq).padStart(3, '0')}`;
}

export type SlipSortable = Pick<PayrollSlipDto, 'periodMonth' | 'generatedAtIso'>;
