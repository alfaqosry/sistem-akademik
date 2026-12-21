-- 002_siakad_pmb_prodi.sql: Tambah external_code prodi & kelas serta metadata PMB pada academic.students
ALTER TABLE master.study_programs
    ADD COLUMN IF NOT EXISTS external_code VARCHAR(32) UNIQUE;

UPDATE master.study_programs
SET external_code = 'prodi-ti'
WHERE pddikti_prodi_code = '55201'
  AND external_code IS NULL;

INSERT INTO master.study_programs (external_code, pddikti_prodi_code, name, degree_level, max_study_semesters)
VALUES ('prodi-si', '57201', 'Sistem Informasi', 'S1', 14)
ON CONFLICT (pddikti_prodi_code) DO UPDATE
SET external_code = EXCLUDED.external_code;

ALTER TABLE academic.class_offerings
    ADD COLUMN IF NOT EXISTS external_code VARCHAR(32) UNIQUE;

UPDATE academic.class_offerings
SET external_code = 'cls-if101-a'
WHERE course_code = 'IF101'
  AND external_code IS NULL;

UPDATE academic.class_offerings
SET external_code = 'cls-if102-a'
WHERE course_code = 'IF102'
  AND external_code IS NULL;

ALTER TABLE academic.students
    ADD COLUMN IF NOT EXISTS registration_no VARCHAR(32) UNIQUE,
    ADD COLUMN IF NOT EXISTS admission_path VARCHAR(24),
    ADD COLUMN IF NOT EXISTS email VARCHAR(160);

UPDATE academic.students
SET admission_path = COALESCE(admission_path, 'SNBT'),
    email = COALESCE(email, 'siti.aminah@kampus.ac.id')
WHERE nim = '2026101001';
