-- 002_hris_external_code.sql: Tambah external_code agar ID antar-layanan (mis. emp-budi-001) sinkron dengan UUID PostgreSQL
ALTER TABLE hris.employees
    ADD COLUMN IF NOT EXISTS external_code VARCHAR(64) UNIQUE;

UPDATE hris.employees
SET external_code = 'emp-budi-001'
WHERE nidn_nidk_nuptk = '0401018501'
  AND external_code IS NULL;

UPDATE hris.org_units
SET code = 'prodi-ti'
WHERE code = 'TI';
