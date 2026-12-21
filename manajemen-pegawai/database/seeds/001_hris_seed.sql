-- 001_hris_seed.sql (Data contoh awal HRIS & multi-jabatan)
WITH univ AS (
    INSERT INTO hris.org_units (code, name, unit_type)
    VALUES ('UNIV', 'Universitas Nusantara Contoh', 'UNIVERSITAS')
    RETURNING id
),
fak AS (
    INSERT INTO hris.org_units (parent_id, code, name, unit_type)
    SELECT id, 'FT', 'Fakultas Teknik', 'FAKULTAS' FROM univ
    RETURNING id
),
prodi_ti AS (
    INSERT INTO hris.org_units (parent_id, code, name, unit_type)
    SELECT id, 'TI', 'Program Studi Teknik Informatika', 'PRODI' FROM fak
    RETURNING id
),
r_dosen AS (
    INSERT INTO iam.roles (code, name, target_app) VALUES ('DOSEN', 'Dosen Pengajar & PA', 'ALL') RETURNING id
),
r_kaprodi AS (
    INSERT INTO iam.roles (code, name, target_app) VALUES ('KAPRODI', 'Ketua Program Studi', 'SIAKAD') RETURNING id
),
u_budi AS (
    INSERT INTO iam.users (sso_subject, email, full_name)
    VALUES ('sso-budi-001', 'budi.santoso@kampus.ac.id', 'Dr. Budi Santoso, M.Kom.')
    RETURNING id
),
emp_budi AS (
    INSERT INTO hris.employees (user_id, nip, nik, nidn_nidk_nuptk, full_name_with_titles, employee_kind, homebase_unit_id, employment_status, academic_rank)
    SELECT u_budi.id, '198501012015041001', '3201010101850001', '0401018501', 'Dr. Budi Santoso, M.Kom.', 'DOSEN', prodi_ti.id, 'AKTIF', 'Lektor'
    FROM u_budi, prodi_ti
    RETURNING id
),
pos_dosen AS (
    INSERT INTO hris.positions (code, name, is_structural, bkd_sks_equivalence)
    VALUES ('JAB_DOSEN_TETAP', 'Dosen Tetap Prodi', FALSE, 0)
    RETURNING id
),
pos_kaprodi AS (
    INSERT INTO hris.positions (code, name, is_structural, bkd_sks_equivalence)
    VALUES ('JAB_KAPRODI', 'Ketua Program Studi', TRUE, 4.0)
    RETURNING id
),
m1 AS (
    INSERT INTO hris.position_role_mappings (position_id, role_id)
    SELECT pos_dosen.id, r_dosen.id FROM pos_dosen, r_dosen
),
m2 AS (
    INSERT INTO hris.position_role_mappings (position_id, role_id)
    SELECT pos_kaprodi.id, r_kaprodi.id FROM pos_kaprodi, r_kaprodi
),
a1 AS (
    INSERT INTO hris.position_assignments (employee_id, position_id, scope_type, scope_unit_id, sk_number, start_date, end_date)
    SELECT emp_budi.id, pos_dosen.id, 'PRODI', prodi_ti.id, 'SK/REK/010/2020', '2020-09-01', NULL
    FROM emp_budi, pos_dosen, prodi_ti
)
INSERT INTO hris.position_assignments (employee_id, position_id, scope_type, scope_unit_id, sk_number, start_date, end_date)
SELECT emp_budi.id, pos_kaprodi.id, 'PRODI', prodi_ti.id, 'SK/REK/045/2026', '2026-01-01', '2030-01-01'
FROM emp_budi, pos_kaprodi, prodi_ti;
