-- 005_hris_payroll_allowances.sql: Manajemen Gaji Pokok, Tunjangan Jabatan/Fungsional/Serdos, Potongan BPJS/PPh21, dan Slip Gaji Bulanan

-- 1. Master standar tunjangan jabatan struktural & fungsional kampus
CREATE TABLE IF NOT EXISTS hris.position_allowance_tariffs (
    position_code VARCHAR(48) PRIMARY KEY REFERENCES hris.positions(code) ON DELETE CASCADE,
    base_salary_suggestion NUMERIC(14,2) NOT NULL DEFAULT 3500000,
    structural_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    notes TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO hris.position_allowance_tariffs (position_code, base_salary_suggestion, structural_allowance, notes)
VALUES
    ('JAB_REKTOR',       6500000, 12000000, 'Tunjangan jabatan pimpinan tertinggi Universitas'),
    ('JAB_WAREK_1',      6000000,  8500000, 'Tunjangan Wakil Rektor Bidang Akademik & Riset'),
    ('JAB_WAREK_2',      6000000,  8500000, 'Tunjangan Wakil Rektor Bidang SDM & Keuangan'),
    ('JAB_WAREK_3',      6000000,  8500000, 'Tunjangan Wakil Rektor Bidang Kemahasiswaan & Kerjasama'),
    ('JAB_KABIRO',       5000000,  4500000, 'Tunjangan Kepala Biro BAAK / BAUK'),
    ('JAB_DEKAN',        5500000,  5500000, 'Tunjangan Dekan Fakultas'),
    ('JAB_WADEK',        5000000,  3500000, 'Tunjangan Wakil Dekan Fakultas'),
    ('JAB_KETUA_LPM',    5000000,  4000000, 'Tunjangan Ketua Lembaga Penjaminan Mutu'),
    ('JAB_KETUA_LPPM',   5000000,  4000000, 'Tunjangan Ketua LPPM'),
    ('JAB_KAPRODI',      4500000,  2750000, 'Tunjangan Ketua Program Studi'),
    ('JAB_SEKPRODI',     4200000,  1650000, 'Tunjangan Sekretaris Program Studi'),
    ('JAB_KABAG',        4200000,  2500000, 'Tunjangan Kepala Bagian'),
    ('JAB_KASUBAG',      3800000,  1500000, 'Tunjangan Kepala Subbagian'),
    ('JAB_KEPALA_UNIT',  4200000,  2200000, 'Tunjangan Kepala Unit / UPT'),
    ('JAB_TIM_PMB',      4000000,  1250000, 'Tunjangan Panitia Penerimaan Mahasiswa Baru'),
    ('JAB_DOSEN_TETAP',  4000000,        0, 'Dosen Tetap Prodi (tunjangan mengikuti fungsional & Serdos)'),
    ('JAB_STAF_KEUANGAN',3500000,   500000, 'Staf Pengelola Keuangan & Bendahara'),
    ('JAB_STAF_ADMIN',   3300000,   350000, 'Staf Administrasi & Tenaga Kependidikan')
ON CONFLICT (position_code) DO NOTHING;

-- 2. Profil Gaji & Tunjangan Tetap per Pegawai / Dosen
CREATE TABLE IF NOT EXISTS hris.employee_compensations (
    employee_id UUID PRIMARY KEY REFERENCES hris.employees(id) ON DELETE CASCADE,
    base_salary NUMERIC(14,2) NOT NULL DEFAULT 3500000,
    structural_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    functional_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    serdos_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    family_allowance NUMERIC(14,2) NOT NULL DEFAULT 0,
    meal_transport_allowance NUMERIC(14,2) NOT NULL DEFAULT 600000,
    honor_per_sks_rate NUMERIC(14,2) NOT NULL DEFAULT 150000,
    bpjs_health_deduction NUMERIC(14,2) NOT NULL DEFAULT 50000,
    bpjs_employment_deduction NUMERIC(14,2) NOT NULL DEFAULT 100000,
    pph21_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 5.00,
    other_deduction NUMERIC(14,2) NOT NULL DEFAULT 0,
    notes TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default kompensasi untuk pegawai yang sudah ada
INSERT INTO hris.employee_compensations (
    employee_id, base_salary, structural_allowance, functional_allowance,
    serdos_allowance, family_allowance, meal_transport_allowance,
    honor_per_sks_rate, bpjs_health_deduction, bpjs_employment_deduction, pph21_rate_percent
)
SELECT
    e.id,
    CASE WHEN e.employee_kind = 'DOSEN' THEN 4500000 ELSE 3500000 END,
    COALESCE((
        SELECT MAX(t.structural_allowance)
        FROM hris.position_assignments pa
        JOIN hris.positions p ON p.id = pa.position_id
        JOIN hris.position_allowance_tariffs t ON t.position_code = p.code
        WHERE pa.employee_id = e.id AND pa.is_active = TRUE
    ), 0),
    CASE
        WHEN e.academic_rank ILIKE '%Guru Besar%' THEN 3000000
        WHEN e.academic_rank ILIKE '%Lektor Kepala%' THEN 2000000
        WHEN e.academic_rank ILIKE '%Lektor%' THEN 1200000
        WHEN e.academic_rank ILIKE '%Asisten Ahli%' THEN 750000
        ELSE 400000
    END,
    CASE WHEN COALESCE(NULLIF(TRIM(e.serdos_number), ''), NULL) IS NOT NULL THEN 3500000 ELSE 0 END,
    450000,
    750000,
    175000,
    75000,
    125000,
    5.00
FROM hris.employees e
ON CONFLICT (employee_id) DO NOTHING;

-- 3. Slip Gaji Bulanan (Payroll Ledger per Periode YYYY-MM)
CREATE TABLE IF NOT EXISTS hris.payroll_slips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slip_number VARCHAR(48) UNIQUE NOT NULL,
    employee_id UUID NOT NULL REFERENCES hris.employees(id) ON DELETE CASCADE,
    period_month VARCHAR(7) NOT NULL, -- format: YYYY-MM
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
    status VARCHAR(24) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'DISETUJUI', 'DIAJUKAN_KEUANGAN', 'DIBAYAR')),
    notes TEXT,
    synced_to_keuangan BOOLEAN NOT NULL DEFAULT FALSE,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ,
    UNIQUE (employee_id, period_month)
);

CREATE INDEX IF NOT EXISTS idx_payroll_slips_period ON hris.payroll_slips (period_month, status);
