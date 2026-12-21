-- 001_pmb_seed.sql
WITH wave AS (
    INSERT INTO pmb.admission_waves (code, name, academic_semester_code, open_at, close_at, is_active)
    VALUES ('GEL-1-2026', 'Gelombang 1 TA 2026/2027', '20261', NOW() - INTERVAL '14 days', NOW() + INTERVAL '30 days', TRUE)
    RETURNING id
)
INSERT INTO pmb.applicants (
    wave_id, registration_no, admission_path, target_prodi_code, target_prodi_name,
    nik, nisn, full_name, email, mother_maiden_name, selection_status
)
SELECT
    wave.id, 'PMB-2026-0001', 'MANDIRI', '55201', 'Teknik Informatika',
    '3201031508080003', '0089876543', 'Rizky Pratama', 'rizky.pratama@example.com', 'Dewi Lestari', 'PENDAFTAR'
FROM wave;
