-- 002_keuangan_payroll_slips.sql
-- Slip gaji pegawai/dosen diterbitkan oleh BAUK Keuangan.
-- Master gaji & tunjangan tetap di SIMPEG (hris.employee_compensations); BAUK hanya menyimpan snapshot slip.

CREATE TABLE IF NOT EXISTS finance.payroll_slips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slip_number VARCHAR(48) UNIQUE NOT NULL,
    employee_id VARCHAR(64) NOT NULL,
    period_month VARCHAR(7) NOT NULL,
    employee_name_snapshot VARCHAR(200) NOT NULL,
    nidn_nip_snapshot VARCHAR(40) NOT NULL,
    unit_name_snapshot VARCHAR(160),
    position_summary_snapshot TEXT,
    bank_name_snapshot VARCHAR(60),
    bank_account_snapshot VARCHAR(60),
    npwp_snapshot VARCHAR(40),
    base_salary NUMERIC(14,2) NOT NULL DEFAULT 0,
    structural_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    functional_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    serdos_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    family_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    meal_transport_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    teaching_honor_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    other_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    gross_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    bpjs_health_deduction NUMERIC(14,2) NOT NULL DEFAULT 0,
    bpjs_employment_deduction NUMERIC(14,2) NOT NULL DEFAULT 0,
    pph21_deduction NUMERIC(14,2) NOT NULL DEFAULT 0,
    other_deduction NUMERIC(14,2) NOT NULL DEFAULT 0,
    total_deductions NUMERIC(14,2) NOT NULL DEFAULT 0,
    net_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'DISETUJUI', 'DIBAYAR')),
    notes TEXT,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    approved_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,
    UNIQUE (employee_id, period_month)
);

CREATE INDEX IF NOT EXISTS idx_keuangan_payroll_slips_period
    ON finance.payroll_slips (period_month, status);
