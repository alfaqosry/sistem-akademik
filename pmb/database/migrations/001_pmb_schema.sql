-- 001_pmb_schema.sql (Database mandiri Aplikasi Khusus Pendaftaran / PMB: pmb_db)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS pmb;

CREATE TABLE pmb.admission_waves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(32) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    academic_semester_code VARCHAR(8) NOT NULL,
    registration_fee BIGINT NOT NULL DEFAULT 250000,
    reregistration_fee BIGINT NOT NULL DEFAULT 4500000,
    open_at TIMESTAMPTZ NOT NULL,
    close_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE pmb.applicants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wave_id UUID NOT NULL REFERENCES pmb.admission_waves(id),
    registration_no VARCHAR(32) UNIQUE NOT NULL,
    admission_path VARCHAR(24) NOT NULL CHECK (admission_path IN ('SNBP', 'SNBT', 'MANDIRI', 'RPL', 'PINDAHAN')),
    target_prodi_code VARCHAR(16) NOT NULL, -- referensi kode prodi PDDikti di SIAKAD
    target_prodi_name VARCHAR(150) NOT NULL,
    nik VARCHAR(20) NOT NULL,
    nisn VARCHAR(16),
    full_name VARCHAR(160) NOT NULL,
    email VARCHAR(160) NOT NULL,
    mother_maiden_name VARCHAR(160) NOT NULL, -- wajib validasi PDDikti
    selection_status VARCHAR(32) NOT NULL DEFAULT 'PENDAFTAR'
        CHECK (selection_status IN ('PENDAFTAR', 'LULUS_SELEKSI', 'MENUNGGU_DAFTAR_ULANG', 'TERDAFTAR_NIM', 'TIDAK_LULUS')),
    form_invoice_number VARCHAR(40),
    form_fee_paid BOOLEAN NOT NULL DEFAULT FALSE,
    reregistration_invoice_number VARCHAR(40),
    reregistration_fee_paid BOOLEAN NOT NULL DEFAULT FALSE,
    assigned_nim VARCHAR(32),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE pmb.applicant_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    applicant_id UUID NOT NULL REFERENCES pmb.applicants(id) ON DELETE CASCADE,
    doc_type VARCHAR(32) NOT NULL CHECK (doc_type IN ('KTP', 'KK', 'IJAZAH_SKL', 'RAPOR', 'PAS_FOTO', 'PORTOFOLIO_RPL')),
    object_storage_key VARCHAR(255) NOT NULL,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'MENUNGGU' CHECK (verification_status IN ('MENUNGGU', 'VALID', 'DITOLAK')),
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
