-- 005_siakad_class_schedule.sql
-- Jadwal mingguan kelas: hari, jam mulai/selesai, dan ruang.
-- Dipakai portal mahasiswa untuk menampilkan jadwal kuliah dari KRS-nya.
ALTER TABLE academic.class_offerings
    ADD COLUMN IF NOT EXISTS day_of_week VARCHAR(16)
        CHECK (day_of_week IN ('SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU', 'MINGGU')),
    ADD COLUMN IF NOT EXISTS start_time TIME,
    ADD COLUMN IF NOT EXISTS end_time TIME,
    ADD COLUMN IF NOT EXISTS room VARCHAR(64);

UPDATE academic.class_offerings
SET day_of_week = 'SENIN', start_time = '08:00', end_time = '10:30', room = 'Ruang 3.01'
WHERE external_code = 'cls-if101-a';

UPDATE academic.class_offerings
SET day_of_week = 'RABU', start_time = '08:00', end_time = '10:30', room = 'Ruang 3.02'
WHERE external_code = 'cls-if102-a';
