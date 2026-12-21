-- 003_keuangan_payroll_auto_bri.sql
-- Pembayaran gaji otomatis bulanan dengan simulasi transfer ke BRI.

CREATE TABLE IF NOT EXISTS finance.payroll_settings (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
    auto_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    pay_day INTEGER NOT NULL DEFAULT 25 CHECK (pay_day BETWEEN 1 AND 28),
    pay_hour INTEGER NOT NULL DEFAULT 8 CHECK (pay_hour BETWEEN 0 AND 23),
    payment_mode VARCHAR(20) NOT NULL DEFAULT 'MOCK',
    last_run_period VARCHAR(7),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO finance.payroll_settings (id, auto_enabled, pay_day, pay_hour, payment_mode)
VALUES (TRUE, TRUE, 25, 8, 'MOCK')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS finance.payroll_disbursement_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_reference VARCHAR(64) UNIQUE NOT NULL,
    period_month VARCHAR(7) NOT NULL,
    payment_mode VARCHAR(20) NOT NULL DEFAULT 'MOCK',
    trigger_source VARCHAR(16) NOT NULL DEFAULT 'MANUAL' CHECK (trigger_source IN ('MANUAL', 'JADWAL')),
    status VARCHAR(16) NOT NULL DEFAULT 'DIPROSES' CHECK (status IN ('DIPROSES', 'BERHASIL', 'SEBAGIAN', 'GAGAL')),
    total_employees INTEGER NOT NULL DEFAULT 0,
    total_amount NUMERIC(16,2) NOT NULL DEFAULT 0,
    notes TEXT,
    executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_keuangan_payroll_batches_period
    ON finance.payroll_disbursement_batches (period_month, executed_at DESC);

ALTER TABLE finance.payroll_slips
    ADD COLUMN IF NOT EXISTS disbursement_batch_id UUID REFERENCES finance.payroll_disbursement_batches(id),
    ADD COLUMN IF NOT EXISTS bri_reference_no VARCHAR(64),
    ADD COLUMN IF NOT EXISTS disbursed_at TIMESTAMPTZ;
