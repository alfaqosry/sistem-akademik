-- Lengkapi data induk prodi untuk kop lembar cetak KRS:
-- hubungkan jabatan Kaprodi Teknik Informatika di SIMPEG (emp-budi-001)
-- ke kolom head_external_employee_id bila belum terisi.
UPDATE master.study_programs
SET head_external_employee_id = 'emp-budi-001'
WHERE external_code = 'prodi-ti'
  AND head_external_employee_id IS NULL;
