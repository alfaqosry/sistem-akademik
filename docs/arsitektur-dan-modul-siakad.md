# Rancangan Arsitektur dan Modul Sistem Informasi Akademik (SIAKAD) Kampus Indonesia

Dokumen ini menjadi cetak biru awal sistem akademik kampus yang selaras dengan regulasi pendidikan tinggi di Indonesia (SN-Dikti / Permendikbudristek No. 53 Tahun 2023, pelaporan PDDikti Neo Feeder, PISN, SISTER, dan UU PDP No. 27 Tahun 2022).

## 1. Keputusan Tumpukan Teknologi & Asumsi Dasar
Rancangan ini menetapkan tumpukan teknologi modern berbasis **TypeScript penuh** (berbagi tipe data dan kontrak antar-layanan) yang fleksibel untuk PTN maupun PTS:
- **Pemisahan Proyek & Repositori**: Sistem dipisah menjadi **empat proyek/folder mandiri** (ditambah adapter ke sistem eksternal seperti SLiMS, Google Classroom/LMS Internal, dan BRI) yang seluruhnya berkomunikasi lewat **REST API** (`x-service-api-key`) dan **Webhook**:
  - Folder `siakad/` (`siakad_db`, backend NestJS + frontend Next.js)
  - Folder `manajemen-pegawai/` (`hris_db`, backend NestJS + frontend Next.js)
  - Folder `keuangan/` (`keuangan_db`, backend NestJS + frontend Next.js)
  - Folder `pmb/` (`pmb_db`, backend NestJS + frontend Next.js)
- **Gaya Arsitektur per Aplikasi**: *Modular Monolith* pada masing-masing folder proyek agar tiap tim bisa mengembangkan & men-deploy secara terpisah.
- **Backend & Worker**: **NestJS (TypeScript)** untuk REST API serta **BullMQ + Redis** untuk antrean asinkron (sinkronisasi BRI, PDDikti, Google Classroom, SLiMS, dan webhook antar-aplikasi).
- **Frontend Portal**: **Next.js (React + TypeScript)** terpisah di masing-masing folder (`siakad/frontend`, `manajemen-pegawai/frontend`, `keuangan/frontend`, dan `pmb/frontend`).
- **Database & Penyimpanan**: **PostgreSQL terpisah** (`siakad_db`, `hris_db`, `keuangan_db`, dan `pmb_db`), **MinIO/S3** untuk berkas dokumen, dan **Gotenberg/Puppeteer** untuk cetak PDF.
- **SSO & Otorisasi**: **Keycloak** (OIDC/SAML2) untuk login tunggal lintas SIAKAD, Aplikasi SDM, SLiMS, dan Google Workspace.
- **Satuan Waktu Akademik**: Tahun Akademik dan Semester (Ganjil, Genap, dan Semester Antara/Pendek).

---

## 2. Peta Domain dan Modul Utama

| No | Domain / Modul | Sub-Modul Utama | Aturan Kampus Indonesia yang Tercakup |
|---|---|---|---|
| 1 | **Master Institusi & Kurikulum** | Profil PT, Fakultas, Program Studi, Jenjang (D3/D4/S1/S2/S3/Profesi), Kalender Akademik, Kurikulum OBE/KKNI, Mata Kuliah, Prasyarat & Ekuivalensi, Skala Nilai | Kode Prodi & Kode PT PDDikti, batas masa studi, bobot SKS teori/praktikum/lapangan, pemetaan CPL–CPMK (*Outcome-Based Education*) |
| 2 | **Pendaftaran (PMB)** | Gelombang & Jalur Masuk (SNBP/SNBT/Mandiri/RPL/Alih Jenjang), Formulir & Berkas, Ujian/Seleksi, Pengumuman, Daftar Ulang, Penetapan NIM | Verifikasi NIK/NISN/ijazah asal, jalur RPL (Rekognisi Pembelajaran Lampau), konversi nilai pindahan |
| 3 | **Manajemen Mahasiswa** | Data Induk Mahasiswa (DIM), Riwayat Status per Semester (Aktif, Cuti, Non-Aktif, Mengundurkan Diri, DO, Lulus), Dosen Pembimbing Akademik (PA), Beasiswa/KIP-Kuliah, Alumni & *Tracer Study* | Validasi NIK & data ibu kandung (wajib PDDikti), aturan maksimal cuti, evaluasi studi awal/akhir, status AKM (*Aktivitas Kuliah Mahasiswa*) |
| 4 | **Manajemen Akademik & Perkuliahan** | Penawaran Kelas & Jadwal Kuliah/Ruang, KRS (Kartu Rencana Studi) & Persetujuan PA, Presensi Dosen & Mahasiswa, Penilaian (UTS/UAS/Tugas/Praktikum) & KHS, Perhitungan IPS/IPK, MBKM, Tugas Akhir/Skripsi/Tesis, Yudisium, Wisuda, Ijazah/Transkrip/SKPI | Batas SKS berdasarkan IPS (maks. 24 SKS), syarat kehadiran ujian (umumnya >= 75%), konversi hingga 20 SKS per semester untuk MBKM, pengajuan PISN (Penomoran Ijazah Nasional), penerbitan SKPI |
| 5 | **Penghubung Pegawai & Dosen (SDM Bridge)** | Sinkronisasi profil dosen & tendik dari **Aplikasi Khusus SDM/HRIS**, homebase prodi, penugasan ajar & PA, pengiriman realisasi tatap muka & beban SKS untuk BKD/honor | Nomor registrasi dosen (NIDN/NIDK/NUPTK), kuota SKS ajar & rasio dosen-mahasiswa, sinkronisasi profil/kinerja ke SISTER (data induk, cuti, & payroll dikelola di Aplikasi Khusus SDM) |
| 6 | **Manajemen Keuangan Mahasiswa** | Komponen Biaya & Tarif (UKT / SPP / SKS / Praktikum / Wisuda), Penetapan Kelompok UKT/KIP-K, Pembuatan Tagihan Otomatis per Periode, Integrasi *Virtual Account* / *Payment Gateway*, Dispensasi/Cicilan, Rekonsiliasi & Jurnal Penerimaan | Pemblokiran KRS/UTS/UAS/Yudisium berbasis status lunas atau surat dispensasi resmi, pelaporan status pembiayaan mahasiswa ke PDDikti |
| 7 | **Kepatuhan, Pelaporan & Tata Kelola** | Sinkronisasi PDDikti (Neo Feeder), Penjaminan Mutu Internal (SPMI/AMI), Audit Log Perubahan Nilai & Keuangan, Hak Akses (RBAC), Manajemen Dokumen & Tanda Tangan Elektronik (TTE) | Pelaporan dua tahap (Checkpoint 1: KRS/awal semester, Checkpoint 2: AKM & nilai/akhir semester), perlindungan data pribadi sesuai UU PDP |

---

## 3. Arsitektur Sistem dan Alur Data Inti

```mermaid
flowchart TD
    U1["Calon Mahasiswa dan Mahasiswa"] --> GW["Portal Web dan API Gateway (RBAC & SSO)"]
    U2["Dosen dan Tenaga Kependidikan"] --> GW
    U3["Admin Akademik, Keuangan, SDM, Pimpinan"] --> GW

    GW --> M1["Modul PMB & Registrasi"]
    GW --> M2["Modul Mahasiswa & Alumni"]
    GW --> M3["Modul Akademik & Kurikulum"]
    GW --> M4["Adapter SDM & Dosen (Bridge)"]
    GW --> M5["Modul Keuangan & Tagihan"]
    GW --> M6["Modul Pelaporan & Kepatuhan"]

    M1 --> DB[("Database Utama PostgreSQL")]
    M2 --> DB
    M3 --> DB
    M4 --> DB
    M5 --> DB
    M6 --> DB

    M5 -->|"Status Lunas atau Dispensasi"| M3
    M4 -->|"Profil Aktif, Homebase, Jabfung"| M3
    M3 -->|"Realisasi Ajar, BKD, Honor"| M4
    M1 -->|"Daftar Ulang & NIM"| M2
    M2 -->|"Status AKM & Profil"| M6
    M3 -->|"KRS, Kelas, Nilai, Lulusan"| M6

    M5 <-->|"Virtual Account & Callback"| EXT1["Bank / Payment Gateway"]
    M6 <-->|"Web Service Sinkronisasi"| EXT2["PDDikti Neo Feeder & PISN"]
    M4 <-->|"Sinkronisasi Pegawai dan Realisasi"| EXT3["Aplikasi Khusus Manajemen Dosen & Karyawan"]
    GW -->|"OTP, Tagihan, Pengumuman"| EXT4["Email / WhatsApp / TTE"]
```

### Alur Lintas Modul yang Wajib Terkunci Aturan
1. **PMB -> Keuangan -> Mahasiswa**: Calon mahasiswa yang dinyatakan lulus seleksi mendapat tagihan daftar ulang. Setelah status pembayaran terverifikasi lunas oleh Modul Keuangan, sistem otomatis menerbitkan NIM dan memindahkan data menjadi Data Induk Mahasiswa (DIM).
2. **Keuangan -> Akademik (Gerbang KRS & Ujian)**: Mahasiswa baru bisa mengisi KRS jika status semester sebelumnya bersih, berstatus Aktif, dan tagihan registrasi semester berjalan sudah lunas (atau memiliki dispensasi bertanggal jatuh tempo dari Keuangan).
3. **SDM -> Akademik**: Hanya dosen dengan status aktif dan penugasan resmi di semester berjalan yang dapat dipilih sebagai pengampu kelas, pembimbing akademik (PA), atau pembimbing/penguji tugas akhir.
4. **Akademik -> Pelaporan (PDDikti)**: Penguncian nilai oleh dosen/prodi menghasilkan KHS, menghitung ulang IPS/IPK, lalu masuk ke antrean validasi operator PDDikti sebelum dikirim ke Neo Feeder. Perubahan nilai setelah periode tutup hanya bisa dilakukan lewat alur *Berita Acara Perubahan Nilai* dengan persetujuan Kaprodi/Dekan dan tercatat di audit log.

---

## 4. Matriks Peran Pengguna (Multi-Role & Scoped RBAC)

Sistem memakai model **Multi-Role & Scoped RBAC**: satu akun pengguna (pegawai/dosen) dapat memegang **lebih dari satu peran/jabatan aktif secara bersamaan**, dan setiap peran terikat pada **ruang lingkup unit** (*Universitas*, *Fakultas*, *Program Studi*, atau *Unit Kerja*) serta masa berlaku SK yang disinkronkan dari **Aplikasi Khusus SDM & Dosen**.

| Peran | Hak Akses Utama | Batasan Penting & Cakupan Unit |
|---|---|---|
| **Calon Mahasiswa** | Isi formulir PMB, unggah berkas, lihat tagihan daftar ulang, lihat hasil seleksi | Tidak bisa mengubah status kelulusan; hanya data dirinya |
| **Mahasiswa** | Lihat jadwal, ajukan KRS, lihat presensi, KHS, transkrip sementara, ajukan cuti/TA, bayar tagihan | KRS terkunci setelah masa revisi; tidak bisa mengubah nilai atau status tagihan |
| **Dosen / PA** | Validasi KRS bimbingan, isi berita acara & presensi kelas, input nilai, bimbingan TA, lihat rekap BKD | Terbatas pada kelas yang diampu & mahasiswa bimbingan PA dalam rentang jadwal input nilai |
| **Kaprodi / Dekan** | Susun kurikulum & jadwal, tetapkan PA/dosen pengampu, setujui cuti/revisi nilai/yudisium | Terbatas pada Prodi (untuk Kaprodi) atau Fakultas (untuk Dekan) sesuai SK aktif; tidak mengelola mutasi keuangan langsung |
| **Admin Akademik (BAAK)** | Kelola kalender akademik, kelas, validasi kelulusan, yudisium, pencetakan ijazah/transkrip | Sesuai unit/fakultas atau tingkat universitas; perubahan data sensitif tercatat di audit log |
| **Admin Keuangan (BAUK)** | Kelola tarif UKT/SPP, terbitkan tagihan massal, terbitkan dispensasi, rekonsiliasi VA | Tidak bisa mengubah nilai akademik atau KRS |
| **Admin SDM / Kepegawaian (di Aplikasi SDM)** | Kelola data pegawai/dosen, **multi-jabatan berbasis SK**, role mapping, kontrak, presensi & penggajian | Dikelola di Aplikasi Khusus SDM lalu disinkronkan ke SSO & SIAKAD; tidak mengakses transaksi nilai mahasiswa |
| **Operator PDDikti** | Validasi anomali data (NIK, SKS, AKM, nilai), sinkronisasi Neo Feeder & pengajuan PISN | Hanya membaca & menyinkronkan data tervalidasi, bukan mengubah data asal sepihak |

> [!NOTE]
> Jika seorang dosen sekaligus menjabat **Kaprodi TI**, **Ketua LPM**, dan **Tim Seleksi PMB**, SIAKAD menggabungkan izin (*permission union*) dari seluruh jabatan aktifnya dengan tetap menjaga batas cakupan tiap jabatan (misalnya hak Kaprodi hanya berlaku untuk data Prodi TI, tidak melebar ke prodi lain). Di antarmuka portal tersedia **pemilih konteks peran/jabatan (*Role Switcher*)** agar tampilan menu tetap rapi.

---

## 5. Urutan Implementasi Bertahap (Roadmap Pembangunan)

1. **Fase 1 — Fondasi & Data Induk**: Autentikasi/RBAC (SSO), Master Institusi (Prodi, Tahun Akademik, Kurikulum, MK), **Adapter Sinkronisasi ke Aplikasi Khusus SDM/Dosen**, dan Master Mahasiswa.
2. **Fase 2 — Siklus Semester Inti & Simulasi BRI**: Manajemen Keuangan (tagihan & Virtual Account) memakai **Mode Simulasi BRI** (*Mock Simulator* lokal + **BRIAPI Sandbox**), Penjadwalan, KRS & Persetujuan PA, Presensi, serta Penilaian & KHS.
3. **Fase 3 — PMB, Kelulusan, SLiMS & Google Classroom**: Portal PMB + daftar ulang otomatis jadi NIM, modul MBKM, Tugas Akhir/Skripsi, Yudisium, Transkrip, SKPI, PISN, integrasi **SLiMS** (sinkronisasi anggota & cek bebas pustaka), integrasi **Google Classroom** (kelas & peserta KRS), serta **UAT & aktivasi PKS BRI Production** menjelang *go-live*.
4. **Fase 4 — Kepatuhan, SDM Lanjutan & LMS Internal**: Konektor sinkronisasi PDDikti Neo Feeder, **sinkronisasi penuh BKD/honor mengajar & SISTER dua arah dengan Aplikasi Khusus SDM**, analitik pimpinan, audit SPMI, serta transisi/penambahan **LMS Internal** lewat kontrak adapter yang sama.

---

## 6. Rancangan Integrasi Menyeluruh (Internal & Eksternal)

Agar tidak ada data ganda (*silo*) antar-bagian, integrasi dibangun di atas **Single Source of Truth (SSOT)**, **API Internal**, **Event Bus (Outbox Pattern)**, dan **Integration Gateway** untuk sistem luar.

### A. Pemilik Data Tunggal (Single Source of Truth)
Setiap data induk hanya boleh diubah oleh satu modul pemilik (*owner*); modul lain hanya mengakses lewat antarmuka layanan (*service interface*) atau menyimpan ID referensi:
- **IAM & SSO Terpusat**: Akun pengguna, kata sandi, sesi login, dan token otorisasi (*claims* multi-role & unit yang disinkronkan dari Aplikasi SDM).
- **Master Institusi**: Fakultas, program studi, kurikulum, mata kuliah, tahun akademik.
- **Aplikasi Khusus SDM/HRIS (Sistem Terpisah)**: Data induk pegawai & dosen, kontrak, **master jabatan, penugasan multi-jabatan per SK & masa berlaku, pemetaan role–jabatan**, jabatan fungsional/struktural, NIDN/NIDK/NUPTK, presensi kerja, cuti pegawai, dan penggajian (*payroll*). SIAKAD menyimpan salinan baca (*read-only cache*) untuk operasional akademik & otorisasi.
- **Mahasiswa**: Data induk mahasiswa (DIM), NIM, status aktif/cuti/lulus, dosen PA.
- **Keuangan**: Tarif, tagihan, beasiswa, dispensasi, status pembayaran.
- **Akademik**: Jadwal kelas, KRS, presensi, nilai, tugas akhir, yudisium.

### B. Integrasi Antar-Modul Internal (Sinkron & Event-Driven)
Sistem menggabungkan dua pola komunikasi internal:
1. **Validasi Sinkron (*Real-Time Gate*)** — dipanggil langsung saat aksi butuh kepastian seketika:
   - *Pengisian KRS / Cetak Kartu Ujian / Daftar Yudisium* -> Modul Akademik memanggil Modul Keuangan (cek lunas/dispensasi) dan Modul Mahasiswa (cek status aktif & bebas sanksi).
   - *Penjadwalan Kelas* -> Modul Akademik memvalidasi keaktifan dosen dan batas SKS ajar dari data sinkronisasi **Aplikasi Khusus SDM** (via Adapter SDM).
2. **Aliran Kejadian Asinkron (*Domain Events + Transactional Outbox*)** — dipanggil otomatis di latar belakang dengan jaminan terkirim (*retry* otomatis jika gagal):

| Kejadian (*Event*) | Modul Pengirim | Aksi Otomatis di Modul Penerima |
|---|---|---|
| `pmb.daftar_ulang.lunas` | Keuangan | **Mahasiswa**: terbitkan NIM & buat DIM -> **IAM**: buat akun SSO mahasiswa -> **Notifikasi**: kirim NIM & panduan login |
| `keuangan.tagihan.terbayar` | Keuangan | **Akademik**: buka kunci KRS/UTS/UAS/Yudisium -> **Pelaporan**: perbarui status pembiayaan mahasiswa |
| `akademik.krs.disetujui_pa` | Akademik | **LMS**: daftarkan mahasiswa ke kelas e-learning -> **Keuangan**: hitung tagihan variabel per SKS (jika berlaku) -> **Pelaporan**: antrekan ke Checkpoint 1 PDDikti |
| `sdm.pegawai.diperbarui` | Aplikasi SDM (via Adapter) | **SIAKAD**: perbarui data referensi dosen/prodi & status aktif mengajar -> **IAM**: sesuaikan akun SSO -> **SLiMS**: perbarui anggota pegawai/dosen |
| `sdm.jabatan_role.diperbarui` | Aplikasi SDM (via Adapter) | **IAM & SIAKAD**: perbarui daftar jabatan aktif (1 orang bisa N jabatan), cakupan unit (Prodi/Fakultas/Univ), dan pencabutan otomatis akses jabatan yang masa SK-nya habis |
| `akademik.presensi.tersimpan` | Akademik | **Aplikasi SDM (via Adapter)**: kirim realisasi tatap muka dosen & SKS mengajar untuk bahan BKD dan perhitungan honorarium di payroll SDM |
| `akademik.nilai.dikunci` | Akademik | **Mahasiswa**: hitung ulang IPS/IPK & evaluasi masa studi -> **Pelaporan**: antrekan ke Checkpoint 2 PDDikti |
| `akademik.lulusan.yudisium` | Akademik | **Mahasiswa**: ubah status ke Lulus -> **Keuangan**: tutup tagihan semester & buat tagihan wisuda -> **Pelaporan**: siapkan PISN, SKPI, & buka akun Alumni |

### C. Integrasi Ekosistem Kampus & Layanan Eksternal
Semua koneksi keluar melewati **Integration Adapter** terpisah agar perubahan API vendor/pemerintah tidak merusak inti aplikasi:

```mermaid
flowchart LR
    CORE["Inti SIAKAD dan Event Bus"] --> AD1["Adapter Keuangan"]
    CORE --> AD2["Adapter Akademik Kampus"]
    CORE --> AD3["Adapter Regulasi Pemerintah"]
    CORE --> AD4["Adapter Identitas dan Dokumen"]
    CORE --> AD5["Adapter SDM / HRIS"]

    AD1 <-->|"VA, QRIS, Webhook Lunas"| BANK["Bank / Payment Gateway"]
    AD2 <-->|"Sinkron Kelas, Peserta, Nilai"| LMS["LMS (Google Classroom ke LMS Internal)"]
    AD2 <-->|"Anggota dan Cek Bebas Pustaka"| LIB["Perpustakaan (SLiMS) dan Lab"]
    AD3 <-->|"Sinkronisasi Data & KIP-Kuliah"| PDD["PDDikti, PISN & KIP-Kuliah"]
    AD5 <-->|"Profil Dosen/Tendik dan Realisasi BKD/Honor"| HRIS["Aplikasi Khusus Manajemen Dosen & Karyawan"]
    HRIS <-->|"Portofolio & BKD"| SIS["SISTER Kemdikbud"]
    AD4 <-->|"OIDC / SAML2 Login Tunggal"| SSO["SSO Kampus"]
    AD4 <-->|"Penandatanganan Dokumen"| TTE["Layanan TTE (BSrE/Vendor)"]
```

- **Satu Login untuk Semua (SSO)**: Mahasiswa, dosen, dan pegawai login sekali untuk masuk ke Portal SIAKAD, LMS/E-Learning, Perpustakaan, dan Email kampus.
- **Bebas Pustaka & Bebas Lab Otomatis**: Saat mahasiswa mendaftar yudisium atau mengajukan surat pindah/cuti, SIAKAD langsung mengecek status pinjaman buku/alat ke sistem Perpustakaan dan Laboratorium lewat API.
- **Rekonsiliasi Keuangan Tanpa Manual**: Pembayaran lewat Virtual Account atau QRIS memicu *webhook* bank ke SIAKAD dalam hitungan detik, sehingga hak KRS langsung terbuka tanpa verifikasi struk oleh admin.

---

## 7. Keputusan & Rencana Integrasi Pembayaran Bank BRI (Mode Simulasi Awal)

Berdasarkan pilihan perencanaan saat ini, jalur pembayaran utama SIAKAD ditetapkan menggunakan **Bank BRI (BRIVA / SNAP BI)** dengan pendekatan **simulasi bertahap tanpa PKS di awal**:

### A. Tiga Mode Lingkungan pada Adapter Keuangan BRI
Adapter Keuangan memiliki satu saklar konfigurasi (`PAYMENT_MODE`) tanpa mengubah alur Modul Keuangan maupun Akademik:
1. **`MOCK` (Simulator Internal SIAKAD)**:
   - Dipakai selama pengembangan harian dan uji alur bisnis (*end-to-end*) secara lokal.
   - Admin/developer dapat memicu simulasi **Lunas**, **Gagal**, **Kadaluarsa**, atau **Duplikat Callback** lewat halaman/API penguji internal.
   - Menguji langsung pemicuan event `pmb.daftar_ulang.lunas` (terbit NIM) dan `keuangan.tagihan.terbayar` (buka kunci KRS/Ujian/Yudisium) serta *idempotency* (mencegah tagihan terhitung lunas dua kali).
2. **`BRI_SANDBOX` (BRIAPI Developer Sandbox — Tanpa PKS)**:
   - Terhubung ke `https://sandbox.partner.api.bri.co.id` menggunakan kredensial `Client ID` dan `Client Secret` dari portal `developers.bri.co.id` (produk **BRIVA Online SNAP BI**).
   - Menguji autentikasi **OAuth Token**, pembentukan tanda tangan digital (*signature* SNAP BI), pembuatan nomor BRIVA tiruan, dan pengecekan status tagihan sesuai spesifikasi teknis BRI.
3. **`BRI_PRODUCTION` (Live setelah PKS & UAT)**:
   - Diaktifkan nanti saat kampus sudah menandatangani PKS resmi dengan Bank BRI, menyelesaikan UAT bersama tim teknis BRI, dan mendaftarkan IP server produksi (*whitelist*).
   - Perpindahan dari Sandbox ke Production cukup mengganti kredensial, kunci sertifikat/signature, dan endpoint ke mode `BRI_PRODUCTION`.

```mermaid
flowchart LR
    KEU["Modul Keuangan (Tagihan dan VA)"] --> SW{"PAYMENT_MODE"}
    SW -->|"MOCK"| M1["Simulator BRI Lokal (Uji Alur KRS dan NIM)"]
    SW -->|"BRI_SANDBOX"| M2["BRIAPI Sandbox (Uji OAuth, Signature, SNAP BI)"]
    SW -->|"BRI_PRODUCTION"| M3["BRI Production (Live Setelah PKS dan UAT)"]
    M1 -->|"Event Lunas"| EV["Event Bus SIAKAD"]
    M2 -->|"Respon Sukses"| EV
    M3 -->|"Notifikasi Lunas Real"| EV
```

### B. Checklist Persiapan Sebelum Naik ke Production BRI
- Konfirmasi skema produk dengan pihak BRI cabang/institusi saat pengajuan PKS (**BRIVA Online SNAP BI** vs **H2H BRIVA Institusi** berbasis kode kampus + NIM).
- Simpan seluruh riwayat permintaan & balasan API (*payment gateway log*) serta terapkan kunci unik transaksi (*idempotency key*) sejak tahap simulasi.

---

## 8. Keputusan & Rencana Integrasi Perpustakaan (SLiMS) dan LMS

### A. Perpustakaan Memakai SLiMS (`SLiMSAdapter`)
SIAKAD terhubung ke **SLiMS (*Senayan Library Management System*)** untuk dua kebutuhan operasional utama:
1. **Sinkronisasi Anggota Otomatis**:
   - Saat mahasiswa mendapat NIM (`pmb.daftar_ulang.lunas`) atau dosen/pegawai baru aktif di SDM, data identitas dasar (NIM/NIP, nama, prodi, email, masa berlaku) dikirim ke SLiMS agar akun anggota langsung aktif tanpa input ulang pustakawan.
   - Saat mahasiswa lulus/DO/berhenti, status keanggotaan di SLiMS ikut dinonaktifkan otomatis.
2. **Cek Bebas Pustaka Otomatis**:
   - Saat mahasiswa mengajukan **Cuti**, **Pindah**, atau **Daftar Yudisium/Wisuda**, SIAKAD memanggil `SLiMSAdapter` untuk memeriksa apakah ada peminjaman buku aktif atau tunggakan denda yang belum lunas.
   - Secara teknis, pemeriksaan dapat melewati layanan web/plugin REST ringan di sisi SLiMS atau koneksi *read-only* terotorisasi ke tabel peminjaman & denda SLiMS (dipilih menyesuaikan versi SLiMS dan topologi server kampus).

### B. LMS Awal Google Classroom & Jalur Transisi ke LMS Internal (`LMSProvider`)
Agar pergantian dari **Google Classroom** ke **LMS Internal** di masa depan tidak merombak Modul Akademik, SIAKAD memakai satu kontrak antarmuka **`LMSProvider`** dengan saklar `LMS_MODE`:

| Kemampuan di Kontrak `LMSProvider` | Implementasi Awal: `GOOGLE_CLASSROOM` | Implementasi Lanjutan: `INTERNAL_LMS` |
|---|---|---|
| **Pembuatan Ruang Kelas** | Buat *Course* via Google Classroom API per kelas jadwal di SIAKAD | Buat kelas langsung di LMS Internal lewat REST API / Event Bus |
| **Dosen & Peserta KRS** | Daftarkan dosen (*Teacher*) dan mahasiswa KRS (*Student*) memakai email Google Workspace kampus | Sinkronkan otomatis memakai NIM/NIDN dan SSO kampus |
| **Tarik Rekap Nilai Tugas** | Tarik skor tugas/kuis (*StudentSubmissions*) sebagai referensi nilai tugas di SIAKAD | Sinkronisasi nilai & aktivitas presensi daring langsung dua arah |
| **Aturan Peralihan** | Dipakai pada fase awal agar perkuliahan daring cepat berjalan | Dapat diaktifkan per semester baru tanpa mengganggu riwayat kelas lama |

```mermaid
flowchart LR
    AKD["Modul Akademik (Kelas dan KRS)"] --> IF["Kontrak LMSProvider"]
    IF -->|"LMS_MODE = GOOGLE_CLASSROOM"| GC["Adapter Google Classroom API"]
    IF -->|"LMS_MODE = INTERNAL_LMS"| IN["Adapter LMS Internal (Nanti)"]
    AKD --> SL["Adapter SLiMS Perpustakaan"]
    SL -->|"Sinkron Anggota dan Cek Bebas Pustaka"| SLIMS["Server SLiMS Kampus"]
```

**Catatan Prasyarat Google Classroom**: Untuk sinkronisasi otomatis dosen dan mahasiswa tanpa perlu siswa memasukkan kode kelas manual, kampus disarankan memakai **Google Workspace for Education** dengan domain email resmi kampus (mis. `@kampus.ac.id`) yang terhubung dengan **IAM/SSO SIAKAD**.

---

## 9. Keputusan & Rencana Integrasi Aplikasi Khusus Manajemen Dosen & Karyawan (HRIS)

Karena manajemen dosen dan karyawan ditangani oleh **aplikasi khusus terpisah**, maka **tidak boleh ada input ganda data pegawai di SIAKAD**. SIAKAD dan Aplikasi SDM terhubung dua arah melalui **`HRISAdapter`** serta berbagi akun lewat **SSO Kampus**.

### A. Pembagian Tanggung Jawab (Batas Sistem yang Tegas)

| Area Fungsional | Dikelola di **Aplikasi Khusus SDM & Dosen** | Dikelola di **SIAKAD** |
|---|---|---|
| **Data Induk & Kepegawaian** | Biodata pegawai/dosen, NIDN/NIDK/NUPTK, SK pengangkatan, homebase prodi, jabatan fungsional & struktural, kontrak, cuti/resign | Hanya membaca salinan referensi (*read-only cache*) lewat sinkronisasi |
| **Operasional Akademik** | — | Penugasan dosen pengampu kelas, jadwal kuliah, Dosen PA, pembimbing/penguji Tugas Akhir, berita acara & presensi mengajar |
| **Presensi & Penggajian** | Absensi harian kerja pegawai/dosen, lembur, gaji pokok, tunjangan, dan eksekusi pembayaran honorarium | Mengirim angka realisasi tatap muka, jumlah SKS ajar, dan bimbingan TA ke Aplikasi SDM |
| **Kinerja & SISTER** | Portofolio Tridharma, sertifikasi dosen (Serdos), persetujuan akhir BKD/LKD, dan sinkronisasi SISTER | Memasok bukti aktivitas pengajaran & bimbingan semester dari data perkuliahan |

### B. Alur Pertukaran Data Dua Arah

```mermaid
flowchart LR
    HRIS["Aplikasi Khusus Manajemen Dosen & Karyawan"] -->|"1. Profil, NIDN, Homebase, Status Aktif/Cuti"| AD["HRISAdapter SIAKAD"]
    HRIS -->|"2. Pegawai Baru/Berhenti"| IAM["SSO Kampus & SLiMS"]
    AD -->|"3. Validasi Pengampu Kelas & PA"| AKD["Modul Akademik SIAKAD"]
    AKD -->|"4. Realisasi Mengajar, SKS, Bimbingan TA"| AD
    AD -->|"5. Data Bahan BKD & Honorarium Mengajar"| HRIS
```

- **Arah Masuk ke SIAKAD (Inbound)**: Setiap ada dosen/pegawai baru, mutasi homebase, perubahan jabatan fungsional, atau status cuti/tugas belajar/pensiun di Aplikasi SDM, sistem mengirim *webhook* atau sinkronisasi berkala ke SIAKAD. Dosen yang berstatus non-aktif/cuti otomatis terkunci agar tidak bisa dijadwalkan mengajar.
- **Arah Keluar ke Aplikasi SDM (Outbound)**: Pada akhir bulan atau akhir semester, SIAKAD mengirim rekap jumlah pertemuan tatap muka, SKS mengajar, dan bimbingan Tugas Akhir terverifikasi ke Aplikasi SDM sebagai masukan resmi perhitungan **honorarium (*payroll*)** dan **BKD**.

### C. Manajemen Multi-Jabatan dan Multi-Role Berbasis Ruang Lingkup (*Scoped RBAC*)
Di perguruan tinggi Indonesia, satu dosen atau karyawan lazim merangkap beberapa jabatan sekaligus (misalnya seorang dosen tetap sekaligus menjabat *Kaprodi*, *Tim Mutu*, dan *Panitia PMB*). Model data dan otorisasi dirancang dengan aturan berikut:

```mermaid
flowchart LR
    P["1 Orang Pegawai atau Dosen"] -->|"1 ke Banyak (Berdasarkan SK & Masa Berlaku)"| PJ["Penugasan Jabatan Aktif"]
    PJ -->|"Terikat Ruang Lingkup Unit"| SC["Scope: Prodi / Fakultas / Unit / Universitas"]
    PJ -->|"Dipetakan di Aplikasi SDM"| RL["Role Aplikasi (SIAKAD, SDM, SLiMS, LMS)"]
    RL -->|"Digabung saat Login (SSO)"| UI["Role Switcher & Kontrol Akses per Scope"]
```

1. **Relasi Banyak-ke-Banyak (*Many-to-Many*) Berbasis Periode SK**:
   - Satu pegawai dapat memiliki banyak baris **Penugasan Jabatan** yang aktif bersamaan (`tanggal_mulai` s.d. `tanggal_selesai` atau status aktif SK).
   - Setiap jabatan memiliki **cakupan unit kerja** (`scope_type`: `UNIVERSITAS | FAKULTAS | PRODI | UNIT`, dan `scope_id`), sehingga jabatan *Kaprodi* otomatis hanya membuka wewenang pada Prodi terkait.
2. **Pemetaan Jabatan ke Role (`Role Mapping`) & *Role Switcher***:
   - Aplikasi Khusus SDM menjadi pusat pengaturan **Master Jabatan** dan **Master Role/Hak Akses** (plus opsi penambahan *role* ad-hoc non-struktural seperti *Operator PDDikti* atau *Panitia PMB*).
   - Saat login lewat SSO, pengguna membawa daftar `(role, scope_type, scope_id)` aktif. Di SIAKAD, pengguna dapat memakai **pemilih konteks (*Role Switcher*)** di bilah atas (mis. beralih antara tampilan *Dosen* dan *Kaprodi TI*), sementara *backend* tetap memverifikasi izin + cakupan unit pada setiap permintaan API.
3. **Otomatisasi Pencabutan Akses & Dampak BKD**:
   - Ketika masa jabatan pada SK berakhir atau pejabat diganti di Aplikasi SDM, hak akses jabatan tersebut di SIAKAD otomatis non-aktif tanpa mematikan akun dosen/pegawainya.
   - Jabatan struktural tambahan milik dosen juga terbaca sebagai faktor pengurang kewajiban SKS mengajar / ekuivalensi **BKD** serta dasar tunjangan jabatan di Aplikasi SDM.

