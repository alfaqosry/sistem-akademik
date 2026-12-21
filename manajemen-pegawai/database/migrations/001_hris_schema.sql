-- 001_hris_schema.sql (Database mandiri Aplikasi Khusus Manajemen Dosen & Karyawan: hris_db)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS iam;
CREATE SCHEMA IF NOT EXISTS hris;

CREATE TABLE iam.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sso_subject VARCHAR(128) UNIQUE NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE iam.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    target_app VARCHAR(32) NOT NULL CHECK (target_app IN ('SIAKAD', 'HRIS', 'SLIMS', 'LMS', 'ALL'))
);

CREATE TABLE hris.org_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id UUID REFERENCES hris.org_units(id),
    code VARCHAR(32) UNIQUE NOT NULL,
    name VARCHAR(160) NOT NULL,
    unit_type VARCHAR(24) NOT NULL CHECK (unit_type IN ('UNIVERSITAS', 'FAKULTAS', 'PRODI', 'UNIT', 'BIRO'))
);

CREATE TABLE hris.employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE REFERENCES iam.users(id),
    nip VARCHAR(32) UNIQUE,
    nik VARCHAR(20) UNIQUE NOT NULL,
    nidn_nidk_nuptk VARCHAR(24) UNIQUE,
    full_name_with_titles VARCHAR(200) NOT NULL,
    employee_kind VARCHAR(24) NOT NULL CHECK (employee_kind IN ('DOSEN', 'TENDIK')),
    homebase_unit_id UUID REFERENCES hris.org_units(id),
    employment_status VARCHAR(24) NOT NULL CHECK (employment_status IN ('AKTIF', 'TUGAS_BELAJAR', 'CUTI', 'PENSIUN', 'NON_AKTIF')),
    academic_rank VARCHAR(48),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE hris.positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(48) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    is_structural BOOLEAN NOT NULL DEFAULT FALSE,
    bkd_sks_equivalence NUMERIC(4,2) NOT NULL DEFAULT 0
);

-- 1 orang pegawai/dosen dapat memegang banyak jabatan aktif sekaligus berdasarkan SK dan cakupan unit
CREATE TABLE hris.position_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES hris.employees(id),
    position_id UUID NOT NULL REFERENCES hris.positions(id),
    scope_type VARCHAR(24) NOT NULL CHECK (scope_type IN ('UNIVERSITAS', 'FAKULTAS', 'PRODI', 'UNIT')),
    scope_unit_id UUID REFERENCES hris.org_units(id),
    sk_number VARCHAR(80) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_assignment_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX idx_pos_assign_active ON hris.position_assignments (employee_id, is_active, start_date, end_date);

CREATE TABLE hris.position_role_mappings (
    position_id UUID NOT NULL REFERENCES hris.positions(id),
    role_id UUID NOT NULL REFERENCES iam.roles(id),
    PRIMARY KEY (position_id, role_id)
);

-- Catatan realisasi mengajar yang diterima dari SIAKAD lewat REST API untuk bahan BKD & payroll
CREATE TABLE hris.teaching_realizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES hris.employees(id),
    semester_code VARCHAR(8) NOT NULL,
    course_code VARCHAR(24) NOT NULL,
    sks NUMERIC(4,2) NOT NULL,
    sessions_completed INT NOT NULL DEFAULT 0,
    source_system VARCHAR(32) NOT NULL DEFAULT 'SIAKAD_REST',
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
