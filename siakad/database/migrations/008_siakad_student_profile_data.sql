-- Data diri lengkap mahasiswa (Formulir A-F) dan berkas pendukung.
-- Data induk (NIM, nama sesuai ijazah, NIK, prodi, dosen PA, status PDDIKTI) tetap
-- berasal dari academic.students dan tidak bisa diubah mahasiswa lewat sini.

CREATE TABLE IF NOT EXISTS academic.student_profile_data (
    nim VARCHAR(32) PRIMARY KEY REFERENCES academic.students(nim) ON DELETE CASCADE,
    -- A. Biodata
    kk_number VARCHAR(32),
    nik VARCHAR(20),
    gender VARCHAR(16),
    place_of_birth VARCHAR(120),
    date_of_birth DATE,
    religion VARCHAR(40),
    whatsapp_number VARCHAR(32),
    mobile_number VARCHAR(32),
    email VARCHAR(160),
    citizenship VARCHAR(60) DEFAULT 'INDONESIA',
    bpjs_kis_number VARCHAR(48),
    -- B. Alamat
    address_street TEXT,
    rt VARCHAR(8),
    rw VARCHAR(8),
    hamlet VARCHAR(80),
    village VARCHAR(120),
    district VARCHAR(120),
    city VARCHAR(120),
    province VARCHAR(120),
    postal_code VARCHAR(12),
    residence_type VARCHAR(40),
    transportation VARCHAR(80),
    -- C. Keluarga
    mother_name VARCHAR(160),
    mother_nik VARCHAR(20),
    mother_date_of_birth DATE,
    mother_education VARCHAR(80),
    mother_occupation VARCHAR(120),
    mother_income BIGINT,
    father_name VARCHAR(160),
    father_nik VARCHAR(20),
    father_date_of_birth DATE,
    father_education VARCHAR(80),
    father_occupation VARCHAR(120),
    father_income BIGINT,
    family_contact_phone VARCHAR(32),
    -- D. Sekolah
    nisn VARCHAR(16),
    diploma_number VARCHAR(64),
    diploma_date DATE,
    high_school_origin VARCHAR(160),
    -- E. Data pekerjaan
    is_working BOOLEAN NOT NULL DEFAULT FALSE,
    workplace_name VARCHAR(160),
    monthly_takehome_pay BIGINT,
    -- F. Riwayat pendidikan (pengisian mahasiswa, bukan data induk)
    previous_university VARCHAR(160),
    previous_faculty VARCHAR(160),
    previous_study_program VARCHAR(160),
    previous_degree_level VARCHAR(40),
    previous_entry_status VARCHAR(60),
    previous_entry_semester VARCHAR(32),
    previous_entry_date DATE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by VARCHAR(128)
);

CREATE TABLE IF NOT EXISTS academic.student_profile_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nim VARCHAR(32) NOT NULL REFERENCES academic.students(nim) ON DELETE CASCADE,
    document_type VARCHAR(32) NOT NULL CHECK (document_type IN (
        'PHOTO', 'KTP', 'KK', 'DIPLOMA', 'KIS', 'OTHER'
    )),
    file_name VARCHAR(255) NOT NULL,
    content_type VARCHAR(128),
    storage_key VARCHAR(512) NOT NULL,
    file_data BYTEA,
    file_size BIGINT,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED')),
    rejection_reason TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verified_at TIMESTAMPTZ,
    verified_by VARCHAR(128),
    UNIQUE (nim, document_type)
);
