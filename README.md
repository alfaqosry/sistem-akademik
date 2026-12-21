# Ekosistem Kampus Terpisah (SIAKAD, Manajemen Pegawai, Keuangan, & PMB)

Seluruh aplikasi utama dipisah dalam folder proyek mandiri dan berkomunikasi melalui **REST API** (`x-service-api-key`), **Webhook**, dan **Keycloak SSO** (realm `kampus`):

- `siakad/` — Proyek mandiri **SIAKAD** (`backend` port `4001`, `frontend` port `3100`, `database` `siakad_db` port `5432`)
  - Meliputi Mahasiswa (terbit NIM dari PMB), KRS berkuota, Presensi & Realisasi Mengajar ke HRIS, Nilai & KHS SN-Dikti, Yudisium & Bebas Pustaka SLiMS, Antrean Neo Feeder PDDikti, Adapter LMS, dan Keycloak SSO.
- `manajemen-pegawai/` — Proyek mandiri **Aplikasi Khusus Manajemen Dosen & Karyawan** (`backend` port `4002`, `frontend` port `3101`, `database` `hris_db` port `5433`)
  - Meliputi data induk dosen & tendik, master jabatan, multi-jabatan berbasis SK & ruang lingkup unit, realisasi mengajar, pengajuan honor ke Keuangan, dan Keycloak SSO.
- `keuangan/` — Proyek mandiri **Aplikasi Khusus Keuangan Kampus (BAUK)** (`backend` port `4003`, `frontend` port `3102`, `database` `keuangan_db` port `5436`)
  - Meliputi tarif UKT/SPP, tagihan mahasiswa/PMB, dispensasi KRS, integrasi Bank BRI (`MOCK` -> `BRI_SANDBOX` -> `BRI_PRODUCTION`), pencairan honorarium, dan Keycloak SSO.
- `pmb/` — Proyek mandiri **Aplikasi Khusus Pendaftaran Mahasiswa Baru (PMB)** (`backend` port `4004`, `frontend` port `3103`, `database` `pmb_db` port `5435`)
  - Meliputi gelombang & jalur masuk (`SNBP`, `SNBT`, `MANDIRI`, `RPL`, `PINDAHAN`), validasi data PDDikti, penyimpanan berkas ke MinIO, kelulusan seleksi, tagihan ke Keuangan, finalisasi NIM ke SIAKAD, dan Keycloak SSO.
- `infra/keycloak/kampus-realm.json` — Konfigurasi realm `kampus` dan akun uji SSO (`budi.santoso`, `siti.aminah`, `admin.akademik`, `hris.admin`, `keuangan.admin`, `pmb.panitia`, sandi `kampus123`).
- `docs/` — Cetak biru arsitektur dan skema database.

## Menjalankan Infrastruktur & Seluruh Portal Sekaligus
```bash
# Menyalakan Docker Compose + 4 Backend (4001-4004) + 4 Portal Web (3100-3103)
./scripts/start-all.sh

# Memeriksa kesehatan semua layanan
./scripts/health-all.sh

# Menghentikan 4 Backend & 4 Portal Web
./scripts/stop-all.sh
```

## Menjalankan Masing-Masing Proyek Secara Mandiri
```bash
# 1. Manajemen Pegawai (API 4002, Portal 3101)
cd manajemen-pegawai && npm install && npm run dev:backend

# 2. Keuangan (API 4003, Portal 3102)
cd keuangan && npm install && npm run dev:backend

# 3. SIAKAD (API 4001, Portal 3100)
cd siakad && npm install && npm run dev:backend

# 4. PMB (API 4004, Portal 3103)
cd pmb && npm install && npm run dev:backend
```

## Peta REST API Antar-Folder
- `pmb` -> `keuangan`: `POST /api/v1/invoices` & `POST /api/v1/invoices/:invoiceNumber/briva` serta `GET /api/v1/invoices/check-clearance`
- `keuangan` -> `pmb`: `POST /api/v1/integrations/keuangan/webhook` (notifikasi pelunasan formulir/daftar ulang)
- `pmb` -> `siakad`: `POST /api/v1/students/enroll-from-pmb` (terbitkan NIM resmi setelah berkas valid & daftar ulang lunas)
- `siakad` -> `keuangan`: `GET /api/v1/invoices/check-clearance` (gerbang lunas/dispensasi sebelum KRS/Ujian/Yudisium)
- `keuangan` -> `siakad`: `POST /api/v1/integrations/keuangan/webhook` (notifikasi lunas otomatis buka kunci KRS)
- `siakad` -> `manajemen-pegawai`: `GET /api/v1/employees/:id/roles` dan `POST /api/v1/teaching-realizations`
- `manajemen-pegawai` -> `siakad`: `POST /api/v1/integrations/hris/webhook` (pembaruan jabatan/SK)
- `manajemen-pegawai` -> `keuangan`: `POST /api/v1/payrolls/honor-request` (pengajuan pencairan honor mengajar)
- `keuangan` -> `manajemen-pegawai`: `GET /api/v1/payroll/payroll-source` (ambil master gaji, tunjangan & honor SKS untuk penerbitan slip gaji oleh BAUK)
- `keuangan` (internal): penjadwal payroll otomatis bulanan dengan simulasi transfer gaji ke BRI (`PAYMENT_MODE=MOCK`)
