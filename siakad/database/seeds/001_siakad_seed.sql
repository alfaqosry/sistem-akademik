-- 001_siakad_seed.sql (Data contoh awal SIAKAD; tagihan ada di keuangan_db)
WITH sp_ti AS (
    INSERT INTO master.study_programs (pddikti_prodi_code, name, degree_level, max_study_semesters)
    VALUES ('55201', 'Teknik Informatika', 'S1', 14)
    RETURNING id
),
sem AS (
    INSERT INTO master.semesters (pddikti_semester_code, name, semester_type, krs_start_at, krs_end_at, grade_lock_at, is_active)
    VALUES ('20261', '2026/2027 Ganjil', 'GANJIL', NOW() - INTERVAL '7 days', NOW() + INTERVAL '14 days', NOW() + INTERVAL '120 days', TRUE)
    RETURNING id
),
mhs_siti AS (
    INSERT INTO academic.students (sso_subject, nim, study_program_id, admission_semester_id, advisor_external_employee_id, nik, nisn, full_name, mother_maiden_name, ukt_group, current_status)
    SELECT 'sso-siti-001', '2026101001', sp_ti.id, sem.id, 'emp-budi-001', '3201025205070002', '0071234567', 'Siti Aminah', 'Sri Wahyuni', 3, 'AKTIF'
    FROM sp_ti, sem
    RETURNING id
),
akm_siti AS (
    INSERT INTO academic.student_semester_statuses (student_id, semester_id, status, ips, ipk, semester_sks, cumulative_sks, max_allowed_sks)
    SELECT mhs_siti.id, sem.id, 'AKTIF', 3.65, 3.65, 0, 20, 24
    FROM mhs_siti, sem
),
k1 AS (
    INSERT INTO academic.class_offerings (semester_id, study_program_id, course_code, course_name, sks, class_name, lecturer_external_employee_id, capacity, enrolled_count)
    SELECT sem.id, sp_ti.id, 'IF101', 'Algoritma dan Pemrograman', 3, 'TI-A', 'emp-budi-001', 40, 0
    FROM sem, sp_ti
)
INSERT INTO academic.class_offerings (semester_id, study_program_id, course_code, course_name, sks, class_name, lecturer_external_employee_id, capacity, enrolled_count)
SELECT sem.id, sp_ti.id, 'IF102', 'Basis Data', 3, 'TI-A', 'emp-budi-001', 40, 0
FROM sem, sp_ti;
