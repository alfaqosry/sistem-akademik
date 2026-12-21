-- 004_org_hierarchy_positions.sql: Struktur lengkap organisasi kampus Indonesia (Rektorat, Warek, Biro, Bagian/Kabag, Subbagian/Kasubag, Lembaga, Unit/UPT, Fakultas, Prodi/Kaprodi/Sekprodi)

-- 1. Perluas CHECK unit_type pada hris.org_units dan tambahkan kolom hierarki
ALTER TABLE hris.org_units
    DROP CONSTRAINT IF EXISTS org_units_unit_type_check;

ALTER TABLE hris.org_units
    ADD CONSTRAINT org_units_unit_type_check
    CHECK (unit_type IN (
        'UNIVERSITAS', 'REKTORAT', 'BIRO', 'BAGIAN', 'SUBBAGIAN',
        'FAKULTAS', 'PRODI', 'LEMBAGA', 'UNIT'
    ));

ALTER TABLE hris.org_units
    ADD COLUMN IF NOT EXISTS description TEXT,
    ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 100,
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 2. Perluas CHECK scope_type dan tambahkan role_code pada hris.position_assignments
ALTER TABLE hris.position_assignments
    DROP CONSTRAINT IF EXISTS position_assignments_scope_type_check;

ALTER TABLE hris.position_assignments
    ADD CONSTRAINT position_assignments_scope_type_check
    CHECK (scope_type IN (
        'UNIVERSITAS', 'REKTORAT', 'BIRO', 'BAGIAN', 'SUBBAGIAN',
        'FAKULTAS', 'PRODI', 'LEMBAGA', 'UNIT'
    ));

ALTER TABLE hris.position_assignments
    ADD COLUMN IF NOT EXISTS role_code VARCHAR(64);

-- 3. Perluas hris.positions untuk kategori jenjang jabatan, default role, default scope, dan atasan
ALTER TABLE hris.positions
    ADD COLUMN IF NOT EXISTS category VARCHAR(48) NOT NULL DEFAULT 'STRUKTURAL_UNIT',
    ADD COLUMN IF NOT EXISTS default_role_code VARCHAR(64) NOT NULL DEFAULT 'DOSEN',
    ADD COLUMN IF NOT EXISTS default_scope_type VARCHAR(24) NOT NULL DEFAULT 'UNIT',
    ADD COLUMN IF NOT EXISTS parent_position_code VARCHAR(48),
    ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 100;

-- 4. Lengkapi master peran RBAC di iam.roles
INSERT INTO iam.roles (code, name, target_app)
VALUES
    ('REKTORAT', 'Pimpinan Universitas (Rektor)', 'ALL'),
    ('WAREK', 'Wakil Rektor Universitas', 'ALL'),
    ('KABIRO', 'Kepala Biro Administrasi', 'ALL'),
    ('KABAG', 'Kepala Bagian', 'ALL'),
    ('KASUBAG', 'Kepala Subbagian', 'ALL'),
    ('DEKAN', 'Dekan Fakultas', 'ALL'),
    ('WADEK', 'Wakil Dekan Fakultas', 'SIAKAD'),
    ('KAPRODI', 'Ketua Program Studi', 'SIAKAD'),
    ('SEKPRODI', 'Sekretaris Program Studi', 'SIAKAD'),
    ('LPM', 'Pimpinan Lembaga Penjaminan Mutu', 'SIAKAD'),
    ('LPPM', 'Pimpinan Lembaga Penelitian & Pengabdian', 'SIAKAD'),
    ('KEPALA_UNIT', 'Kepala Unit / UPT Kampus', 'ALL'),
    ('ADMIN_AKADEMIK', 'Operator Administrasi Akademik', 'SIAKAD'),
    ('HRIS', 'Operator Manajemen Pegawai (SIMPEG)', 'HRIS'),
    ('PMB', 'Panitia Penerimaan Mahasiswa Baru', 'ALL'),
    ('KEUANGAN', 'Operator & Bendahara Keuangan', 'ALL'),
    ('DOSEN', 'Dosen Pengajar & Pembimbing Akademik', 'ALL'),
    ('TENDIK', 'Tenaga Kependidikan & Staf Administrasi', 'HRIS')
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name;

-- 5. Pastikan struktur unit organisasi standar kampus Indonesia tersedia lengkap
UPDATE hris.org_units
SET name = 'Universitas Nusantara',
    description = 'Institusi induk penyelenggara pendidikan tinggi',
    sort_order = 1
WHERE code = 'UNIV';

INSERT INTO hris.org_units (parent_id, code, name, unit_type, description, sort_order)
SELECT u.id, v.code, v.name, v.unit_type, v.description, v.sort_order
FROM hris.org_units u
CROSS JOIN (
    VALUES
        ('REK', 'Rektorat & Pimpinan Universitas', 'REKTORAT', 'Kantor Rektor dan Wakil Rektor I, II, dan III', 10),
        ('BAAK', 'Biro Administrasi Akademik & Kemahasiswaan (BAAK)', 'BIRO', 'Pengelolaan administrasi akademik, registrasi, dan kemahasiswaan', 20),
        ('BAUK', 'Biro Administrasi Umum, SDM & Keuangan (BAUK)', 'BIRO', 'Pengelolaan kepegawaian, keuangan, sarana prasarana, dan umum', 30),
        ('LPM', 'Lembaga Penjaminan Mutu (LPM)', 'LEMBAGA', 'Audit mutu internal, SPMI, dan akreditasi BAN-PT / LAM', 40),
        ('LPPM', 'Lembaga Penelitian & Pengabdian Masyarakat (LPPM)', 'LEMBAGA', 'Pengelolaan riset dosen, publikasi, dan KKN/pengabdian', 45),
        ('UPT-TIK', 'UPT Teknologi Informasi & Pangkalan Data', 'UNIT', 'Pengelolaan sistem informasi kampus, jaringan, dan PDDikti', 50),
        ('UPT-PERPUS', 'UPT Perpustakaan Pusat', 'UNIT', 'Layanan kepustakaan, repositori tugas akhir, dan bebas pustaka', 52),
        ('UPT-PMB', 'Unit Penerimaan Mahasiswa Baru (PMB)', 'UNIT', 'Promosi, seleksi mahasiswa baru, dan registrasi awal', 54)
) AS v(code, name, unit_type, description, sort_order)
WHERE u.code = 'UNIV'
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    unit_type = EXCLUDED.unit_type,
    description = COALESCE(hris.org_units.description, EXCLUDED.description),
    sort_order = EXCLUDED.sort_order;

UPDATE hris.org_units
SET description = COALESCE(description, 'Penyelenggara pendidikan tinggi tingkat fakultas bidang keteknikan'),
    sort_order = 60
WHERE code = 'FT';

UPDATE hris.org_units
SET description = COALESCE(description, 'Program studi sarjana bidang rekayasa perangkat lunak dan sistem cerdas'),
    sort_order = 61
WHERE code = 'prodi-ti';

-- Sub-unit Fakultas Teknik: Prodi Sistem Informasi
INSERT INTO hris.org_units (parent_id, code, name, unit_type, description, sort_order)
SELECT f.id, 'prodi-si', 'Program Studi Sistem Informasi', 'PRODI', 'Program studi sarjana bidang sistem informasi enterprise dan tata kelola TI', 62
FROM hris.org_units f
WHERE f.code = 'FT'
ON CONFLICT (code) DO NOTHING;

-- Bagian di bawah BAAK & BAUK
INSERT INTO hris.org_units (parent_id, code, name, unit_type, description, sort_order)
SELECT b.id, v.code, v.name, 'BAGIAN', v.description, v.sort_order
FROM hris.org_units b
JOIN (
    VALUES
        ('BAAK', 'BAG-AKD', 'Bagian Administrasi Akademik & Registrasi', 'Koordinasi jadwal kuliah, KRS, KHS, dan kelulusan', 21),
        ('BAAK', 'BAG-MHS', 'Bagian Kemahasiswaan, Beasiswa & Alumni', 'Layanan kemahasiswaan, beasiswa, dan tracer study', 25),
        ('BAUK', 'BAG-SDM', 'Bagian Sumber Daya Manusia & Tata Usaha', 'Pengelolaan biodata pegawai, SK jabatan, BKD, dan persuratan', 31),
        ('BAUK', 'BAG-KEU', 'Bagian Keuangan, UKT & Honorarium', 'Pengelolaan anggaran, tagihan UKT/BRIVA, dan penggajian/honor', 35)
) AS v(parent_code, code, name, description, sort_order) ON b.code = v.parent_code
ON CONFLICT (code) DO NOTHING;

-- Subbagian di bawah Bagian
INSERT INTO hris.org_units (parent_id, code, name, unit_type, description, sort_order)
SELECT g.id, v.code, v.name, 'SUBBAGIAN', v.description, v.sort_order
FROM hris.org_units g
JOIN (
    VALUES
        ('BAG-AKD', 'SUB-REG', 'Subbagian Registrasi, NIM & Pelaporan PDDikti', 'Pelayanan daftar ulang, penerbitan NIM, dan sinkronisasi Neo Feeder', 22),
        ('BAG-AKD', 'SUB-EVAL', 'Subbagian Perkuliahan, Ujian & Yudisium', 'Pelayanan presensi, KHS, transkrip, dan berkas yudisium', 23),
        ('BAG-SDM', 'SUB-KARIR', 'Subbagian Kepangkatan, SK & Arsip Pegawai', 'Pengelolaan dokumen KTP/NPWP/ijazah, sertifikasi dosen, dan SK', 32),
        ('BAG-KEU', 'SUB-SPP', 'Subbagian Penerimaan UKT & Pembayaran Honor', 'Verifikasi pembayaran mahasiswa dan pencairan honorarium dosen', 36)
) AS v(parent_code, code, name, description, sort_order) ON g.code = v.parent_code
ON CONFLICT (code) DO NOTHING;

-- 6. Master Jabatan Lengkap Kampus Indonesia (Rektor s.d. Staf & Dosen)
INSERT INTO hris.positions (
    code, name, is_structural, bkd_sks_equivalence,
    category, default_role_code, default_scope_type, parent_position_code, sort_order,
    default_tupoksi, authority_summary
)
VALUES
(
    'JAB_REKTOR', 'Rektor', TRUE, 12.0,
    'PIMPINAN_UNIVERSITAS', 'REKTORAT', 'UNIVERSITAS', NULL, 10,
    '[
        "Memimpin penyelenggaraan pendidikan, penelitian, dan pengabdian kepada masyarakat di tingkat Universitas",
        "Menetapkan kebijakan strategis, Rencana Strategis (Renstra), serta statuta operasional kampus",
        "Mengangkat dan memberhentikan pejabat struktural serta menandatangani SK pengangkatan pegawai/dosen",
        "Membina hubungan kerjasama kelembagaan nasional maupun internasional"
    ]'::jsonb,
    'Otorisasi tertinggi Universitas, penandatangan SK pengangkatan pejabat, ijazah, dan kebijakan strategis'
),
(
    'JAB_WAREK_1', 'Wakil Rektor I (Bidang Akademik & Riset)', TRUE, 10.0,
    'PIMPINAN_UNIVERSITAS', 'WAREK', 'UNIVERSITAS', 'JAB_REKTOR', 20,
    '[
        "Membantu Rektor memimpin perencanaan, pelaksanaan, dan evaluasi bidang akademik serta kurikulum",
        "Mengkoordinasikan Fakultas, Lembaga Penjaminan Mutu (LPM), LPPM, dan BAAK",
        "Mengesahkan kalender akademik, pembukaan program studi, dan pelaporan PDDikti"
    ]'::jsonb,
    'Koordinasi akademik lintas Fakultas, kurikulum, mutu pembelajaran, dan riset'
),
(
    'JAB_WAREK_2', 'Wakil Rektor II (Bidang Administrasi Umum, SDM & Keuangan)', TRUE, 10.0,
    'PIMPINAN_UNIVERSITAS', 'WAREK', 'UNIVERSITAS', 'JAB_REKTOR', 21,
    '[
        "Membantu Rektor mengelola perencanaan anggaran, keuangan (UKT/payroll), dan aset kampus",
        "Membina pengembangan SDM dosen dan tenaga kependidikan bersama Biro BAUK",
        "Mengawasi tata kelola sarana prasarana serta kepatuhan hukum administrasi"
    ]'::jsonb,
    'Otorisasi kebijakan keuangan, kepegawaian SDM, dan pengelolaan aset universitas'
),
(
    'JAB_WAREK_3', 'Wakil Rektor III (Bidang Kemahasiswaan, Alumni & Kerjasama)', TRUE, 10.0,
    'PIMPINAN_UNIVERSITAS', 'WAREK', 'UNIVERSITAS', 'JAB_REKTOR', 22,
    '[
        "Membantu Rektor membina organisasi kemahasiswaan, beasiswa, prestasi, dan layanan konseling",
        "Mengkoordinasikan penerimaan mahasiswa baru (PMB), hubungan alumni, dan kemitraan industri"
    ]'::jsonb,
    'Pembinaan kemahasiswaan, seleksi PMB, beasiswa, dan kerjasama eksternal'
),
(
    'JAB_KABIRO', 'Kepala Biro (Kabiro)', TRUE, 0.0,
    'BIRO_BAGIAN', 'KABIRO', 'BIRO', 'JAB_WAREK_2', 30,
    '[
        "Memimpin dan mengkoordinasikan pelaksanaan tugas seluruh Bagian di lingkungan Biro",
        "Menyusun program kerja tahunan Biro, SOP layanan administratif, serta pelaporan kinerja ke Wakil Rektor",
        "Membina dan mengevaluasi kinerja Kepala Bagian dan staf pelaksana di bawahnya"
    ]'::jsonb,
    'Pimpinan unit administratif tingkat Biro (BAAK / BAUK) dan supervisi Kepala Bagian'
),
(
    'JAB_KABAG', 'Kepala Bagian (Kabag)', TRUE, 0.0,
    'BIRO_BAGIAN', 'KABAG', 'BAGIAN', 'JAB_KABIRO', 35,
    '[
        "Memimpin pelaksanaan kegiatan operasional pada Bagian terkait sesuai kebijakan Biro",
        "Mengkoordinasikan pekerjaan seluruh Kepala Subbagian dan memverifikasi dokumen keluar",
        "Menyusun laporan berkala dan usulan kebutuhan sumber daya Bagian"
    ]'::jsonb,
    'Koordinasi operasional tingkat Bagian dan supervisi Kepala Subbagian'
),
(
    'JAB_KASUBAG', 'Kepala Subbagian (Kasubag)', TRUE, 0.0,
    'BIRO_BAGIAN', 'KASUBAG', 'SUBBAGIAN', 'JAB_KABAG', 38,
    '[
        "Melaksanakan layanan teknis administratif harian pada Subbagian",
        "Membagi tugas staf pelaksana serta memverifikasi kelengkapan berkas layanan mahasiswa/pegawai",
        "Menyiapkan draf surat keputusan, laporan transaksi, atau berita acara untuk Kepala Bagian"
    ]'::jsonb,
    'Eksekusi layanan teknis harian Subbagian dan pembinaan staf pelaksana'
),
(
    'JAB_DEKAN', 'Dekan Fakultas', TRUE, 6.0,
    'FAKULTAS_PRODI', 'DEKAN', 'FAKULTAS', 'JAB_REKTOR', 40,
    '[
        "Memimpin penyelenggaraan pendidikan, penelitian, dan pengabdian tingkat Fakultas",
        "Mengkoordinasikan program kerja seluruh Program Studi dan Wakil Dekan di lingkungan Fakultas",
        "Menandatangani surat tugas akademik, ijazah pendamping, dan rekomendasi yudisium Fakultas"
    ]'::jsonb,
    'Otorisasi akademik tingkat Fakultas, pembinaan dosen, dan pengesahan yudisium Fakultas'
),
(
    'JAB_WADEK', 'Wakil Dekan Fakultas', TRUE, 4.0,
    'FAKULTAS_PRODI', 'WADEK', 'FAKULTAS', 'JAB_DEKAN', 42,
    '[
        "Membantu Dekan dalam pengelolaan bidang akademik, kemahasiswaan, dan administrasi Fakultas",
        "Mengkoordinasikan jadwal perkuliahan, evaluasi studi, serta penjaminan mutu tingkat Fakultas"
    ]'::jsonb,
    'Pendampingan pimpinan Fakultas dalam operasional akademik dan sumber daya'
),
(
    'JAB_KAPRODI', 'Ketua Program Studi (Kaprodi)', TRUE, 4.0,
    'FAKULTAS_PRODI', 'KAPRODI', 'PRODI', 'JAB_DEKAN', 45,
    '[
        "Memimpin pengelolaan akademik, kurikulum, dan mutu Program Studi",
        "Memvalidasi KRS mahasiswa, penjadwalan dosen pengampu, serta pengawasan evaluasi studi",
        "Mengesahkan pengajuan ujian akhir dan yudisium tingkat Program Studi"
    ]'::jsonb,
    'Persetujuan KRS prodi, penugasan dosen/pembimbing, dan pengesahan yudisium prodi'
),
(
    'JAB_SEKPRODI', 'Sekretaris Program Studi (Sekprodi)', TRUE, 2.0,
    'FAKULTAS_PRODI', 'SEKPRODI', 'PRODI', 'JAB_KAPRODI', 48,
    '[
        "Membantu Kaprodi menyusun jadwal perkuliahan, distribusi beban mengajar dosen (BKD), dan RPS",
        "Mengelola administrasi tugas akhir, bimbingan akademik, serta dokumentasi akreditasi Program Studi",
        "Menyiapkan berita acara rapat prodi dan rekapitulasi evaluasi pembelajaran semester"
    ]'::jsonb,
    'Administrasi operasional Prodi, penyusunan jadwal, dan dukungan dokumentasi akreditasi'
),
(
    'JAB_KETUA_LPM', 'Ketua Lembaga Penjaminan Mutu (LPM)', TRUE, 4.0,
    'LEMBAGA_UNIT', 'LPM', 'LEMBAGA', 'JAB_REKTOR', 50,
    '[
        "Menyusun standar mutu internal (SPMI) dan audit mutu akademik internal (AMI) tahunan",
        "Mengawal proses akreditasi institusi dan program studi (BAN-PT / LAM)"
    ]'::jsonb,
    'Audit mutu internal dan pengendalian standar akademik kampus'
),
(
    'JAB_KETUA_LPPM', 'Ketua Lembaga Penelitian & Pengabdian (LPPM)', TRUE, 4.0,
    'LEMBAGA_UNIT', 'LPPM', 'LEMBAGA', 'JAB_WAREK_1', 52,
    '[
        "Mengelola program hibah penelitian dosen, publikasi ilmiah, dan kekayaan intelektual",
        "Mengkoordinasikan kegiatan Kuliah Kerja Nyata (KKN) dan pengabdian masyarakat"
    ]'::jsonb,
    'Koordinasi riset, publikasi, dan pengabdian kepada masyarakat'
),
(
    'JAB_KEPALA_UNIT', 'Kepala Unit / Kepala UPT', TRUE, 2.0,
    'LEMBAGA_UNIT', 'KEPALA_UNIT', 'UNIT', 'JAB_WAREK_2', 55,
    '[
        "Memimpin operasional unit pelaksana teknis (TIK, Perpustakaan, Lab, atau PMB)",
        "Menjamin ketersediaan layanan teknis unit bagi sivitas akademika sesuai SLA",
        "Menyusun laporan penggunaan anggaran, inventaris peralatan, dan kinerja staf unit"
    ]'::jsonb,
    'Manajemen operasional Unit Pelaksana Teknis (UPT) dan otorisasi layanan unit'
),
(
    'JAB_TIM_PMB', 'Panitia Penerimaan Mahasiswa Baru', TRUE, 2.0,
    'LEMBAGA_UNIT', 'PMB', 'UNIT', 'JAB_WAREK_3', 58,
    '[
        "Melaksanakan verifikasi berkas pendaftar dan seleksi masuk mahasiswa baru",
        "Melaporkan hasil kelulusan PMB untuk penerbitan NIM ke SIAKAD"
    ]'::jsonb,
    'Seleksi dan verifikasi administrasi PMB'
),
(
    'JAB_DOSEN_TETAP', 'Dosen Tetap Prodi', FALSE, 0.0,
    'FUNGSIONAL', 'DOSEN', 'PRODI', 'JAB_KAPRODI', 70,
    '[
        "Melaksanakan pendidikan dan pengajaran sesuai RPS dan kalender akademik",
        "Melaksanakan penelitian dan publikasi ilmiah bereputasi",
        "Melaksanakan pengabdian kepada masyarakat serta pembimbingan akademik mahasiswa"
    ]'::jsonb,
    'Mengampu perkuliahan, menyetujui KRS bimbingan PA, dan menilai mahasiswa kelas ampu'
),
(
    'JAB_STAF_KEUANGAN', 'Bendahara / Staf Keuangan BAUK', FALSE, 0.0,
    'FUNGSIONAL', 'KEUANGAN', 'BAGIAN', 'JAB_KASUBAG', 75,
    '[
        "Mengelola verifikasi pembayaran tagihan UKT, PMB, dan rekonsiliasi Virtual Account",
        "Memproses pengajuan honorarium mengajar dosen dan tunjangan pegawai"
    ]'::jsonb,
    'Otorisasi keuangan, dispensasi tagihan, dan pencairan honorarium'
),
(
    'JAB_STAF_ADMIN', 'Staf Administrasi / Operator Unit', FALSE, 0.0,
    'FUNGSIONAL', 'TENDIK', 'SUBBAGIAN', 'JAB_KASUBAG', 80,
    '[
        "Melaksanakan layanan surat-menyurat, kearsipan digital, dan input data operasional unit",
        "Mendukung pelaksanaan kegiatan administratif harian sesuai arahan atasan langsung"
    ]'::jsonb,
    'Layanan administratif operasional dan kearsipan harian'
)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    is_structural = EXCLUDED.is_structural,
    bkd_sks_equivalence = EXCLUDED.bkd_sks_equivalence,
    category = EXCLUDED.category,
    default_role_code = EXCLUDED.default_role_code,
    default_scope_type = EXCLUDED.default_scope_type,
    parent_position_code = EXCLUDED.parent_position_code,
    sort_order = EXCLUDED.sort_order,
    default_tupoksi = CASE
        WHEN jsonb_array_length(hris.positions.default_tupoksi) = 0 THEN EXCLUDED.default_tupoksi
        ELSE hris.positions.default_tupoksi
    END,
    authority_summary = COALESCE(hris.positions.authority_summary, EXCLUDED.authority_summary);

-- Sinkronkan pemetaan posisi -> role default pada hris.position_role_mappings
INSERT INTO hris.position_role_mappings (position_id, role_id)
SELECT p.id, r.id
FROM hris.positions p
JOIN iam.roles r ON r.code = p.default_role_code
ON CONFLICT DO NOTHING;

-- Backfill role_code pada penugasan existing agar 1:1 tanpa duplikasi
UPDATE hris.position_assignments pa
SET role_code = p.default_role_code
FROM hris.positions p
WHERE pa.position_id = p.id
  AND pa.role_code IS NULL;
