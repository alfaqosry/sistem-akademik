-- 004_keuangan_tuition_prodi.sql
-- Biaya kuliah per prodi yang fleksibel:
--   * Paket biaya per prodi (bisa beda per angkatan & berlaku mulai semester tertentu)
--   * Komponen tagihan bebas per paket: UKT, uang pembangunan, praktikum, ujian,
--     layanan, wisuda, atau nama bebas lainnya. Tipe hitung per semester / per SKS /
--     satu kali di awal. Bisa dibatasi semester ke-berapa saja komponen itu muncul.
--   * Aturan diskon/potongan: persen atau nominal, untuk semua komponen / kategori /
--     komponen tertentu, syarat otomatis (IPK, jalur masuk, kelompok UKT, angkatan)
--     atau manual dipilih per mahasiswa.
-- Tagihan mahasiswa yang dihasilkan selalu diterbitkan juga sebagai
-- finance.invoices (UKT_SPP) agar alur BRIVA & gerbang KRS yang ada tetap bekerja.

CREATE TABLE IF NOT EXISTS finance.tuition_programs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prodi_code VARCHAR(32) NOT NULL,
    prodi_name VARCHAR(160) NOT NULL,
    faculty_name VARCHAR(160),
    degree_level VARCHAR(16) NOT NULL DEFAULT 'S1',
    package_name VARCHAR(160) NOT NULL,
    admission_year INT,
    valid_from_semester VARCHAR(8),
    valid_to_semester VARCHAR(8),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tuition_program UNIQUE (prodi_code, package_name)
);

CREATE TABLE IF NOT EXISTS finance.tuition_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    program_id UUID NOT NULL REFERENCES finance.tuition_programs(id) ON DELETE CASCADE,
    code VARCHAR(48) NOT NULL,
    name VARCHAR(160) NOT NULL,
    category VARCHAR(32) NOT NULL DEFAULT 'LAINNYA'
        CHECK (category IN ('UKT', 'PEMBANGUNAN', 'PRAKTIKUM', 'UJIAN', 'LAYANAN', 'WISUDA', 'LAINNYA')),
    charge_type VARCHAR(20) NOT NULL DEFAULT 'PER_SEMESTER'
        CHECK (charge_type IN ('PER_SEMESTER', 'PER_SKS', 'ONE_TIME')),
    amount BIGINT NOT NULL DEFAULT 0 CHECK (amount >= 0),
    is_mandatory BOOLEAN NOT NULL DEFAULT TRUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    min_semester_no INT,
    max_semester_no INT,
    sort_order INT NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_tuition_component UNIQUE (program_id, code)
);

CREATE TABLE IF NOT EXISTS finance.tuition_discount_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    program_id UUID REFERENCES finance.tuition_programs(id) ON DELETE CASCADE,
    code VARCHAR(48) NOT NULL,
    name VARCHAR(160) NOT NULL,
    discount_type VARCHAR(16) NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED')),
    discount_value NUMERIC(16, 2) NOT NULL CHECK (discount_value >= 0),
    applies_to_type VARCHAR(16) NOT NULL DEFAULT 'ALL'
        CHECK (applies_to_type IN ('ALL', 'CATEGORY', 'COMPONENT')),
    applies_to_value VARCHAR(64),
    condition_type VARCHAR(24) NOT NULL DEFAULT 'MANUAL'
        CHECK (condition_type IN ('MANUAL', 'GPA_MIN', 'ADMISSION_PATH', 'UKT_GROUP', 'ADMISSION_YEAR')),
    condition_value VARCHAR(64),
    min_gpa NUMERIC(3, 2),
    is_stackable BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    valid_from_semester VARCHAR(8),
    valid_to_semester VARCHAR(8),
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance.tuition_bills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_number VARCHAR(48) UNIQUE NOT NULL,
    invoice_number VARCHAR(48) UNIQUE NOT NULL,
    nim VARCHAR(32) NOT NULL,
    customer_name VARCHAR(160) NOT NULL,
    prodi_code VARCHAR(32) NOT NULL,
    prodi_name VARCHAR(160) NOT NULL,
    program_id UUID REFERENCES finance.tuition_programs(id) ON DELETE SET NULL,
    program_name VARCHAR(160),
    semester_code VARCHAR(8) NOT NULL,
    semester_no INT NOT NULL DEFAULT 1,
    admission_year INT,
    sks_taken INT NOT NULL DEFAULT 0,
    admission_path VARCHAR(32),
    ukt_group INT,
    gpa NUMERIC(3, 2),
    gross_amount BIGINT NOT NULL DEFAULT 0,
    discount_amount BIGINT NOT NULL DEFAULT 0,
    net_amount BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(16) NOT NULL DEFAULT 'UNPAID'
        CHECK (status IN ('UNPAID', 'PARTIAL', 'PAID', 'CANCELLED')),
    due_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS finance.tuition_bill_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id UUID NOT NULL REFERENCES finance.tuition_bills(id) ON DELETE CASCADE,
    component_code VARCHAR(48) NOT NULL,
    component_name VARCHAR(160) NOT NULL,
    category VARCHAR(32) NOT NULL,
    charge_type VARCHAR(20) NOT NULL,
    qty NUMERIC(10, 2) NOT NULL DEFAULT 1,
    unit_amount BIGINT NOT NULL DEFAULT 0,
    amount BIGINT NOT NULL DEFAULT 0,
    sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS finance.tuition_bill_discounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_id UUID NOT NULL REFERENCES finance.tuition_bills(id) ON DELETE CASCADE,
    rule_id UUID REFERENCES finance.tuition_discount_rules(id) ON DELETE SET NULL,
    rule_code VARCHAR(48) NOT NULL,
    rule_name VARCHAR(160) NOT NULL,
    discount_type VARCHAR(16) NOT NULL,
    discount_value NUMERIC(16, 2) NOT NULL,
    applies_to_type VARCHAR(16) NOT NULL DEFAULT 'ALL',
    applies_to_value VARCHAR(64),
    condition_type VARCHAR(24),
    base_amount BIGINT NOT NULL DEFAULT 0,
    amount BIGINT NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tuition_components_program ON finance.tuition_components(program_id);
CREATE INDEX IF NOT EXISTS idx_tuition_rules_program ON finance.tuition_discount_rules(program_id);
CREATE INDEX IF NOT EXISTS idx_tuition_bills_nim_semester ON finance.tuition_bills(nim, semester_code);
CREATE INDEX IF NOT EXISTS idx_tuition_bill_lines_bill ON finance.tuition_bill_lines(bill_id);
CREATE INDEX IF NOT EXISTS idx_tuition_bill_discounts_bill ON finance.tuition_bill_discounts(bill_id);

-- ---------------------------------------------------------------------------
-- Contoh awal yang fleksibel (bisa diubah/dihapus kapan saja dari aplikasi):
-- TI angkatan 2026 dan SI angkatan 2026 dengan komponen yang berbeda-beda.
-- ---------------------------------------------------------------------------
INSERT INTO finance.tuition_programs (prodi_code, prodi_name, faculty_name, degree_level, package_name, admission_year, valid_from_semester, notes)
VALUES
  ('55201', 'Teknik Informatika', 'Fakultas Ilmu Komputer', 'S1', 'TI Angkatan 2026', 2026, '20261', 'Contoh paket TI: ada uang pembangunan satu kali dan praktikum mulai semester 3.'),
  ('57201', 'Sistem Informasi', 'Fakultas Ilmu Komputer', 'S1', 'SI Angkatan 2026', 2026, '20261', 'Contoh paket SI: praktikum mulai semester 2.')
ON CONFLICT (prodi_code, package_name) DO NOTHING;

INSERT INTO finance.tuition_components (program_id, code, name, category, charge_type, amount, is_mandatory, min_semester_no, sort_order)
SELECT p.id, v.code, v.name, v.category, v.charge_type, v.amount, v.is_mandatory, v.min_semester_no, v.sort_order
FROM finance.tuition_programs p
JOIN (VALUES
  ('UKT', 'Uang Kuliah Tunggal (UKT)', 'UKT', 'PER_SEMESTER', 4500000, true, NULL, 1),
  ('PEMBANGUNAN', 'Uang Pembangunan', 'PEMBANGUNAN', 'ONE_TIME', 2500000, true, NULL, 2),
  ('PRAKTIKUM', 'Biaya Praktikum', 'PRAKTIKUM', 'PER_SEMESTER', 750000, true, 3, 3),
  ('UJIAN', 'Biaya Ujian (UTS/UAS)', 'UJIAN', 'PER_SEMESTER', 300000, true, NULL, 4),
  ('KEMAHASISWAAN', 'Iuran Kemahasiswaan', 'LAYANAN', 'PER_SEMESTER', 150000, false, NULL, 5)
) AS v(code, name, category, charge_type, amount, is_mandatory, min_semester_no, sort_order) ON true
WHERE p.prodi_code = '55201' AND p.package_name = 'TI Angkatan 2026'
ON CONFLICT (program_id, code) DO NOTHING;

INSERT INTO finance.tuition_components (program_id, code, name, category, charge_type, amount, is_mandatory, min_semester_no, sort_order)
SELECT p.id, v.code, v.name, v.category, v.charge_type, v.amount, v.is_mandatory, v.min_semester_no, v.sort_order
FROM finance.tuition_programs p
JOIN (VALUES
  ('UKT', 'Uang Kuliah Tunggal (UKT)', 'UKT', 'PER_SEMESTER', 4000000, true, NULL, 1),
  ('PEMBANGUNAN', 'Uang Pembangunan', 'PEMBANGUNAN', 'ONE_TIME', 2000000, true, NULL, 2),
  ('PRAKTIKUM', 'Biaya Praktikum', 'PRAKTIKUM', 'PER_SEMESTER', 500000, true, 2, 3),
  ('UJIAN', 'Biaya Ujian (UTS/UAS)', 'UJIAN', 'PER_SEMESTER', 250000, true, NULL, 4),
  ('LABKOM', 'Sewa Lab Komputer', 'LAYANAN', 'PER_SKS', 50000, false, NULL, 5)
) AS v(code, name, category, charge_type, amount, is_mandatory, min_semester_no, sort_order) ON true
WHERE p.prodi_code = '57201' AND p.package_name = 'SI Angkatan 2026'
ON CONFLICT (program_id, code) DO NOTHING;

INSERT INTO finance.tuition_discount_rules (program_id, code, name, discount_type, discount_value, applies_to_type, applies_to_value, condition_type, condition_value, min_gpa, is_stackable, notes)
SELECT p.id, v.code, v.name, v.discount_type, v.discount_value, v.applies_to_type, v.applies_to_value, v.condition_type, v.condition_value, v.min_gpa, v.is_stackable, v.notes
FROM finance.tuition_programs p
JOIN (VALUES
  ('PRESTASI_IPK', 'Diskon Prestasi IPK >= 3,50 (25% UKT)', 'PERCENT', 25, 'CATEGORY', 'UKT', 'GPA_MIN', NULL, 3.50, false, 'Otomatis untuk mahasiswa berprestasi.'),
  ('JALUR_SNBT', 'Diskon Jalur SNBT (10% semua biaya)', 'PERCENT', 10, 'ALL', NULL, 'ADMISSION_PATH', 'SNBT', NULL, true, 'Masuk lewat SNBT.'),
  ('BIDIKMISI_MANUAL', 'Beasiswa / Potongan Khusus (50% UKT, manual)', 'PERCENT', 50, 'CATEGORY', 'UKT', 'MANUAL', NULL, NULL, false, 'Dipilih manual oleh BAUK per mahasiswa.')
) AS v(code, name, discount_type, discount_value, applies_to_type, applies_to_value, condition_type, condition_value, min_gpa, is_stackable, notes) ON true
WHERE p.prodi_code = '55201' AND p.package_name = 'TI Angkatan 2026'
  AND NOT EXISTS (SELECT 1 FROM finance.tuition_discount_rules r WHERE r.program_id = p.id AND r.code = v.code);

INSERT INTO finance.tuition_discount_rules (program_id, code, name, discount_type, discount_value, applies_to_type, applies_to_value, condition_type, condition_value, min_gpa, is_stackable, notes)
SELECT p.id, v.code, v.name, v.discount_type, v.discount_value, v.applies_to_type, v.applies_to_value, v.condition_type, v.condition_value, v.min_gpa, v.is_stackable, v.notes
FROM finance.tuition_programs p
JOIN (VALUES
  ('PRESTASI_IPK', 'Diskon Prestasi IPK >= 3,50 (20% UKT)', 'PERCENT', 20, 'CATEGORY', 'UKT', 'GPA_MIN', NULL, 3.50, false, 'Otomatis untuk mahasiswa berprestasi.'),
  ('POTONGAN_TETAP', 'Potongan Tetap Semester (Rp500.000, manual)', 'FIXED', 500000, 'ALL', NULL, 'MANUAL', NULL, NULL, true, 'Dipilih manual oleh BAUK per mahasiswa.')
) AS v(code, name, discount_type, discount_value, applies_to_type, applies_to_value, condition_type, condition_value, min_gpa, is_stackable, notes) ON true
WHERE p.prodi_code = '57201' AND p.package_name = 'SI Angkatan 2026'
  AND NOT EXISTS (SELECT 1 FROM finance.tuition_discount_rules r WHERE r.program_id = p.id AND r.code = v.code);
