-- 003_hris_documents_tupoksi.sql: Profil lengkap pegawai/dosen, tupoksi SK, & arsip berkas (Foto, KTP, NPWP, Ijazah, Serdos)

ALTER TABLE hris.employees
    ADD COLUMN IF NOT EXISTS email VARCHAR(160),
    ADD COLUMN IF NOT EXISTS nuptk VARCHAR(24),
    ADD COLUMN IF NOT EXISTS npwp VARCHAR(24),
    ADD COLUMN IF NOT EXISTS bpjs_kesehatan VARCHAR(32),
    ADD COLUMN IF NOT EXISTS bpjs_ketenagakerjaan VARCHAR(32),
    ADD COLUMN IF NOT EXISTS phone_number VARCHAR(32),
    ADD COLUMN IF NOT EXISTS place_of_birth VARCHAR(100),
    ADD COLUMN IF NOT EXISTS date_of_birth DATE,
    ADD COLUMN IF NOT EXISTS gender VARCHAR(1) CHECK (gender IN ('L', 'P')),
    ADD COLUMN IF NOT EXISTS religion VARCHAR(32),
    ADD COLUMN IF NOT EXISTS marital_status VARCHAR(32),
    ADD COLUMN IF NOT EXISTS address TEXT,
    ADD COLUMN IF NOT EXISTS employment_type VARCHAR(32) DEFAULT 'TETAP_YAYASAN',
    ADD COLUMN IF NOT EXISTS golongan_pangkat VARCHAR(32),
    ADD COLUMN IF NOT EXISTS highest_education VARCHAR(32),
    ADD COLUMN IF NOT EXISTS study_field VARCHAR(120),
    ADD COLUMN IF NOT EXISTS serdos_number VARCHAR(64),
    ADD COLUMN IF NOT EXISTS bank_name VARCHAR(64),
    ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(48),
    ADD COLUMN IF NOT EXISTS bank_account_holder VARCHAR(160),
    ADD COLUMN IF NOT EXISTS photo_object_key VARCHAR(255);

UPDATE hris.employees e
SET email = u.email
FROM iam.users u
WHERE e.user_id = u.id
  AND e.email IS NULL;

UPDATE hris.employees
SET employment_type = 'PNS',
    golongan_pangkat = 'III/c',
    highest_education = 'S3',
    study_field = 'Ilmu Komputer',
    place_of_birth = 'Bandung',
    date_of_birth = '1985-01-01',
    gender = 'L',
    religion = 'Islam',
    marital_status = 'Menikah',
    phone_number = '081234567890',
    address = 'Jl. Pendidikan No. 10, Bandung',
    npwp = '09.254.294.3-424.000',
    serdos_number = '1510401018501',
    bank_name = 'BRI',
    bank_account_number = '001101009988501',
    bank_account_holder = 'Budi Santoso'
WHERE external_code = 'emp-budi-001'
  AND npwp IS NULL;

ALTER TABLE hris.positions
    ADD COLUMN IF NOT EXISTS default_tupoksi JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS authority_summary TEXT;

UPDATE hris.positions
SET default_tupoksi = '[
    "Melaksanakan pendidikan dan pengajaran sesuai RPS dan kalender akademik",
    "Melaksanakan penelitian dan publikasi ilmiah bereputasi",
    "Melaksanakan pengabdian kepada masyarakat serta pembimbingan akademik mahasiswa"
]'::jsonb,
    authority_summary = 'Mengampu perkuliahan, menyetujui KRS bimbingan PA, dan menilai mahasiswa kelas ampu'
WHERE code = 'JAB_DOSEN_TETAP' AND jsonb_array_length(default_tupoksi) = 0;

UPDATE hris.positions
SET default_tupoksi = '[
    "Memimpin pengelolaan akademik, kurikulum, dan mutu Program Studi",
    "Memvalidasi KRS mahasiswa, penjadwalan dosen, serta pengawasan evaluasi studi",
    "Mengesahkan pengajuan ujian akhir dan yudisium tingkat Program Studi"
]'::jsonb,
    authority_summary = 'Persetujuan KRS prodi, penugasan penguji/pembimbing, dan pengesahan yudisium prodi'
WHERE code = 'JAB_KAPRODI' AND jsonb_array_length(default_tupoksi) = 0;

INSERT INTO hris.positions (code, name, is_structural, bkd_sks_equivalence, default_tupoksi, authority_summary)
VALUES
(
    'JAB_DEKAN',
    'Dekan Fakultas',
    TRUE,
    6.0,
    '[
        "Memimpin penyelenggaraan pendidikan, penelitian, dan pengabdian tingkat Fakultas",
        "Mengkoordinasikan program kerja seluruh Program Studi di lingkungan Fakultas",
        "Menandatangani surat tugas akademik dan rekomendasi kelulusan Fakultas"
    ]'::jsonb,
    'Otorisasi akademik tingkat Fakultas dan pembinaan dosen'
),
(
    'JAB_KETUA_LPM',
    'Ketua Lembaga Penjaminan Mutu',
    TRUE,
    4.0,
    '[
        "Menyusun standar mutu internal (SPMI) dan audit mutu akademik tahunan",
        "Mengawal akreditasi institusi dan program studi (BAN-PT / LAM)"
    ]'::jsonb,
    'Audit mutu internal dan pengendalian standar akademik'
),
(
    'JAB_TIM_PMB',
    'Panitia Penerimaan Mahasiswa Baru',
    TRUE,
    2.0,
    '[
        "Melaksanakan verifikasi berkas pendaftar dan seleksi masuk mahasiswa baru",
        "Melaporkan hasil kelulusan PMB untuk penerbitan NIM ke SIAKAD"
    ]'::jsonb,
    'Seleksi dan verifikasi administrasi PMB'
),
(
    'JAB_STAF_KEUANGAN',
    'Bendahara / Staf Keuangan BAUK',
    TRUE,
    0.0,
    '[
        "Mengelola verifikasi pembayaran tagihan UKT, PMB, dan rekonsiliasi Virtual Account",
        "Memproses pengajuan honorarium mengajar dosen dan tunjangan pegawai"
    ]'::jsonb,
    'Otorisasi keuangan, dispensasi tagihan, dan pencairan honorarium'
)
ON CONFLICT (code) DO UPDATE
SET default_tupoksi = CASE
        WHEN jsonb_array_length(hris.positions.default_tupoksi) = 0 THEN EXCLUDED.default_tupoksi
        ELSE hris.positions.default_tupoksi
    END,
    authority_summary = COALESCE(hris.positions.authority_summary, EXCLUDED.authority_summary);

ALTER TABLE hris.position_assignments
    ADD COLUMN IF NOT EXISTS tupoksi_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS considering_notes TEXT,
    ADD COLUMN IF NOT EXISTS legal_basis TEXT,
    ADD COLUMN IF NOT EXISTS signer_name VARCHAR(160) DEFAULT 'Prof. Dr. H. Ahmad Fauzi, M.Sc.',
    ADD COLUMN IF NOT EXISTS signer_title VARCHAR(120) DEFAULT 'Rektor Universitas Nusantara',
    ADD COLUMN IF NOT EXISTS signer_nip VARCHAR(32) DEFAULT '196805121993031002';

UPDATE hris.position_assignments pa
SET tupoksi_json = p.default_tupoksi,
    considering_notes = COALESCE(pa.considering_notes, 'Bahwa untuk kelancaran pelaksanaan tridarma perguruan tinggi dan tata kelola unit kerja dipandang perlu menetapkan penugasan jabatan ini.'),
    legal_basis = COALESCE(pa.legal_basis, '1. UU No. 12 Tahun 2012 tentang Pendidikan Tinggi; 2. Permendikbudristek No. 53 Tahun 2023 tentang Penjaminan Mutu Pendidikan Tinggi; 3. Statuta Universitas Nusantara.')
FROM hris.positions p
WHERE pa.position_id = p.id
  AND jsonb_array_length(pa.tupoksi_json) = 0;

CREATE TABLE IF NOT EXISTS hris.employee_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES hris.employees(id) ON DELETE CASCADE,
    doc_type VARCHAR(32) NOT NULL CHECK (
        doc_type IN (
            'PAS_FOTO', 'KTP', 'NPWP', 'IJAZAH_S1', 'IJAZAH_S2', 'IJAZAH_S3',
            'SK_CPNS_TETAP', 'SK_JABATAN', 'SERDOS', 'BPJS', 'REKENING', 'LAINNYA'
        )
    ),
    title VARCHAR(180) NOT NULL,
    document_number VARCHAR(80),
    issuer VARCHAR(160),
    issued_date DATE,
    file_name VARCHAR(200) NOT NULL,
    content_type VARCHAR(120) NOT NULL DEFAULT 'application/pdf',
    file_size INT NOT NULL DEFAULT 0,
    object_storage_key VARCHAR(255) NOT NULL,
    verification_status VARCHAR(24) NOT NULL DEFAULT 'MENUNGGU' CHECK (
        verification_status IN ('MENUNGGU', 'TERVERIFIKASI', 'DITOLAK')
    ),
    notes TEXT,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hris_emp_docs ON hris.employee_documents (employee_id, doc_type);
