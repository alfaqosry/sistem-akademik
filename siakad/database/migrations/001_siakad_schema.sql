-- 001_siakad_schema.sql (Database mandiri SIAKAD: siakad_db)
-- Data pegawai & data keuangan tidak disimpan sebagai master di sini; terhubung lewat REST API & cache sinkronisasi
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SCHEMA IF NOT EXISTS master;
CREATE SCHEMA IF NOT EXISTS pmb;
CREATE SCHEMA IF NOT EXISTS academic;
CREATE SCHEMA IF NOT EXISTS integration;

CREATE TABLE master.study_programs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_hris_unit_id UUID UNIQUE,
    pddikti_prodi_code VARCHAR(16) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    degree_level VARCHAR(16) NOT NULL CHECK (degree_level IN ('D3', 'D4', 'S1', 'S2', 'S3', 'PROFESI')),
    max_study_semesters INT NOT NULL DEFAULT 14
);

CREATE TABLE master.semesters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pddikti_semester_code VARCHAR(5) UNIQUE NOT NULL,
    name VARCHAR(64) NOT NULL,
    semester_type VARCHAR(16) NOT NULL CHECK (semester_type IN ('GANJIL', 'GENAP', 'ANTARA')),
    krs_start_at TIMESTAMPTZ NOT NULL,
    krs_end_at TIMESTAMPTZ NOT NULL,
    grade_lock_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE integration.hris_employee_cache (
    external_employee_id VARCHAR(64) PRIMARY KEY,
    nidn_or_nip VARCHAR(32) NOT NULL,
    full_name_with_titles VARCHAR(200) NOT NULL,
    employment_status VARCHAR(24) NOT NULL,
    active_positions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE integration.finance_clearance_cache (
    nim VARCHAR(32) NOT NULL,
    semester_code VARCHAR(8) NOT NULL,
    is_cleared BOOLEAN NOT NULL DEFAULT FALSE,
    reason VARCHAR(64) NOT NULL,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (nim, semester_code)
);

CREATE TABLE pmb.applicants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    registration_no VARCHAR(32) UNIQUE NOT NULL,
    admission_path VARCHAR(24) NOT NULL CHECK (admission_path IN ('SNBP', 'SNBT', 'MANDIRI', 'RPL', 'PINDAHAN')),
    target_study_program_id UUID NOT NULL REFERENCES master.study_programs(id),
    nik VARCHAR(20) NOT NULL,
    nisn VARCHAR(16),
    full_name VARCHAR(160) NOT NULL,
    email VARCHAR(160) NOT NULL,
    mother_maiden_name VARCHAR(160) NOT NULL,
    selection_status VARCHAR(24) NOT NULL DEFAULT 'PENDAFTAR' CHECK (selection_status IN ('PENDAFTAR', 'LULUS', 'TIDAK_LULUS', 'TERDAFTAR_NIM')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE academic.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sso_subject VARCHAR(128) UNIQUE NOT NULL,
    nim VARCHAR(32) UNIQUE NOT NULL,
    study_program_id UUID NOT NULL REFERENCES master.study_programs(id),
    admission_semester_id UUID NOT NULL REFERENCES master.semesters(id),
    advisor_external_employee_id VARCHAR(64),
    nik VARCHAR(20) NOT NULL,
    nisn VARCHAR(16),
    full_name VARCHAR(160) NOT NULL,
    mother_maiden_name VARCHAR(160) NOT NULL,
    ukt_group INT,
    is_kip_kuliah BOOLEAN NOT NULL DEFAULT FALSE,
    current_status VARCHAR(24) NOT NULL CHECK (current_status IN ('AKTIF', 'CUTI', 'NON_AKTIF', 'LULUS', 'DO', 'MENGUNDURKAN_DIRI')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE academic.student_semester_statuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES academic.students(id),
    semester_id UUID NOT NULL REFERENCES master.semesters(id),
    status VARCHAR(24) NOT NULL CHECK (status IN ('AKTIF', 'CUTI', 'NON_AKTIF', 'KAMPUS_MERDEKA', 'LULUS')),
    ips NUMERIC(3,2) NOT NULL DEFAULT 0.00,
    ipk NUMERIC(3,2) NOT NULL DEFAULT 0.00,
    semester_sks INT NOT NULL DEFAULT 0,
    cumulative_sks INT NOT NULL DEFAULT 0,
    max_allowed_sks INT NOT NULL DEFAULT 24,
    UNIQUE (student_id, semester_id)
);

CREATE TABLE academic.class_offerings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    semester_id UUID NOT NULL REFERENCES master.semesters(id),
    study_program_id UUID NOT NULL REFERENCES master.study_programs(id),
    course_code VARCHAR(24) NOT NULL,
    course_name VARCHAR(160) NOT NULL,
    sks INT NOT NULL CHECK (sks > 0),
    class_name VARCHAR(16) NOT NULL,
    lecturer_external_employee_id VARCHAR(64) NOT NULL,
    capacity INT NOT NULL CHECK (capacity > 0),
    enrolled_count INT NOT NULL DEFAULT 0 CHECK (enrolled_count <= capacity)
);

CREATE TABLE academic.krs_headers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES academic.students(id),
    semester_id UUID NOT NULL REFERENCES master.semesters(id),
    approval_status VARCHAR(24) NOT NULL CHECK (approval_status IN ('DRAFT', 'DIAJUKAN', 'DISETUJUI_PA', 'DITOLAK')),
    approved_by_external_employee_id VARCHAR(64),
    approved_at TIMESTAMPTZ,
    total_sks INT NOT NULL DEFAULT 0 CHECK (total_sks <= 24),
    UNIQUE (student_id, semester_id)
);

CREATE TABLE academic.krs_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    krs_header_id UUID NOT NULL REFERENCES academic.krs_headers(id) ON DELETE CASCADE,
    class_offering_id UUID NOT NULL REFERENCES academic.class_offerings(id),
    is_mbkm_conversion BOOLEAN NOT NULL DEFAULT FALSE,
    numeric_score NUMERIC(5,2),
    letter_grade VARCHAR(4),
    grade_point NUMERIC(3,2),
    is_grade_locked BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (krs_header_id, class_offering_id)
);

CREATE TABLE academic.graduations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID UNIQUE NOT NULL REFERENCES academic.students(id),
    yudisium_decree_number VARCHAR(80) NOT NULL,
    yudisium_date DATE NOT NULL,
    final_ipk NUMERIC(3,2) NOT NULL,
    total_sks INT NOT NULL,
    pisn_number VARCHAR(64) UNIQUE,
    skpi_document_key VARCHAR(255),
    is_slims_cleared BOOLEAN NOT NULL DEFAULT FALSE,
    is_finance_cleared BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE integration.outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type VARCHAR(48) NOT NULL,
    aggregate_id UUID NOT NULL,
    event_name VARCHAR(96) NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED')),
    retry_count INT NOT NULL DEFAULT 0,
    next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);

CREATE TABLE integration.lms_course_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_offering_id UUID NOT NULL REFERENCES academic.class_offerings(id),
    lms_mode VARCHAR(24) NOT NULL CHECK (lms_mode IN ('GOOGLE_CLASSROOM', 'INTERNAL_LMS')),
    external_course_id VARCHAR(128) NOT NULL,
    external_course_link TEXT,
    last_synced_at TIMESTAMPTZ,
    UNIQUE (class_offering_id, lms_mode)
);

CREATE TABLE integration.slims_clearance_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES academic.students(id),
    purpose VARCHAR(24) NOT NULL CHECK (purpose IN ('CUTI', 'PINDAH', 'YUDISIUM')),
    is_cleared BOOLEAN NOT NULL,
    unreturned_books_count INT NOT NULL DEFAULT 0,
    unpaid_fines_amount BIGINT NOT NULL DEFAULT 0,
    raw_response JSONB,
    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE integration.pddikti_sync_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    semester_id UUID NOT NULL REFERENCES master.semesters(id),
    entity_type VARCHAR(32) NOT NULL,
    entity_id UUID NOT NULL,
    checkpoint INT NOT NULL CHECK (checkpoint IN (1, 2)),
    sync_status VARCHAR(24) NOT NULL DEFAULT 'QUEUED' CHECK (sync_status IN ('QUEUED', 'VALIDATED', 'SYNCED', 'ERROR')),
    error_message TEXT,
    last_synced_at TIMESTAMPTZ
);
