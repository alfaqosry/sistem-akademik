# Skema Database PostgreSQL Terintegrasi (SIAKAD + Aplikasi Khusus SDM + Ekosistem Kampus)

Dokumen ini merancang struktur basis data PostgreSQL untuk tumpukan **NestJS + Next.js + PostgreSQL + Keycloak + Redis** yang mendukung regulasi perguruan tinggi Indonesia, **multi-jabatan berbasis SK** dari Aplikasi Khusus SDM, pembayaran **Bank BRI (Mock -> BRIAPI Sandbox -> Production)**, perpustakaan **SLiMS**, dan LMS **Google Classroom -> LMS Internal**.

---

## 1. Strategi Pemisahan Database & Folder Proyek

Sesuai pemisahan folder proyek mandiri (`siakad/`, `manajemen-pegawai/`, `keuangan/`, dan `pmb/`), masing-masing sistem memiliki **database PostgreSQL terpisah** yang hanya saling bertukar data melalui **REST API** dan **Webhook** (tanpa join lintas database secara langsung):

| Database & Folder Proyek | Schema | Cakupan Tabel |
|---|---|---|
| `hris_db` (`manajemen-pegawai/`) | `iam`, `hris` | Akun SSO & *role*, unit kerja, pegawai & dosen, master jabatan, **penugasan multi-jabatan per SK & scope**, pemetaan role, presensi pegawai, BKD, payroll, `teaching_realizations` |
| `keuangan_db` (`keuangan/`) | `finance` | Komponen biaya, tarif UKT/SPP, tagihan mahasiswa/PMB (`invoices`), dispensasi, transaksi BRIVA (`MOCK`/`SANDBOX`/`PRODUCTION`), log gateway, `honor_payout_requests` |
| `pmb_db` (`pmb/`) | `pmb` | Gelombang penerimaan (`admission_waves`), calon mahasiswa (`applicants`), berkas verifikasi (`applicant_documents`), status seleksi & pelunasan daftar ulang |
| `siakad_db` (`siakad/`) | `master`, `academic`, `integration` | Profil PT, prodi PDDikti, semester, DIM (hasil finalisasi PMB), AKM, kelas, KRS, nilai, yudisium/PISN, `hris_employee_cache`, `finance_clearance_cache`, outbox, LMS, SLiMS, Neo Feeder |

---

## 2. Diagram Relasi Entitas Inti (ERD)

```mermaid
erDiagram
    EMPLOYEES ||--o{ POSITION_ASSIGNMENTS : "memiliki banyak"
    POSITIONS ||--o{ POSITION_ASSIGNMENTS : "ditugaskan"
    ORG_UNITS ||--o{ POSITION_ASSIGNMENTS : "lingkup unit"
    POSITIONS ||--o{ POSITION_ROLE_MAPPINGS : "memetakan"
    ROLES ||--o{ POSITION_ROLE_MAPPINGS : "diberikan ke"

    STUDY_PROGRAMS ||--o{ STUDENTS : "menaungi"
    EMPLOYEES ||--o{ STUDENTS : "membimbing PA"
    STUDENTS ||--o{ STUDENT_SEMESTER_STATUSES : "punya AKM"
    STUDENTS ||--o{ INVOICES : "ditagih"
    INVOICES ||--o{ DISPENSATIONS : "memiliki"
    INVOICES ||--o{ PAYMENT_TRANSACTIONS : "dibayar via BRIVA"

    STUDENTS ||--o{ KRS_HEADERS : "mengajukan"
    SEMESTERS ||--o{ KRS_HEADERS : "periode"
    KRS_HEADERS ||--o{ KRS_ITEMS : "berisi"
    CLASS_OFFERINGS ||--o{ KRS_ITEMS : "diambil pada"
    CLASS_OFFERINGS ||--o{ LMS_COURSE_MAPPINGS : "sinkron LMS"

    STUDENTS ||--o{ GRADUATIONS : "yudisium"
    GRADUATIONS ||--o{ SLIMS_CLEARANCE_CHECKS : "cek bebas pustaka"
```

---

## 3. DDL PostgreSQL untuk Tabel-Tabel Kritis

Bagian berikut memuat DDL inti yang menjaga aturan kampus Indonesia, multi-jabatan, kunci transaksi KRS/keuangan, dan konsistensi antar-sistem.

### A. Schema `hris` & `iam` (Multi-Jabatan, SK, & Scoped RBAC)

```sql
CREATE SCHEMA IF NOT EXISTS iam;
CREATE SCHEMA IF NOT EXISTS hris;

CREATE TABLE iam.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sso_subject VARCHAR(128) UNIQUE NOT NULL,
    email VARCHAR(160) UNIQUE NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    user_type VARCHAR(24) NOT NULL CHECK (user_type IN ('STUDENT', 'EMPLOYEE', 'APPLICANT')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE iam.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(64) UNIQUE NOT NULL, -- contoh: DOSEN, KAPRODI, DEKAN, BAAK, BAUK, OP_PDDIKTI
    name VARCHAR(120) NOT NULL,
    target_app VARCHAR(32) NOT NULL CHECK (target_app IN ('SIAKAD', 'HRIS', 'SLIMS', 'LMS', 'ALL'))
);

CREATE TABLE hris.org_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id UUID REFERENCES hris.org_units(id),
    code VARCHAR(32) UNIQUE NOT NULL,
    name VARCHAR(160) NOT NULL,
    unit_type VARCHAR(24) NOT NULL CHECK (unit_type IN ('UNIVERSITAS', 'FAKULTAS', 'PRODI', 'UNIT', 'BIRO'))
);

CREATE TABLE hris.employees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE REFERENCES iam.users(id),
    nip VARCHAR(32) UNIQUE,
    nik VARCHAR(20) UNIQUE NOT NULL, -- wajib validasi kependudukan / PDDikti
    nidn_nidk_nuptk VARCHAR(24) UNIQUE,
    full_name_with_titles VARCHAR(200) NOT NULL,
    employee_kind VARCHAR(24) NOT NULL CHECK (employee_kind IN ('DOSEN', 'TENDIK')),
    homebase_unit_id UUID REFERENCES hris.org_units(id),
    employment_status VARCHAR(24) NOT NULL CHECK (employment_status IN ('AKTIF', 'TUGAS_BELAJAR', 'CUTI', 'PENSIUN', 'NON_AKTIF')),
    academic_rank VARCHAR(48), -- Asisten Ahli, Lektor, Lektor Kepala, Guru Besar
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE hris.positions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(48) UNIQUE NOT NULL, -- contoh: JAB_KAPRODI, JAB_DEKAN, JAB_DOSEN_TETAP
    name VARCHAR(120) NOT NULL,
    is_structural BOOLEAN NOT NULL DEFAULT FALSE,
    bkd_sks_equivalence NUMERIC(4,2) NOT NULL DEFAULT 0 -- pengurang beban SKS BKD
);

-- 1 pegawai dapat memegang banyak jabatan aktif sekaligus berdasarkan SK dan cakupan unit
CREATE TABLE hris.position_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES hris.employees(id),
    position_id UUID NOT NULL REFERENCES hris.positions(id),
    scope_type VARCHAR(24) NOT NULL CHECK (scope_type IN ('UNIVERSITAS', 'FAKULTAS', 'PRODI', 'UNIT')),
    scope_unit_id UUID REFERENCES hris.org_units(id), -- NULL jika UNIVERSITAS
    sk_number VARCHAR(80) NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE, -- NULL jika berlaku tanpa batas akhir tetap
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_assignment_dates CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX idx_pos_assign_active ON hris.position_assignments (employee_id, is_active, start_date, end_date);

CREATE TABLE hris.position_role_mappings (
    position_id UUID NOT NULL REFERENCES hris.positions(id),
    role_id UUID NOT NULL REFERENCES iam.roles(id),
    PRIMARY KEY (position_id, role_id)
);
```

### B. Schema `master`, `pmb`, & `academic` (Mahasiswa, AKM, KRS, Nilai, Kelulusan)

```sql
CREATE SCHEMA IF NOT EXISTS master;
CREATE SCHEMA IF NOT EXISTS pmb;
CREATE SCHEMA IF NOT EXISTS academic;

CREATE TABLE master.study_programs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_unit_id UUID UNIQUE REFERENCES hris.org_units(id),
    pddikti_prodi_code VARCHAR(16) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    degree_level VARCHAR(16) NOT NULL CHECK (degree_level IN ('D3', 'D4', 'S1', 'S2', 'S3', 'PROFESI')),
    max_study_semesters INT NOT NULL DEFAULT 14
);

CREATE TABLE master.semesters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pddikti_semester_code VARCHAR(5) UNIQUE NOT NULL, -- contoh: 20261 (2026 Ganjil)
    name VARCHAR(64) NOT NULL,
    semester_type VARCHAR(16) NOT NULL CHECK (semester_type IN ('GANJIL', 'GENAP', 'ANTARA')),
    krs_start_at TIMESTAMPTZ NOT NULL,
    krs_end_at TIMESTAMPTZ NOT NULL,
    grade_lock_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE academic.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID UNIQUE REFERENCES iam.users(id),
    nim VARCHAR(32) UNIQUE NOT NULL,
    study_program_id UUID NOT NULL REFERENCES master.study_programs(id),
    admission_semester_id UUID NOT NULL REFERENCES master.semesters(id),
    advisor_employee_id UUID REFERENCES hris.employees(id), -- Dosen PA
    nik VARCHAR(20) NOT NULL, -- wajib PDDikti
    nisn VARCHAR(16),
    full_name VARCHAR(160) NOT NULL,
    mother_maiden_name VARCHAR(160) NOT NULL, -- wajib validasi PDDikti
    ukt_group INT,
    is_kip_kuliah BOOLEAN NOT NULL DEFAULT FALSE,
    current_status VARCHAR(24) NOT NULL CHECK (current_status IN ('AKTIF', 'CUTI', 'NON_AKTIF', 'LULUS', 'DO', 'MENGUNDURKAN_DIRI')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Aktivitas Kuliah Mahasiswa (AKM) per semester untuk PDDikti & syarat batas SKS KRS
CREATE TABLE academic.student_semester_statuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES academic.students(id),
    semester_id UUID NOT NULL REFERENCES master.semesters(id),
    status VARCHAR(24) NOT NULL CHECK (status IN ('AKTIF', 'CUTI', 'NON_AKTIF', 'KAMPUS_MERDEKA', 'LULUS')),
    ips NUMERIC(3,2) NOT NULL DEFAULT 0.00,
    ipk NUMERIC(3,2) NOT NULL DEFAULT 0.00,
    semester_sks INT NOT NULL DEFAULT 0,
    cumulative_sks INT NOT NULL DEFAULT 0,
    max_allowed_sks INT NOT NULL DEFAULT 24,
    UNIQUE (student_id, semester_id)
);

CREATE TABLE academic.class_offerings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    semester_id UUID NOT NULL REFERENCES master.semesters(id),
    study_program_id UUID NOT NULL REFERENCES master.study_programs(id),
    course_code VARCHAR(24) NOT NULL,
    course_name VARCHAR(160) NOT NULL,
    sks INT NOT NULL CHECK (sks > 0),
    class_name VARCHAR(16) NOT NULL, -- contoh: A, B, Reg-1
    lecturer_employee_id UUID NOT NULL REFERENCES hris.employees(id),
    capacity INT NOT NULL CHECK (capacity > 0),
    enrolled_count INT NOT NULL DEFAULT 0 CHECK (enrolled_count <= capacity)
);

CREATE TABLE academic.krs_headers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES academic.students(id),
    semester_id UUID NOT NULL REFERENCES master.semesters(id),
    approval_status VARCHAR(24) NOT NULL CHECK (approval_status IN ('DRAFT', 'DIAJUKAN', 'DISETUJUI_PA', 'DITOLAK')),
    approved_by_employee_id UUID REFERENCES hris.employees(id),
    approved_at TIMESTAMPTZ,
    total_sks INT NOT NULL DEFAULT 0 CHECK (total_sks <= 24),
    UNIQUE (student_id, semester_id)
);

CREATE TABLE academic.krs_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    krs_header_id UUID NOT NULL REFERENCES academic.krs_headers(id) ON DELETE CASCADE,
    class_offering_id UUID NOT NULL REFERENCES academic.class_offerings(id),
    is_mbkm_conversion BOOLEAN NOT NULL DEFAULT FALSE,
    numeric_score NUMERIC(5,2),
    letter_grade VARCHAR(4),
    grade_point NUMERIC(3,2),
    is_grade_locked BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (krs_header_id, class_offering_id)
);

CREATE TABLE academic.graduations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID UNIQUE NOT NULL REFERENCES academic.students(id),
    yudisium_decree_number VARCHAR(80) NOT NULL,
    yudisium_date DATE NOT NULL,
    final_ipk NUMERIC(3,2) NOT NULL,
    total_sks INT NOT NULL,
    pisn_number VARCHAR(64) UNIQUE, -- Penomoran Ijazah Nasional
    skpi_document_key VARCHAR(255),
    is_slims_cleared BOOLEAN NOT NULL DEFAULT FALSE, -- wajib TRUE dari SLiMS sebelum terbit ijazah
    is_finance_cleared BOOLEAN NOT NULL DEFAULT FALSE
);
```

### C. Schema `finance` (Tagihan, Dispensasi, & BRIVA Mode Simulasi -> Production)

```sql
CREATE SCHEMA IF NOT EXISTS finance;

CREATE TABLE finance.invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_number VARCHAR(40) UNIQUE NOT NULL,
    student_id UUID REFERENCES academic.students(id),
    applicant_id UUID, -- diisi jika masih tagihan daftar ulang PMB sebelum terbit NIM
    semester_id UUID REFERENCES master.semesters(id),
    invoice_kind VARCHAR(24) NOT NULL CHECK (invoice_kind IN ('PMB_FORM', 'DAFTAR_ULANG', 'UKT_SPP', 'SKS', 'WISUDA', 'LAINNYA')),
    total_amount BIGINT NOT NULL CHECK (total_amount > 0), -- dalam Rupiah bulat
    paid_amount BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(24) NOT NULL CHECK (status IN ('UNPAID', 'PARTIAL', 'PAID', 'EXPIRED', 'CANCELLED')),
    due_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_invoice_owner CHECK (student_id IS NOT NULL OR applicant_id IS NOT NULL)
);

CREATE TABLE finance.dispensations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES finance.invoices(id),
    approved_by_user_id UUID NOT NULL REFERENCES iam.users(id),
    reason TEXT NOT NULL,
    allow_krs BOOLEAN NOT NULL DEFAULT TRUE,
    allow_exam BOOLEAN NOT NULL DEFAULT FALSE,
    valid_until DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE finance.payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL REFERENCES finance.invoices(id),
    payment_mode VARCHAR(20) NOT NULL CHECK (payment_mode IN ('MOCK', 'BRI_SANDBOX', 'BRI_PRODUCTION')),
    channel VARCHAR(32) NOT NULL DEFAULT 'BRIVA',
    virtual_account_no VARCHAR(32) NOT NULL,
    idempotency_key VARCHAR(128) UNIQUE NOT NULL, -- mencegah pelunasan tercatat ganda
    external_trx_id VARCHAR(128),
    amount BIGINT NOT NULL CHECK (amount > 0),
    status VARCHAR(24) NOT NULL CHECK (status IN ('PENDING', 'SUCCESS', 'FAILED', 'EXPIRED')),
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE finance.payment_gateway_logs (
    id BIGSERIAL PRIMARY KEY,
    payment_transaction_id UUID REFERENCES finance.payment_transactions(id),
    payment_mode VARCHAR(20) NOT NULL,
    direction VARCHAR(12) NOT NULL CHECK (direction IN ('OUTBOUND', 'WEBHOOK')),
    endpoint VARCHAR(255) NOT NULL,
    http_status INT,
    request_payload JSONB,
    response_payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### D. Schema `integration` (Outbox Event, Google Classroom/LMS, SLiMS, PDDikti, & Audit)

```sql
CREATE SCHEMA IF NOT EXISTS integration;

-- Transactional Outbox: menjamin event lintas modul/aplikasi pasti terkirim
CREATE TABLE integration.outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type VARCHAR(48) NOT NULL, -- contoh: INVOICE, KRS, EMPLOYEE, STUDENT
    aggregate_id UUID NOT NULL,
    event_name VARCHAR(96) NOT NULL, -- contoh: keuangan.tagihan.terbayar
    payload JSONB NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED')),
    retry_count INT NOT NULL DEFAULT 0,
    next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);

CREATE INDEX idx_outbox_pending ON integration.outbox_events (status, next_retry_at);

-- Pemetaan kelas SIAKAD ke Google Classroom (awal) atau LMS Internal (nanti)
CREATE TABLE integration.lms_course_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_offering_id UUID NOT NULL REFERENCES academic.class_offerings(id),
    lms_mode VARCHAR(24) NOT NULL CHECK (lms_mode IN ('GOOGLE_CLASSROOM', 'INTERNAL_LMS')),
    external_course_id VARCHAR(128) NOT NULL,
    external_course_link TEXT,
    last_synced_at TIMESTAMPTZ,
    UNIQUE (class_offering_id, lms_mode)
);

-- Log pemeriksaan bebas pustaka & sinkronisasi anggota SLiMS
CREATE TABLE integration.slims_clearance_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES academic.students(id),
    purpose VARCHAR(24) NOT NULL CHECK (purpose IN ('CUTI', 'PINDAH', 'YUDISIUM')),
    is_cleared BOOLEAN NOT NULL,
    unreturned_books_count INT NOT NULL DEFAULT 0,
    unpaid_fines_amount BIGINT NOT NULL DEFAULT 0,
    raw_response JSONB,
    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Antrean sinkronisasi Neo Feeder PDDikti (Checkpoint 1 & 2)
CREATE TABLE integration.pddikti_sync_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    semester_id UUID NOT NULL REFERENCES master.semesters(id),
    entity_type VARCHAR(32) NOT NULL, -- MAHASISWA, KRS, AKM, NILAI, KELULUSAN
    entity_id UUID NOT NULL,
    checkpoint INT NOT NULL CHECK (checkpoint IN (1, 2)),
    sync_status VARCHAR(24) NOT NULL DEFAULT 'QUEUED' CHECK (sync_status IN ('QUEUED', 'VALIDATED', 'SYNCED', 'ERROR')),
    error_message TEXT,
    last_synced_at TIMESTAMPTZ
);

-- Audit log permanen untuk perubahan sensitif (nilai, tagihan, SK jabatan)
CREATE TABLE integration.audit_logs (
    id BIGSERIAL PRIMARY KEY,
    actor_user_id UUID REFERENCES iam.users(id),
    actor_role_context VARCHAR(80),
    action VARCHAR(64) NOT NULL,
    target_schema VARCHAR(32) NOT NULL,
    target_table VARCHAR(64) NOT NULL,
    target_id UUID,
    before_data JSONB,
    after_data JSONB,
    ip_address INET,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 4. Ringkasan Aturan Integritas Lintas Tabel

1. **Gerbang KRS Terkunci Database**: Syarat mahasiswa boleh menyimpan `academic.krs_headers` adalah memiliki baris `finance.invoices` berstatus `PAID` pada semester aktif **atau** memiliki `finance.dispensations` dengan `allow_krs = TRUE` dan `valid_until >= CURRENT_DATE`.
2. **Anti-Bentrok Kuota Kelas**: Penambahan baris di `academic.krs_items` memperbarui `enrolled_count` di `academic.class_offerings` dalam transaksi database terkunci (`SELECT ... FOR UPDATE`), dengan batasan keras `CHECK (enrolled_count <= capacity)`.
3. **Anti-Double Bayar BRIVA**: `finance.payment_transactions.idempotency_key` bersifat `UNIQUE`, sehingga *webhook* atau simulasi ganda tidak akan memicu pelunasan kedua.
4. **Perubahan Nilai Pascakunci**: Saat `academic.krs_items.is_grade_locked = TRUE`, revisi nilai wajib menulis catatan `before_data` dan `after_data` di `integration.audit_logs`.
