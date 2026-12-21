-- 006_siakad_fase1_kurikulum_data_induk.sql
-- Fase 1 Sistem Akademik Indonesia: master institusi, kurikulum KKNI/OBE,
-- mata kuliah (teori/praktikum/lapangan), CPL-CPMK, prasyarat, ekuivalensi,
-- skala nilai yang diatur kampus, dan kelengkapan Data Induk Mahasiswa.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Master institusi
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS master.institution_profile (
    id INT PRIMARY KEY CHECK (id = 1),
    name VARCHAR(200) NOT NULL,
    pddikti_pt_code VARCHAR(16) UNIQUE,
    address TEXT,
    email VARCHAR(160),
    website VARCHAR(200),
    rector_name VARCHAR(160),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO master.institution_profile (id, name)
VALUES (1, 'Kampus (ubah nama resmi di Data Induk)')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS master.faculties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(32) UNIQUE NOT NULL,
    name VARCHAR(160) NOT NULL,
    dean_external_employee_id VARCHAR(64),
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE master.study_programs
    ADD COLUMN IF NOT EXISTS faculty_id UUID REFERENCES master.faculties(id),
    ADD COLUMN IF NOT EXISTS head_external_employee_id VARCHAR(64),
    ADD COLUMN IF NOT EXISTS accreditation_status VARCHAR(32),
    ADD COLUMN IF NOT EXISTS accreditation_expiry_date DATE,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Fakultas contoh untuk dua prodi existing, bisa diubah/ditambah BAAK.
INSERT INTO master.faculties (code, name, description)
VALUES ('FIK', 'Fakultas Ilmu Komputer', 'Contoh awal. Sesuaikan dengan struktur resmi kampus.')
ON CONFLICT (code) DO NOTHING;

UPDATE master.study_programs sp
SET faculty_id = f.id
FROM master.faculties f
WHERE f.code = 'FIK' AND sp.faculty_id IS NULL;

-- ---------------------------------------------------------------------------
-- Tahun akademik dan kelengkapan semester
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS master.academic_years (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label VARCHAR(32) UNIQUE NOT NULL,
    start_year INT NOT NULL,
    notes TEXT,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (label ~ '^\d{4}/\d{4}$')
);

INSERT INTO master.academic_years (label, start_year, is_active)
VALUES ('2026/2027', 2026, TRUE)
ON CONFLICT (label) DO NOTHING;

ALTER TABLE master.semesters
    ADD COLUMN IF NOT EXISTS academic_year_id UUID REFERENCES master.academic_years(id),
    ADD COLUMN IF NOT EXISTS lecture_start_date DATE,
    ADD COLUMN IF NOT EXISTS lecture_end_date DATE,
    ADD COLUMN IF NOT EXISTS midterm_start_date DATE,
    ADD COLUMN IF NOT EXISTS final_exam_start_date DATE,
    ADD COLUMN IF NOT EXISTS grade_input_start_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS grade_input_end_at TIMESTAMPTZ;

UPDATE master.semesters s
SET academic_year_id = ay.id
FROM master.academic_years ay
WHERE ay.label = '2026/2027' AND s.academic_year_id IS NULL
  AND s.pddikti_semester_code LIKE '2026%';

-- ---------------------------------------------------------------------------
-- Kurikulum KKNI/OBE per prodi dan angkatan
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS master.curricula (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    study_program_id UUID NOT NULL REFERENCES master.study_programs(id) ON DELETE CASCADE,
    code VARCHAR(32) NOT NULL,
    name VARCHAR(200) NOT NULL,
    effective_from_semester_code VARCHAR(5),
    effective_admission_year INT,
    status VARCHAR(16) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'AKTIF', 'NONAKTIF', 'ARSIP')),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (study_program_id, code)
);

CREATE TABLE IF NOT EXISTS master.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_id UUID NOT NULL REFERENCES master.curricula(id) ON DELETE CASCADE,
    code VARCHAR(32) NOT NULL,
    name VARCHAR(200) NOT NULL,
    theory_sks NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (theory_sks >= 0),
    practicum_sks NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (practicum_sks >= 0),
    field_sks NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (field_sks >= 0),
    total_sks NUMERIC(5,2) GENERATED ALWAYS AS (theory_sks + practicum_sks + field_sks) STORED,
    semester_offered INT CHECK (semester_offered IS NULL OR (semester_offered >= 1 AND semester_offered <= 14)),
    course_type VARCHAR(24) NOT NULL DEFAULT 'WAJIB'
        CHECK (course_type IN ('WAJIB', 'PILIHAN', 'TUGAS_AKHIR', 'MBKM')),
    language VARCHAR(32) NOT NULL DEFAULT 'INDONESIA',
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (curriculum_id, code),
    CHECK (theory_sks + practicum_sks + field_sks > 0)
);

-- CPL (Capaian Pembelajaran Lulusan) mengikuti kategori SN-Dikti.
CREATE TABLE IF NOT EXISTS master.learning_outcomes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    curriculum_id UUID NOT NULL REFERENCES master.curricula(id) ON DELETE CASCADE,
    category VARCHAR(32) NOT NULL
        CHECK (category IN ('SIKAP', 'PENGETAHUAN', 'KETERAMPILAN_UMUM', 'KETERAMPILAN_KHUSUS')),
    code VARCHAR(32) NOT NULL,
    description TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (curriculum_id, code)
);

-- CPMK (Capaian Pembelajaran Mata Kuliah) dipetakan ke CPL.
CREATE TABLE IF NOT EXISTS master.course_learning_outcomes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES master.courses(id) ON DELETE CASCADE,
    cpl_id UUID NOT NULL REFERENCES master.learning_outcomes(id) ON DELETE CASCADE,
    code VARCHAR(32) NOT NULL,
    description TEXT NOT NULL,
    weight_percent NUMERIC(5,2) CHECK (weight_percent IS NULL OR (weight_percent >= 0 AND weight_percent <= 100)),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (course_id, code)
);

CREATE TABLE IF NOT EXISTS master.course_prerequisites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES master.courses(id) ON DELETE CASCADE,
    prerequisite_course_id UUID NOT NULL REFERENCES master.courses(id) ON DELETE CASCADE,
    min_grade_point NUMERIC(3,2) NOT NULL DEFAULT 0 CHECK (min_grade_point >= 0 AND min_grade_point <= 4),
    note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (course_id, prerequisite_course_id),
    CHECK (course_id <> prerequisite_course_id)
);

CREATE TABLE IF NOT EXISTS master.course_equivalences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_course_id UUID NOT NULL REFERENCES master.courses(id) ON DELETE CASCADE,
    to_course_id UUID NOT NULL REFERENCES master.courses(id) ON DELETE CASCADE,
    equivalence_percent NUMERIC(5,2) NOT NULL DEFAULT 100 CHECK (equivalence_percent >= 0 AND equivalence_percent <= 100),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (from_course_id, to_course_id),
    CHECK (from_course_id <> to_course_id)
);

-- ---------------------------------------------------------------------------
-- Skala nilai yang diatur kampus
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS master.grade_scales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(160) UNIQUE NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    allow_incomplete BOOLEAN NOT NULL DEFAULT TRUE,
    allow_retake BOOLEAN NOT NULL DEFAULT TRUE,
    effective_from DATE,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS master.grade_scale_bands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    grade_scale_id UUID NOT NULL REFERENCES master.grade_scales(id) ON DELETE CASCADE,
    letter_grade VARCHAR(4) NOT NULL,
    min_score NUMERIC(5,2) NOT NULL CHECK (min_score >= 0 AND min_score <= 100),
    max_score NUMERIC(5,2) NOT NULL CHECK (max_score >= 0 AND max_score <= 100),
    grade_point NUMERIC(3,2) NOT NULL CHECK (grade_point >= 0 AND grade_point <= 4),
    is_passing BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (grade_scale_id, letter_grade),
    CHECK (min_score <= max_score)
);

INSERT INTO master.grade_scales (name, is_default, is_active, allow_incomplete, allow_retake, description)
VALUES ('Skala SN-Dikti (bawaan)', TRUE, TRUE, TRUE, TRUE,
        'Skala awal sama dengan konversi yang dipakai sistem. Sesuaikan dengan peraturan akademik kampus.')
ON CONFLICT (name) DO NOTHING;

INSERT INTO master.grade_scale_bands (grade_scale_id, letter_grade, min_score, max_score, grade_point, is_passing)
SELECT gs.id, b.letter, b.min_score, b.max_score, b.point, b.passing
FROM master.grade_scales gs
CROSS JOIN (VALUES
    ('A',  85, 100,   4.00, TRUE),
    ('A-', 80, 84.99, 3.75, TRUE),
    ('B+', 75, 79.99, 3.50, TRUE),
    ('B',  70, 74.99, 3.00, TRUE),
    ('B-', 65, 69.99, 2.75, TRUE),
    ('C+', 60, 64.99, 2.50, TRUE),
    ('C',  55, 59.99, 2.00, TRUE),
    ('D',  40, 54.99, 1.00, TRUE),
    ('E',   0, 39.99, 0.00, FALSE)
) AS b(letter, min_score, max_score, point, passing)
WHERE gs.name = 'Skala SN-Dikti (bawaan)'
ON CONFLICT (grade_scale_id, letter_grade) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Kelengkapan Data Induk Mahasiswa (DIM) untuk PDDikti
-- ---------------------------------------------------------------------------
ALTER TABLE academic.students
    ADD COLUMN IF NOT EXISTS curriculum_id UUID REFERENCES master.curricula(id),
    ADD COLUMN IF NOT EXISTS place_of_birth VARCHAR(100),
    ADD COLUMN IF NOT EXISTS date_of_birth DATE,
    ADD COLUMN IF NOT EXISTS gender VARCHAR(1) CHECK (gender IN ('L', 'P')),
    ADD COLUMN IF NOT EXISTS religion VARCHAR(32),
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS phone VARCHAR(24),
    ADD COLUMN IF NOT EXISTS high_school_origin VARCHAR(160),
    ADD COLUMN IF NOT EXISTS high_school_graduation_year INT
        CHECK (high_school_graduation_year IS NULL OR (high_school_graduation_year >= 1950 AND high_school_graduation_year <= 2100));

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'students_nik_16_digits') THEN
        ALTER TABLE academic.students
            ADD CONSTRAINT students_nik_16_digits CHECK (nik ~ '^[0-9]{16}$');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'students_nisn_10_digits') THEN
        ALTER TABLE academic.students
            ADD CONSTRAINT students_nisn_10_digits
            CHECK (nisn IS NULL OR nisn ~ '^[0-9]{10}$');
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_students_nik_unique ON academic.students(nik);
CREATE INDEX IF NOT EXISTS idx_courses_curriculum ON master.courses(curriculum_id);
CREATE INDEX IF NOT EXISTS idx_curricula_program ON master.curricula(study_program_id);
CREATE INDEX IF NOT EXISTS idx_study_programs_faculty ON master.study_programs(faculty_id);
CREATE INDEX IF NOT EXISTS idx_students_curriculum ON academic.students(curriculum_id);

-- ---------------------------------------------------------------------------
-- Seed kurikulum awal dari kelas existing (IF101, IF102)
-- ---------------------------------------------------------------------------
INSERT INTO master.curricula (study_program_id, code, name, effective_from_semester_code, effective_admission_year, status, description)
SELECT sp.id, 'K2026-TI', 'Kurikulum 2026 Teknik Informatika', '20261', 2026, 'AKTIF',
       'Kurikulum awal dari kelas existing. Lengkapi CPL, CPMK, dan mata kuliahnya di menu Kurikulum.'
FROM master.study_programs sp
WHERE sp.pddikti_prodi_code = '55201'
ON CONFLICT (study_program_id, code) DO NOTHING;

INSERT INTO master.curricula (study_program_id, code, name, effective_from_semester_code, effective_admission_year, status, description)
SELECT sp.id, 'K2026-SI', 'Kurikulum 2026 Sistem Informasi', '20261', 2026, 'DRAFT',
       'Kurikulum awal. Lengkapi mata kuliahnya di menu Kurikulum.'
FROM master.study_programs sp
WHERE sp.pddikti_prodi_code = '57201'
ON CONFLICT (study_program_id, code) DO NOTHING;

INSERT INTO master.courses (curriculum_id, code, name, theory_sks, practicum_sks, field_sks, course_type)
SELECT c.id, x.code, x.name, x.sks, 0, 0, 'WAJIB'
FROM master.curricula c
CROSS JOIN (VALUES
    ('IF101', 'Algoritma dan Pemrograman', 3),
    ('IF102', 'Basis Data', 3)
) AS x(code, name, sks)
WHERE c.code = 'K2026-TI'
ON CONFLICT (curriculum_id, code) DO NOTHING;

-- Contoh CPL standar SN-Dikti untuk kurikulum TI. Wajib disesuaikan Kaprodi.
INSERT INTO master.learning_outcomes (curriculum_id, category, code, description)
SELECT c.id, x.category, x.code, x.description
FROM master.curricula c
CROSS JOIN (VALUES
    ('SIKAP', 'CPL-S1', 'Bertakwa kepada Tuhan Yang Maha Esa dan mampu menunjukkan sikap religius (PL1 SN-Dikti).'),
    ('PENGETAHUAN', 'CPL-P1', 'Menguasai konsep teoretis bidang ilmu komputer dan penerapannya (PL2 SN-Dikti).'),
    ('KETERAMPILAN_UMUM', 'CPL-KU1', 'Mampu menerapkan pemikiran logis, kritis, sistematis, dan inovatif dalam konteks pengembangan ilmu (PL3 SN-Dikti).'),
    ('KETERAMPILAN_KHUSUS', 'CPL-KK1', 'Mampu merancang dan membangun perangkat lunak atau sistem informasi sesuai kebutuhan pengguna (contoh, sesuaikan dengan profil lulusan prodi).')
) AS x(category, code, description)
WHERE c.code = 'K2026-TI'
ON CONFLICT (curriculum_id, code) DO NOTHING;

INSERT INTO master.course_learning_outcomes (course_id, cpl_id, code, description, weight_percent)
SELECT co.id, lo.id, 'CPMK-1', 'Mampu menerapkan konsep algoritma dan pemrograman untuk menyelesaikan masalah komputasi dasar.', 100
FROM master.courses co
JOIN master.learning_outcomes lo ON lo.code = 'CPL-P1'
JOIN master.curricula cu ON cu.id = co.curriculum_id AND cu.id = lo.curriculum_id
WHERE co.code = 'IF101'
ON CONFLICT (course_id, code) DO NOTHING;

UPDATE academic.students s
SET curriculum_id = c.id
FROM master.curricula c
JOIN master.study_programs sp ON sp.id = c.study_program_id
WHERE c.code = 'K2026-TI' AND s.study_program_id = sp.id AND s.curriculum_id IS NULL;
