-- 007_siakad_fase2_semester_inti.sql
-- Fase 2 Sistem Akademik Indonesia: setelan akademik, periode revisi KRS,
-- penawaran kelas terhubung kurikulum, komponen penilaian, revisi nilai
-- (berita acara), dan evaluasi hasil studi.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Setelan akademik yang diatur BAAK (bukan hard-code)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS master.academic_settings (
    id INT PRIMARY KEY CHECK (id = 1),
    attendance_min_percent NUMERIC(5,2) NOT NULL DEFAULT 75
        CHECK (attendance_min_percent >= 0 AND attendance_min_percent <= 100),
    first_semester_max_sks INT NOT NULL DEFAULT 24
        CHECK (first_semester_max_sks >= 1 AND first_semester_max_sks <= 30),
    max_sks_ceiling INT NOT NULL DEFAULT 24
        CHECK (max_sks_ceiling >= 1 AND max_sks_ceiling <= 30),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO master.academic_settings (id, attendance_min_percent, first_semester_max_sks, max_sks_ceiling)
VALUES (1, 75, 24, 24)
ON CONFLICT (id) DO NOTHING;

-- Periode revisi KRS terpisah dari masa pengisian awal.
ALTER TABLE master.semesters
    ADD COLUMN IF NOT EXISTS krs_revision_end_at TIMESTAMPTZ;

UPDATE master.semesters
SET krs_revision_end_at = krs_end_at
WHERE krs_revision_end_at IS NULL;

-- ---------------------------------------------------------------------------
-- Penawaran kelas: terhubung ke mata kuliah kurikulum, bisa dinonaktifkan
-- ---------------------------------------------------------------------------
ALTER TABLE academic.class_offerings
    ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES master.courses(id),
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS notes TEXT;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'class_offerings_schedule_complete') THEN
        ALTER TABLE academic.class_offerings
            ADD CONSTRAINT class_offerings_schedule_complete CHECK (
                (day_of_week IS NULL AND start_time IS NULL AND end_time IS NULL)
                OR (day_of_week IS NOT NULL AND start_time IS NOT NULL AND end_time IS NOT NULL)
            );
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'class_offerings_time_order') THEN
        ALTER TABLE academic.class_offerings
            ADD CONSTRAINT class_offerings_time_order CHECK (
                start_time IS NULL OR end_time IS NULL OR end_time > start_time
            );
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_class_offerings_unique_active
    ON academic.class_offerings(semester_id, study_program_id, course_code, class_name)
    WHERE is_active;

CREATE INDEX IF NOT EXISTS idx_class_offerings_course ON academic.class_offerings(course_id);
CREATE INDEX IF NOT EXISTS idx_class_offerings_semester_program
    ON academic.class_offerings(semester_id, study_program_id);

-- Kaitkan kelas existing ke mata kuliah Fase 1 (IF101, IF102).
UPDATE academic.class_offerings co
SET course_id = mc.id
FROM master.courses mc
JOIN master.curricula cu ON cu.id = mc.curriculum_id
JOIN master.study_programs sp ON sp.id = cu.study_program_id
WHERE co.course_code = mc.code
  AND co.study_program_id = sp.id
  AND co.course_id IS NULL;

-- ---------------------------------------------------------------------------
-- KRS: jejak waktu pengajuan dan revisi
-- ---------------------------------------------------------------------------
ALTER TABLE academic.krs_headers
    ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS revision_count INT NOT NULL DEFAULT 0;

UPDATE academic.krs_headers
SET submitted_at = approved_at
WHERE submitted_at IS NULL AND approved_at IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Penilaian: skala yang dipakai, nilai ulang/tidak lengkap, komponen nilai
-- ---------------------------------------------------------------------------
ALTER TABLE academic.krs_items
    ADD COLUMN IF NOT EXISTS grade_scale_id UUID REFERENCES master.grade_scales(id),
    ADD COLUMN IF NOT EXISTS is_retake BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS is_incomplete BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS academic.grade_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    krs_item_id UUID NOT NULL REFERENCES academic.krs_items(id) ON DELETE CASCADE,
    component_code VARCHAR(32) NOT NULL,
    component_name VARCHAR(120) NOT NULL,
    weight_percent NUMERIC(5,2) NOT NULL CHECK (weight_percent >= 0 AND weight_percent <= 100),
    score NUMERIC(5,2) CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (krs_item_id, component_code)
);

-- ---------------------------------------------------------------------------
-- Berita acara revisi nilai setelah nilai terkunci
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS academic.grade_revision_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    krs_item_id UUID NOT NULL REFERENCES academic.krs_items(id) ON DELETE CASCADE,
    requested_by_employee_id VARCHAR(64) NOT NULL,
    reason TEXT NOT NULL,
    old_numeric_score NUMERIC(5,2),
    old_letter_grade VARCHAR(4),
    old_grade_point NUMERIC(3,2),
    new_numeric_score NUMERIC(5,2) NOT NULL CHECK (new_numeric_score >= 0 AND new_numeric_score <= 100),
    status VARCHAR(16) NOT NULL DEFAULT 'DIAJUKAN'
        CHECK (status IN ('DIAJUKAN', 'DISETUJUI', 'DITOLAK')),
    decided_by_employee_id VARCHAR(64),
    decided_at TIMESTAMPTZ,
    decision_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_grade_revisions_item
    ON academic.grade_revision_requests(krs_item_id, status);

-- ---------------------------------------------------------------------------
-- Evaluasi hasil studi per semester (peringatan dini, bukan DO otomatis)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS academic.study_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES academic.students(id) ON DELETE CASCADE,
    semester_id UUID NOT NULL REFERENCES master.semesters(id) ON DELETE CASCADE,
    ips NUMERIC(3,2) NOT NULL DEFAULT 0,
    ipk NUMERIC(3,2) NOT NULL DEFAULT 0,
    cumulative_sks INT NOT NULL DEFAULT 0,
    semesters_taken INT NOT NULL DEFAULT 0,
    outcome VARCHAR(24) NOT NULL
        CHECK (outcome IN ('BAIK', 'PERLU_PERHATIAN', 'TERANCAM_DO')),
    reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (student_id, semester_id)
);
