-- 006_hris_salary_per_sk.sql: Gaji pokok dari SK utama dan tunjangan dari SK tambahan

ALTER TABLE hris.position_assignments
    ADD COLUMN IF NOT EXISTS is_primary_salary BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS base_salary_amount NUMERIC(14,2),
    ADD COLUMN IF NOT EXISTS allowance_amount NUMERIC(14,2);

ALTER TABLE hris.position_assignments
    DROP CONSTRAINT IF EXISTS chk_assignment_salary_amounts;
ALTER TABLE hris.position_assignments
    ADD CONSTRAINT chk_assignment_salary_amounts
    CHECK (
        (base_salary_amount IS NULL OR base_salary_amount >= 0)
        AND (allowance_amount IS NULL OR allowance_amount >= 0)
    );

COMMENT ON COLUMN hris.position_assignments.is_primary_salary IS
    'SK utama pegawai. Nilai gaji pokok diambil dari SK ini.';
COMMENT ON COLUMN hris.position_assignments.base_salary_amount IS
    'Gaji pokok khusus SK utama. NULL berarti mengikuti saran gaji pokok tarif jabatan.';
COMMENT ON COLUMN hris.position_assignments.allowance_amount IS
    'Tunjangan jabatan dari SK ini. NULL berarti mengikuti tarif tunjangan jabatan.';

-- Isi awal dari data lama agar total gaji tidak berubah:
-- SK aktif paling awal menjadi SK utama dan mengambil gaji pokok tersimpan,
-- sedangkan SK aktif lainnya mengambil tarif tunjangan jabatannya masing-masing.
WITH ranked AS (
    SELECT pa.id,
           ROW_NUMBER() OVER (
               PARTITION BY pa.employee_id
               ORDER BY pa.start_date ASC, pa.created_at ASC, pa.id ASC
           ) AS rn,
           e.employee_kind,
           p.is_structural,
           t.base_salary_suggestion,
           t.structural_allowance,
           c.base_salary AS saved_base_salary
    FROM hris.position_assignments pa
    JOIN hris.employees e ON e.id = pa.employee_id
    JOIN hris.positions p ON p.id = pa.position_id
    LEFT JOIN hris.position_allowance_tariffs t ON t.position_code = p.code
    LEFT JOIN hris.employee_compensations c ON c.employee_id = pa.employee_id
    WHERE pa.is_active = TRUE
)
UPDATE hris.position_assignments pa
SET is_primary_salary = (r.rn = 1),
    base_salary_amount = CASE
        WHEN r.rn = 1 THEN COALESCE(
            r.saved_base_salary,
            r.base_salary_suggestion,
            CASE WHEN r.employee_kind = 'TENDIK' THEN 3500000 ELSE 4500000 END
        )
        ELSE NULL
    END,
    allowance_amount = CASE
        WHEN r.is_structural THEN COALESCE(r.structural_allowance, 0)
        ELSE 0
    END
FROM ranked r
WHERE pa.id = r.id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_position_assignments_primary_salary
    ON hris.position_assignments (employee_id)
    WHERE is_active = TRUE AND is_primary_salary = TRUE;
