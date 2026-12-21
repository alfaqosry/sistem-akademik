-- 003_siakad_academic_lifecycle.sql
-- Tabel pertemuan & presensi mahasiswa untuk gerbang syarat kehadiran ujian (>= 75%)
-- serta penghubung realisasi mengajar ke Aplikasi Manajemen Pegawai (HRIS).

CREATE TABLE IF NOT EXISTS academic.class_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_offering_id UUID NOT NULL REFERENCES academic.class_offerings(id) ON DELETE CASCADE,
    session_number INT NOT NULL CHECK (session_number > 0),
    session_date DATE NOT NULL DEFAULT CURRENT_DATE,
    topic VARCHAR(200) NOT NULL,
    lecturer_external_employee_id VARCHAR(64) NOT NULL,
    synced_to_hris BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (class_offering_id, session_number)
);

CREATE TABLE IF NOT EXISTS academic.session_attendances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES academic.class_sessions(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES academic.students(id) ON DELETE CASCADE,
    status VARCHAR(16) NOT NULL CHECK (status IN ('HADIR', 'IZIN', 'SAKIT', 'ALPHA')),
    notes VARCHAR(255),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (session_id, student_id)
);

ALTER TABLE integration.pddikti_sync_queue
    ADD COLUMN IF NOT EXISTS payload JSONB NOT NULL DEFAULT '{}'::jsonb;
