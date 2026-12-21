-- 001_keuangan_schema.sql (Database mandiri Aplikasi Khusus Keuangan: keuangan_db)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS finance;

CREATE TABLE finance.fee_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(32) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    default_amount BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE finance.invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(40) UNIQUE NOT NULL,
    external_student_nim VARCHAR(32),
    external_applicant_reg_no VARCHAR(32),
    customer_name VARCHAR(160) NOT NULL,
    semester_code VARCHAR(8) NOT NULL,
    invoice_kind VARCHAR(24) NOT NULL CHECK (invoice_kind IN ('PMB_FORM', 'DAFTAR_ULANG', 'UKT_SPP', 'SKS', 'WISUDA', 'LAINNYA')),
    total_amount BIGINT NOT NULL CHECK (total_amount > 0),
    paid_amount BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL CHECK (status IN ('UNPAID', 'PARTIAL', 'PAID', 'EXPIRED', 'CANCELLED')),
    due_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_invoice_owner CHECK (external_student_nim IS NOT NULL OR external_applicant_reg_no IS NOT NULL)
);

CREATE TABLE finance.dispensations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES finance.invoices(id),
    approved_by_sso_subject VARCHAR(128) NOT NULL,
    reason TEXT NOT NULL,
    allow_krs BOOLEAN NOT NULL DEFAULT TRUE,
    allow_exam BOOLEAN NOT NULL DEFAULT FALSE,
    valid_until DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE finance.payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES finance.invoices(id),
    payment_mode VARCHAR(20) NOT NULL CHECK (payment_mode IN ('MOCK', 'BRI_SANDBOX', 'BRI_PRODUCTION')),
    channel VARCHAR(32) NOT NULL DEFAULT 'BRIVA',
    virtual_account_no VARCHAR(32) NOT NULL,
    idempotency_key VARCHAR(128) UNIQUE NOT NULL,
    external_trx_id VARCHAR(128),
    amount BIGINT NOT NULL CHECK (amount > 0),
    status VARCHAR(24) NOT NULL CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'EXPIRED')),
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE finance.payment_gateway_logs (
    id BIGSERIAL PRIMARY KEY,
    payment_transaction_id UUID REFERENCES finance.payment_transactions(id),
    payment_mode VARCHAR(20) NOT NULL,
    direction VARCHAR(12) NOT NULL CHECK (direction IN ('OUTBOUND', 'WEBHOOK')),
    endpoint VARCHAR(255) NOT NULL,
    http_status INT,
    request_payload JSONB,
    response_payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pengajuan pencairan gaji/honor mengajar yang dikirim dari aplikasi manajemen-pegawai via REST API
CREATE TABLE finance.honor_payout_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_employee_id VARCHAR(64) NOT NULL,
    employee_name VARCHAR(160) NOT NULL,
    semester_code VARCHAR(8) NOT NULL,
    total_amount BIGINT NOT NULL CHECK (total_amount > 0),
    status VARCHAR(24) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'PAID', 'REJECTED')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ
);
