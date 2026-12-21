# Rencana Role dan Hak Akses SIAKAD

Status: **Tahap 1, 2, 3, dan 4 sudah dieksekusi pada 16-17 Desember 2026** (fondasi
peran di backend, pemilih konteks peran, sidebar per konteks, akun uji
per peran, Portal Dosen lengkap, dan Portal Mahasiswa dengan data diri lengkap).
Tahap 5 sampai 7 belum dikerjakan. Dokumen ini melengkapi
`rencana-sistem-akademik-indonesia.md` (fase fungsional 1 sampai 5 sudah
dikerjakan). Penomoran di dokumen ini memakai "Tahap" supaya tidak tertukar
dengan fase fungsional tersebut.

## 1. Peran yang dituju

Sumber peran ada dua dan digabung: peran login SSO (Keycloak) dan jabatan
aktif di SIMPEG. Bila salah satu sumber memberi peran, peran itu berlaku.

| Peran SIAKAD | Kode peran | Cakupan |
|---|---|---|
| Super Admin | `SUPER_ADMIN` | Semua data dan semua fitur, semua prodi |
| Mahasiswa | `MAHASISWA` | Dirinya sendiri saja (NIM dikunci dari token login) |
| Akademik (BAAK) | `KABIRO`, `KABAG`, `KASUBAG`, `ADMIN_AKADEMIK` (alias lama untuk staf akademik) | Satu kampus / semua prodi |
| Prodi | `KAPRODI`, `SEKPRODI`, `STAF_PRODI` (baru) | Prodinya sendiri menurut jabatan di SIMPEG |
| Dosen | `DOSEN` | Kelas yang dia ampu dan mahasiswa bimbingannya (sebagai PA) |

**Akun multi peran (sudah diputuskan):** satu akun boleh memegang lebih
dari satu peran, misalnya Kaprodi yang juga Dosen. Akun seperti itu
bekerja dalam **satu konteks peran aktif** yang dipilih lewat pemilih
peran di layar, bukan menggabungkan semua menu dari semua perannya.
Konteks aktif menentukan menu di sidebar, dashboard beranda, dan batas
wewenang di server. Beralih hanya boleh ke peran yang memang diberikan
login SSO atau jabatan SIMPEG. Detailnya ada di Tahap 1 dan Tahap 2.

Peran pendukung yang ikut diakomodasi tanpa portal sendiri: `DEKAN`/`WADEK`
(pantau fakultasnya, setuju yudisium), `REKTORAT` (pantau satu kampus,
setuju yudisium), `LPM` (baca kurikulum/OBE untuk mutu), `KEUANGAN` (baca
status tagihan saja, pembayaran tetap dari BAUK). Peran `HRIS`/`PMB` tidak
mendapat akses SIAKAD karena SIMPEG dan PMB adalah sumber datanya.

## 2. Matriks akses yang dituju

Sel `✓` berarti boleh. Bacaannya akses tulis/kelola; hak baca untuk
kepentingan tugas masing-masing diatur di catatan di bawah tabel.

| Fitur | Super Admin | Mahasiswa | Akademik | Prodi | Dosen |
|---|---|---|---|---|---|
| Semua data dan pengaturan sistem | ✓ | — | — | — | — |
| Profil Kampus | ✓ | — | — | — | — |
| Periode kuliah, semester, dan kalender akademik | ✓ | — | ✓ | — | — |
| Fakultas, program studi, dan skala nilai | ✓ | — | ✓ | — | — |
| Kurikulum, mata kuliah, CPL-CPMK prodi | ✓ | — | — | ✓ | — |
| Jadwal mata kuliah dan dosen pengampu | ✓ | — | — | ✓ | — |
| Rombongan kelas per angkatan (A/B/C) dan penempatan mahasiswa | ✓ | — | — | ✓ | — |
| Tetapkan dosen PA mahasiswa | ✓ | — | — | ✓ | — |
| Data mahasiswa (biodata, status, evaluasi) | ✓ | — | ✓ | ✓ | — |
| Isi KRS dan cetak KRS | ✓ | ✓ | — | — | — |
| Persetujuan KRS bimbingan | ✓ | — | — | ✓ | ✓ |
| Jadwal kuliah / jadwal mengajar | ✓ | ✓ | ✓ | ✓ | ✓ |
| Jadwal UTS/UAS | ✓ | — | ✓ | ✓ | — |
| Pengumuman kampus/fakultas/prodi | ✓ | — | ✓ | ✓ | — |
| Tim pengajar satu kelas (lebih dari satu dosen) | ✓ | — | — | ✓ | — |
| Gabung kelas paralel yang sepi | ✓ | — | — | ✓ | — |
| Kelola presensi kelas | ✓ | — | — | — | ✓ |
| Input dan kunci nilai kelas | ✓ | — | — | — | ✓ |
| Lihat nilai dan KHS | ✓ | ✓ | ✓ | ✓ | ✓ |
| Edit data diri | ✓ | ✓ | — | — | — |
| Upload berkas profil | ✓ | ✓ | — | — | — |
| Upload dan ganti foto profil sendiri | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cetak Kartu Tanda Mahasiswa (KTM) | ✓ | ✓ | ✓ | ✓ | — |
| Ajukan izin, cuti, dan surat kebutuhan akademik | ✓ | ✓ | — | — | — |
| Memutus pengajuan mahasiswa | ✓ | — | ✓ | ✓ | ✓ |
| Tagihan, sisa tagihan, riwayat pembayaran | ✓ | ✓ | ✓ | — | — |
| Yudisium dan antrean PDDikti | ✓ | — | ✓ | ✓ | — |

Catatan cakupan:

- Mahasiswa: selalu data dirinya sendiri. Prodi: selalu prodinya sendiri.
  Dosen: selalu kelas ampu dan anak bimbingannya saja.
- Akademik boleh membaca kurikulum semua prodi untuk keperluan kalender dan
  pelaporan, tetapi yang mengubah kurikulum adalah prodi pemiliknya.
- Dosen wali (PA) memutus pengajuan mahasiswa bimbingannya; Kaprodi/Sekprodi
  memutus pengajuan tingkat prodi; BAAK memutus yang berdampak status
  semester (mis. cuti). Alur persisnya mengikuti Tahap 5.
- Tanda `—` pada jadwal UTS/UAS dan pengumuman berarti tidak mengelola;
  mahasiswa tetap membaca jadwal ujiannya sendiri dan pengumuman yang
  tercakup untuknya, dosen membaca jadwal ujian dan peserta kelasnya.
- Cetak KTM oleh Akademik atau Prodi hanya untuk mahasiswa dalam
  cakupannya, misalnya membantu mahasiswa yang kehilangan kartu atau
  belum sempat mencetak; penerbitan ulang dicatat alasannya.

## 3. Kondisi sekarang dan celahnya

Sudah berjalan:

- Login SSO Keycloak dan menu mahasiswa terpisah untuk peran `MAHASISWA`.
  NIM mahasiswa dikunci dari token, jadi mahasiswa hanya bisa mengakses
  datanya sendiri (KRS, jadwal, nilai/KHS, presensi saya, tagihan).
- Pembatasan cakupan prodi untuk Kaprodi/Sekretaris Prodi di struktur
  kurikulum, mata kuliah, CPL-CPMK, dan penawaran kelas (menolak prodi lain).
- Presensi dan input nilai sudah memeriksa jabatan dosen pengampu kelas.
  Persetujuan KRS memeriksa jabatan PA/Kaprodi. Yudisium dan sinkronisasi
  PDDikti sudah memeriksa peran tertentu.
- Profil Kampus sudah khusus Super Admin (`SUPER_ADMIN`), termasuk akun uji
  `super.admin` dan jabatan SIMPEG berkode `SUPER_ADMIN`.

Celah yang harus ditutup plan ini:

1. CRUD tahun akademik, semester, fakultas, program studi, skala nilai, dan
   setelan akademik belum punya pemeriksaan peran sama sekali. Siapa pun
   yang bisa membuka halaman bisa mengubahnya.
2. Sidebar menampilkan semua menu staf yang sama untuk semua peran.
   Dosen belum punya ruangannya sendiri dan ikut membuka menu BAAK.
3. Peran `STAF_PRODI` belum ada. Peran staf akademik baru ada sebagai
   `ADMIN_AKADEMIK` di SSO, belum terpetakan dari jabatan SIMPEG
   `KABIRO`/`KABAG`/`KASUBAG`.
4. Dekorator `RequireSsoRoles` di guard sudah ada tetapi belum dipakai di
   endpoint mana pun. Penegakan masih tersebar per service.
5. Mahasiswa belum bisa: mengedit biodata diri, mengunggah berkas profil,
   mencetak KRS, dan mengajukan izin/cuti/surat. Portal mahasiswa saat ini
   hanya baca-beranda, KRS, jadwal, tagihan, nilai/KHS, profil akademik.
6. Penetapan PA masih lewat biodata mahasiswa oleh BAAK dan belum dikunci
   ke cakupan prodinya.
7. Mode demo tanpa login (`KEYCLOAK_AUTH_REQUIRED` tidak aktif) melewati
   semua pemeriksaan peran di frontend dan backend, kecuali Profil Kampus.
8. Belum ada rombongan kelas per angkatan. Yang sudah ada hanya kelas per
   mata kuliah per semester (mis. IF101 kelas A) dengan kapasitas. Di KRS
   mahasiswa bebas memilih kelas mata kuliah mana pun di prodinya, jadi
   prodi belum bisa membagi satu angkatan besar menjadi kelas A, B, dan
   seterusnya yang menetap dari semester 1 sampai akhir.

## 4. Tahap pengerjaan

### Tahap 1. Fondasi peran di backend (prioritas pertama)

- Satu pemeta peran bersama: gabungan peran SSO + kode peran jabatan
  SIMPEG, dengan alias `ADMIN_AKADEMIK` diperlakukan sebagai staf Akademik.
- **Konteks peran aktif untuk akun multi peran:** pemeta itu menghasilkan
  daftar peran yang dimiliki akun beserta cakupannya masing-masing.
  Permintaan pengguna selalu membawa satu konteks aktif (mis. Kaprodi TI
  atau Dosen), dan server memeriksa konteks itulah yang ada di daftar
  peran akun itu. Beralih konteks tidak membuat login baru, hanya
  mengganti konteks aktif. Satu konteks setara satu keluarga peran:
  Kaprodi/Sekprodi/Staf Prodi adalah konteks "Prodi" yang sama, begitu
  juga jabatan dosen apa pun adalah konteks "Dosen". Catatan audit aksi
  sensitif selalu menulis konteks aktifnya.
- Pemeriksa cakupan bersama: Super Admin lolos semua; Akademik satu kampus;
  Prodi = `KAPRODI`/`SEKPRODI`/`STAF_PRODI` dengan cakupan prodinya dari
  SIMPEG; Dosen = kelas ampu sendiri; Mahasiswa = NIM dari token.
- Pasang pemeriksaan itu ke semua endpoint tulis yang sekarang kosong:
  tahun akademik, semester (termasuk masa KRS, masa nilai, batas kunci),
  fakultas, program studi, skala nilai, dan setelan akademik dikunci ke
  Akademik/Super Admin. Endpoint baca dibatasi cakupannya per peran.
- Perluas `assertCanManageProgram` agar menerima `STAF_PRODI`, lalu pakai
  juga untuk penetapan PA dan verifikasi berkas mahasiswa prodinya.
- Tes otomatis matriks peran: setiap peran diizinkan dan ditolak pada
  endpoint kuncinya (Super Admin, Akademik, Kaprodi prodi lain, Staf Prodi,
  Dosen bukan pengampu, Mahasiswa orang lain). Termasuk akun multi peran:
  konteks Kaprodi ditolak menginput nilai kelas lain, konteks Dosen
  ditolak mengubah struktur kurikulum, dan beralih ke konteks yang
  tidak dimiliki akun ditolak.
- Hasil tahap ini: aturan benar di server walau layar belum berubah.

### Tahap 2. Sidebar dan akun uji per peran

- Sidebar difilter dari **konteks peran aktif**: Super Admin semua menu;
  Akademik menu kalender, data induk terpilih, mahasiswa, evaluasi,
  yudisium/PDDikti; Prodi menu struktur kurikulum, kelas/jadwal,
  mahasiswa prodinya, PA, berkas; Dosen menu barunya sendiri (Tahap 3);
  Mahasiswa tetap portalnya.
- **Pemilih peran di topbar** untuk akun multi peran, bertuliskan
  konteks aktifnya (mis. "Masuk sebagai Kaprodi Teknik Informatika").
  Isinya hanya peran yang dimiliki akun itu. Konteks terakhir dipakai
  menjadi pilihan awal sesudah login; pertama kali login pengguna
  memilih sendiri. Pemilih dilengkapi penanda jumlah tugas yang
  menunggu pada peran lain (mis. badge "3 presensi menunggu sebagai
  Dosen"), dan mengkliknya beralih konteks sekaligus membuka tugas
  itu. Konteks Super Admin dibedakan warnanya karena aksesnya seluas
  kampus.
- Menu yang tidak boleh diakses disembunyikan, bukan hanya dinonaktifkan,
  ditambah pesan jelas bila pengguna membuka lewat alamat langsung.
  Bila alamat itu milik peran lain yang dimiliki akun ini, pesannya
  menawarkan beralih konteks.
- Akun dan jabatan uji: buat akun Keycloak per peran (`super.admin` sudah
  ada; tambah akun akademik, staf prodi, dan dosen contoh) dan jabatan
  SIMPEG contohnya, karena SIMPEG saat ini hanya berisi satu pegawai contoh.
- Mode demo: dipertahankan sebagai pratinjau pengembangan mengikuti pola
  yang sudah ada (tanpa login = semua menu terlihat), kecuali Profil
  Kampus yang tetap khusus Super Admin. Untuk pemakaian nyata, SSO wajib
  login diaktifkan (`KEYCLOAK_AUTH_REQUIRED=true`) dan aturan Tahap 1
  berlaku penuh. Keputusan ini dicatat sebagai batasan yang disadari.

### Tahap 3. Portal Dosen (sudah dieksekusi 16 Desember 2026)

Sudah jalan: menu khusus dosen (Beranda Dosen, Jadwal Mengajar, Kelas Saya,
Presensi, Nilai, Bimbingan PA, Profil Dosen); endpoint
`lecturer-portal` (overview, schedule, classes, advisees, profile) yang
selalu dibatasi server ke kelas ampu dan anak bimbingan dosen yang login;
Beranda Dosen berisi kartu kelas ampu/peserta/PA/SKS, daftar "perlu
tindakan" (presensi belum ada, nilai belum lengkap/belum dikunci, KRS PA
menunggu), jadwal hari ini, peringatan kehadiran di bawah 75% dan IPS PA
rendah, serta grafik kehadiran per kelas; presensi, input nilai, komponen
nilai, dan revisi nilai sekarang juga memeriksa bahwa pengisi adalah
pengampu kelasnya, dan penguncian sebagai konteks Dosen mensyaratkan ia
mengampu seluruh kelas pada KRS mahasiswa itu; Profil Dosen menampilkan
biodata, jabatan aktif, dan realisasi BKD dari SIMPEG, dengan foto profil
dibaca dari SIMPEG (diganti di SIMPEG, bukan diunggah ulang di SIAKAD).
Tim pengajar lebih dari satu dosen belum dikerjakan: kelas saat ini
ditandai berperan koordinator dan pekerjaan tim pengajar tetap di
Tahap 7.

- Menu khusus dosen: Jadwal Mengajar, Kelas Saya (daftar mahasiswa per
  kelas), Presensi, Input Nilai (komponen dan kunci, yang sudah ada
  logikanya), Bimbingan (persetujuan KRS anak wali), dan Profil Dosen
  (biodata dari SIMPEG, realisasi BKD yang sudah tersinkron).
- Foto profil dosen dibaca dari SIMPEG, bukan diunggah ulang di
  SIAKAD; dosen mengganti fotonya lewat akun SIMPEG-nya sendiri.
- Semua layar dosen dibatasi kelas ampu dan anak bimbingan dari server,
  bukan hanya disembunyikan di layar.
- Kaprodi tetap bisa melihat jadwal dan nilai prodinya sebagai pengawas,
  tanpa bisa menginput nilai kelas orang lain.
- Dosen yang menjadi anggota tim pengajar juga melihat kelas itu di
  jadwal mengajarnya sesuai perannya (koordinator, pengajar praktik,
  pembimbing klinik atau lapangan), dengan hak presensi dan nilai
  komponen sesuai peran itu. Khusus bidang kesehatan, pembimbing
  klinik dapat bertanggung jawab atas subkelompok mahasiswa praktiknya
  di dalam kelas yang sama.

### Tahap 4. Portal Mahasiswa lengkap (SUDAH DIEKSEKUSI 17 Desember 2026)

- **Data diri formulir A-F:** sudah dibuat tabel `academic.student_profile_data`
  dengan 49 field isian mahasiswa dan endpoint `/student-portal/profile-data`
  (GET/POST). Field induk (NIM, nama sesuai ijazah, NIK resmi, prodi, fakultas,
  jenjang, Dosen PA, status PDDIKTI) ditampilkan terkunci dari `academic.students`
  lewat `master`. Daftar lengkap field: A Biodata (NIM, nama, KK, NIK, jenis
  kelamin, tempat/tgl lahir, agama, WA, HP, email, kewarganegaraan, BPJS/KIS);
  B Alamat (jalan, RT, RW, dusun, desa, kecamatan, kota, provinsi, kode pos,
  tempat tinggal, transportasi); C Keluarga (nama/NIK/tgl lahir/pendidikan/
  pekerjaan/penghasilan ibu dan ayah, HP keluarga); D Sekolah (NISN, nomor dan
  tgl ijazah, asal sekolah); E Pekerjaan (sudah bekerja, tempat kerja, takehome
  pay); F History Pendidikan (perguruan tinggi, fakultas, prodi, jenjang, status
  awal masuk, tahun semester masuk, tanggal masuk, Dosen PA, status PDDIKTI).
  Mahasiswa hanya mengubah datanya sendiri; petugas akademik/prodi boleh melihat
  dan memverifikasi. NIK, KK, NISN, dan NIK orang tua divalidasi digitnya.
- **Berkas dan foto:** sudah dibuat tabel `academic.student_profile_documents`
  dengan endpoint unggah (`POST /documents`), unduh (`GET /documents/:type/file`),
  dan verifikasi (`POST /documents/:type/verify`). Berkas disimpan privat sebagai
  `BYTEA` di database SIAKAD (MinIO tidak dipakai agar tidak menambah dependensi),
  types PHOTO/KTP/KK/DIPLOMA/KIS/OTHER, format JPG/PNG/PDF, maksimal 5 MB,
  status PENDING/VERIFIED/REJECTED, dan alasan penolakan tercatat.
- **Cetak KTM:** endpoint `/student-portal/student-card` mengeluarkan data kartu
  bila foto PHOTO sudah VERIFIED dan status mahasiswa AKTIF/KAMPUS_MERDEKA.
  Tombol "Cetak KTM" ada di halaman Data Diri. NIK sengaja tidak ditampilkan.
  Kartu fisik massal dengan printer kartu khusus masih pekerjaan lanjutan.
- **Edit data diri:** mahasiswa mengubah alamat, kontak, dan data pribadi
  yang aman diubah sendiri. Perubahan nama, NIK, dan identitas resmi masuk
  antrean verifikasi BAAK/prodi sebelum berlaku penuh.
- **Upload berkas profil:** foto, KTP, kartu keluarga, ijazah terakhir,
  dan berkas pendukung, memakai pola penyimpanan MinIO yang sudah dipakai
  PMB untuk daftar ulang. Ada daftar jenis berkas, batas ukuran, status
  (menunggu diverifikasi, diterima, ditolak), dan siapa yang memverifikasi
  (prodi pemilik/staf akademik).
- **Cetak KRS (SUDAH DIEKSEKUSI 17 Desember 2026, format mengikuti contoh
  `krs.pdf` 19 Desember 2026):** endpoint `/student-portal/krs-sheet`
  merangkai lembar KRS resmi berkop nama kampus (dari Profil Kampus) dan
  fakultas, judul "KARTU RENCANA STUDI", identitas dua kolom (nama, NIM,
  Penasehat Akademik; Tahun Akademik, Semester ke-, Prodi), tabel kolom
  NO, Kode Mata Kuliah, Nama Mata Kuliah, SKS, Program, Dosen, Kelas, serta
  kolom kosong TGL & PARAF PENGAWAS UJIAN (UMS/UAS) dengan baris TOTAL SKS,
  lalu blok tanda tangan Ketua Program Studi (dari kepala prodi), Penasehat
  Akademik, dan Mahasiswa, plus catatan kaki "Dicetak 3 Rangkap" dan kertas
  A4. Foto mahasiswa disematkan di kop kanan atas hanya bila foto profil
  berstatus VERIFIED. Status persetujuan KRS tetap dihitung server tetapi
  lembar cetak mengikuti formulir resmi contoh. Tombol "Cetak KRS" di tab
  Isi KRS membuka dialog cetak browser; mahasiswa tidak bisa mencetak bila
  KRS semester itu belum diisi. Tombol **Download KRS** di sampingnya
  mengunduh berkas PDF A4 resmi lewat endpoint
  `/student-portal/krs-sheet/pdf` (dibuat server dengan `pdfkit`, kop kampus,
  foto terverifikasi disematkan bila ada, nama berkas
  `KRS_<NIM>_<kode semester>.pdf`); tombol hanya muncul bila KRS semester
  itu sudah diisi.
- **Foto profil mahasiswa:** foto pas yang terunggah menjadi foto
  profil yang tampil di beranda, profil, jadwal, dan daftar kelas.
  Foto formal untuk KTM mengikuti ketentuan potongan dan latar dari
  kampus, diperiksa posisinya sebelum disimpan, dan berstatus sama
  dengan berkas (menunggu, diterima, ditolak) karena dipakai di kartu
  resmi. Bila foto belum ada atau belum diterima, beranda menampilkan
  peringatan untuk mengunggahnya.
- **Cetak KTM:** mahasiswa dapat melihat pratinjau, mencetak, dan
  mengunduh Kartu Tanda Mahasiswa miliknya sendiri dari portal bila
  fotonya sudah diterima dan statusnya masih aktif sebagai mahasiswa.
  Isi kartu memakai data resmi: logo dan nama kampus dari Profil
  Kampus, foto mahasiswa, nama, NIM, program studi, angkatan dan
  rombongan, masa berlaku, dan kode QR untuk memeriksa status kartu
  tanpa membuka data pribadi lain. NIK tidak ditampilkan di kartu.
  Akademik dan prodi dapat mencetak ulang untuk mahasiswa dalam
  cakupannya bila kartu hilang atau rusak, dengan alasan yang
  tercatat. Pencetakan fisik massal dengan printer kartu khusus
  berada di luar tahap ini; tahap ini menyediakan hasil cetak dan
  unduhan resmi dari portal.
- KHS, jadwal, tagihan, sisa tagihan, dan riwayat pembayaran sudah ada;
  di tahap ini hanya dipastikan tidak berubah perilakunya.

### Tahap 5. Pengajuan kebutuhan akademik mahasiswa

- Satu modul pengajuan serbaguna dengan jenis: izin kegiatan/sakit,
  alpa dengan keterangan, cuti akademik, surat keterangan aktif kuliah,
  dan perubahan data. Lampiran berkas memakai penyimpanan yang sama
  dengan Tahap 4.
- Alur: `DIAJUKAN` oleh mahasiswa, diperiksa PA, diputus Kaprodi/Sekprodi
  untuk hal prodi atau BAAK untuk hal status semester (cuti dan sejenisnya),
  lalu selesai atau ditolak dengan alasan. Setiap langkah tercatat siapa
  dan kapan.
- Cuti yang disetujui memengaruhi status semester mahasiswa pada semester
  berjalan dan berikutnya mengikuti setelan akademik yang ada.

### Tahap 6. Ruang kerja prodi dan akademik

- **Prodi:** tetapkan PA per mahasiswa prodinya (termasuk penugasan massal
  per angkatan), jadwal mata kuliah dan dosen pengampu (sudah terikat
  cakupan prodi, tinggal menambah `STAF_PRODI`), pantau evaluasi studi dan
  nilai prodinya, verifikasi berkas mahasiswa prodinya.
- **Manajemen rombongan kelas (prodi):** bila satu angkatan besar, prodi
  membaginya menjadi rombongan A, B, C, dan seterusnya yang **menetap dari
  semester 1 sampai akhir studi** mahasiswa tersebut, bukan dibagi ulang
  tiap semester.
  - Buat rombongan per prodi dan angkatan (angkatan diambil dari semester
    masuk mahasiswa), lengkap dengan kapasitas ideal per rombongan
    (mis. 25 orang). Contoh: Angkatan 2026 Teknik Informatika berisi 50
    mahasiswa dibagi menjadi rombongan A dan B.
  - Sistem mengusulkan pembagian yang seimbang (urut NIM sebagai titik
    awal), lalu Kaprodi/Sekprodi/Staf Prodi prodinya mengatur ulang secara
    manual: pindah atau tukar mahasiswa antar-rombongan dari daftar
    mahasiswa yang belum ditempatkan. Daftar yang belum ditempatkan diberi
    peringatan sebelum masa KRS dibuka.
  - Penempatan dibawa otomatis ke semester berikutnya. Perpindahan
    mahasiswa ke rombongan lain hanya oleh prodi, dicatat alasannya,
    tanggalnya, dan siapa yang memindahkan (riwayat penempatan).
  - Kelas mata kuliah (penawaran per MK per semester, mis. IF101 kelas A)
    dapat dikunci hanya untuk satu rombongan tertentu, atau dibuka untuk
    lintas rombongan. Usulan awal: mata kuliah inti sesuai urutan semester
    kurikulum dikunci per rombongan; mata kuliah pilihan, mengulang, dan
    MBKM dibuka lintas rombongan atau dengan izin prodi per mahasiswa.
  - Dosen pengampu kelas paralel bebas sama atau berbeda: untuk mata
    kuliah yang sama dengan kelas berbeda (mis. IF101 kelas A untuk
    rombongan A dan IF101 kelas B untuk rombongan B), pengampunya boleh
    orang yang sama atau orang yang berbeda. Pengampu disimpan dan
    ditetapkan per kelas mata kuliah, bukan per mata kuliah, sehingga
    tidak ada aturan satu dosen untuk semua kelas paralel. Saat membuat
    kelas paralel, pengampu tidak disalin otomatis dari kelas lain;
    prodi memilihnya sendiri untuk tiap kelas. Batasnya hanya jadwal:
    dosen yang sama tidak boleh mengajar dua kelas pada jam yang sama
    (sistem menolak bentrok jadwal dosen seperti sekarang), dan dosen
    berbeda boleh diajar paralel pada jam yang sama selama ruangnya
    tidak bentrok. Hak presensi, input nilai, dan hitungan mengajar
    mengikuti pengampu masing-masing kelas.
  - Di KRS, mahasiswa hanya melihat dan memilih kelas mata kuliah yang
    sesuai rombongannya (atau yang dibuka lintas rombongan). Kapasitas
    kelas dibandingkan dengan jumlah anggota rombongan dan diperingatkan
    bila rombongan lebih besar dari kapasitas kelasnya.
  - Mahasiswa yang kembali dari cuti, pindahan masuk, atau tertinggal
    karena mengulang ditempatkan prodi ke rombongan yang sedang berjalan
    pada semesternya, atau tetap pada rombongan asalnya bila diizinkan.
  - Portal mahasiswa menampilkan rombongannya (mis. "Kelas A, Angkatan
    2026") di profil, KRS, dan jadwal. Dosen pengampu melihat daftar
    mahasiswa sesuai kelas mata kuliah yang dia ampu.
  - Rancangan datanya: tabel rombongan (prodi, angkatan, nama A/B/C,
    kapasitas ideal) dan tabel penempatan mahasiswa per semester mulai
    berlaku, ditambah penanda rombongan pada penawaran kelas mata kuliah
    (kosong berarti terbuka lintas rombongan).
- **Akademik:** penetapan dan penguncian periode (tahun akademik, semester,
  masa KRS dan revisi, masa input nilai, batas kunci nilai) di satu tempat
  yang jelas, master fakultas/prodi/skala nilai khusus Akademik/Super
  Admin, dan pemantauan yudisium/PDDikti.
- Jejak audit untuk aksi sensitif: perubahan profil kampus, perubahan
  nilai dan revisinya, penetapan PA, keputusan pengajuan, dan perubahan
  periode. Cukup dicatat siapa, kapan, dan nilai sebelum-sesudah.

### Rancangan dashboard per peran

Setiap peran mendarat di berandanya sendiri sesudah login, berisi hal
yang perlu ditindak orang itu hari ini, bukan semua angka kampus.
Untuk akun multi peran, beranda mengikuti konteks peran aktifnya, dan
jumlah tugas pada peran lainnya hanya ditampilkan sebagai penanda di
pemilih peran, tidak dicampur ke dalam beranda konteks aktif.
Pola tampilan yang sama untuk semua peran, isinya berbeda:

- Baris atas: nama peran dan cakupannya (mis. prodi sendiri), semester
  aktif, dan pengumuman penting.
- Empat kartu angka utama; tiap kartu bisa diklik dan membuka daftar
  datanya yang sudah tersaring.
- Daftar "Perlu tindakan" berisi antrean tugas dengan jumlah dan
  tenggatnya; ini bagian terpenting di beranda.
- Kolom samping berisi jadwal atau tenggat terdekat.
- Satu grafik sederhana yang relevan dengan peran itu, dan aktivitas
  terakhir bila berguna.

Angka di dashboard dihitung server sesuai cakupan peran (Tahap 1),
bukan dihitung layar dari seluruh data. Kondisi sekarang: halaman
"Ringkasan Akademik" masih satu tampilan umum untuk semua staf, dan
beranda mahasiswa sudah khusus tetapi belum berisi rombongan, PA,
persentase presensi, status pengajuan, dan tenggat KRS.

Isi tiap peran:

- **Super Admin: Beranda Sistem.** Kartu: mahasiswa aktif semua prodi,
  dosen dan pegawai aktif dari SIMPEG, prodi aktif, dan layanan yang
  bermasalah. Perlu tindakan: profil kampus belum lengkap, antrean
  PDDikti error, layanan terintegrasi (SSO, SIMPEG, BAUK, PMB) yang
  tidak sehat, dan aktivitas sensitif terakhir dari jejak audit.
  Grafik: jumlah mahasiswa per fakultas/prodi. Jalan pintas: Profil
  Kampus dan Data Induk.
- **Akademik: Beranda Akademik.** Kartu: semester aktif dan sisa masa
  KRS, persentase KRS masuk, kelas yang nilainya belum dikunci, dan
  pengajuan menunggu. Perlu tindakan: pengajuan cuti/status semester,
  verifikasi identitas resmi, yudisium yang menunggu, dan anomali
  PDDikti. Grafik: kemajuan KRS per prodi menjelang tenggat. Kolom
  samping: tenggat masa KRS, revisi KRS, input nilai, dan kunci nilai.
  Jalan pintas: tetapkan periode, fakultas/prodi, dan skala nilai.
- **Prodi: Beranda Prodi (prodinya sendiri).** Kartu: mahasiswa aktif
  prodinya, mahasiswa yang belum ditempatkan ke rombongan, mata kuliah
  semester berjalan yang belum punya kelas atau jadwal, dan mahasiswa
  yang belum punya dosen PA. Perlu tindakan: rombongan belum lengkap
  sebelum masa KRS, berkas mahasiswa menunggu verifikasi, pengajuan
  tingkat prodi, dan nilai kelas prodinya yang belum dikunci. Grafik:
  keterisian rombongan per angkatan (kelas A, B, dan seterusnya) dan
  sebaran jumlah mahasiswa per angkatan. Kolom samping: jadwal
  semester ini dan kelas tanpa dosen pengampu. Jalan pintas: struktur
  kurikulum, kelas dan jadwal, rombongan, dan penetapan PA.
- **Dosen: Beranda Dosen di Portal Dosen (Tahap 3).** Kartu: kelas
  ampu semester ini, jumlah mahasiswa di kelas ampu, anak bimbingan
  sebagai PA, dan total SKS mengajar. Perlu tindakan: presensi
  pertemuan yang belum diisi, nilai kelas yang belum lengkap atau
  belum dikunci, dan KRS anak bimbingan yang menunggu persetujuan.
  Kolom samping: jadwal mengajar hari ini dan minggu ini.
  Peringatan: mahasiswa di kelasnya yang kehadirannya di bawah batas,
  dan anak bimbingan yang IPS-nya rendah. Grafik: rekap kehadiran per
  kelas ampu. Jalan pintas: presensi, input nilai, dan bimbingan.
- **Mahasiswa: Beranda di portal yang sudah ada, ditambah.** Kartu:
  IPK dan IPS terakhir (sudah ada), total SKS dan batas semester ini
  (sudah ada), status KRS dan sisa waktu masa KRS, serta sisa tagihan
  dan jatuh temponya. Perlu tindakan: KRS yang masih menunggu atau
  diminta revisi PA, berkas yang belum terverifikasi atau ditolak,
  dan status pengajuan izin/cuti/surat terakhir. Baris identitas
  menampilkan foto profil, rombongan, dan dosen PA (mis. "Kelas A,
  Angkatan 2026"); foto yang belum lengkap muncul sebagai tugas.
  Kolom samping: jadwal kuliah hari ini (sudah ada), persentase
  presensi per mata kuliah, dan pengumuman akademik. Jalan pintas:
  isi/cetak KRS, cetak KTM, lihat KHS, dan ajukan kebutuhan akademik.
- **Peran pendukung bersifat pantau saja:** Dekan/Wadek mendapat
  beranda fakultasnya (ringkasan prodi-prodi di fakultasnya plus
  antrean persetujuan yudisium), Rektorat/LPM mendapat ringkasan satu
  kampus tanpa antrean tugas, dan Keuangan hanya melihat status
  tagihan lewat BAUK. Tidak ada jalan pintas tulis untuk mereka.

Pengerjaannya menumpang tahap yang sudah ada: beranda lama dipecah
menjadi Beranda Sistem dan Beranda Akademik pada Tahap 2, Beranda
Dosen lahir bersama Portal Dosen pada Tahap 3, Beranda Mahasiswa
disempurnakan pada Tahap 4, dan Beranda Prodi pada Tahap 6. Titik
ujinya: login sebagai tiap akun uji mendarat di berandanya sendiri,
dan membuka alamat beranda peran lain ditolak server.

### Tambahan hasil telaah plan (sudah disetujui)

Tujuh saran berikut dimasukkan sesudah telaah menyeluruh. Enam saran
pertama adalah pekerjaan operasional harian, saran ketujuh adalah
syarat pindah dari demo ke pemakaian nyata.

1. **Notifikasi dan pengingat:** pusat notifikasi di dalam sistem
   untuk semua peran, berisi tenggat masa KRS dan revisi, KRS yang
   menunggu atau diminta revisi PA, tagihan jatuh tempo, presensi
   dosen yang belum diisi, nilai yang belum lengkap atau belum
   dikunci, dan hasil pengajuan mahasiswa. Isi notifikasi mengikuti
   konteks peran aktif. Email atau WhatsApp menjadi pilihan lanjutan
   bila kampus sudah punya layanannya; notifikasi dalam sistem
   dikerjakan lebih dulu.
2. **Jadwal ujian tengah dan akhir semester:** prodi atau BAAK
   menetapkan jadwal ujian per mata kuliah lengkap dengan hari, jam,
   dan ruang. Peserta ujian adalah mahasiswa yang KRS-nya disetujui
   dan memenuhi syarat kehadiran. Mahasiswa melihat jadwal ujiannya
   sendiri, dosen pengampu melihat peserta kelasnya, dan bentrok
   jadwal ujian mahasiswa dan ruangan dicegah sistem. Penunjukan
   pengawas ujian menyusul bila kampus membutuhkannya.
3. **Pengumuman dan kalender akademik:** Super Admin atau Akademik
   menerbitkan pengumuman untuk seluruh kampus, Dekan untuk
   fakultasnya, dan prodi untuk prodinya, lengkap dengan tanggal
   mulai dan selesai tampil. Pengumuman tampil di beranda peran yang
   tercakup. Kalender akademik resmi (perkuliahan, UTS, UAS, libur,
   yudisium) diterbitkan Akademik dari periode yang sudah ada.
4. **Jabatan sementara dan penggantian:** masa berlaku jabatan di
   SIMPEG dibaca lengkap dengan tanggal mulai dan selesai SK-nya,
   sehingga peran berakhir saat SK selesai. Untuk Kaprodi, PA, atau
   dosen pengampu yang berhalangan, pejabat sementara atau dosen
   pengganti ditetapkan untuk satu periode tertentu dan menerima
   antrean tugas orang yang digantikan selama periode itu. Semua
   penugasan sementara tercatat siapa, kapan, dan sampai kapan.
5. **Pembukaan semester secara massal:** Akademik membuka semester
   baru dan membuat status semester untuk semua mahasiswa yang
   berhak, mengecualikan yang sedang cuti, lulus, DO, atau
   mengundurkan diri. Penempatan rombongan dibawa dari semester
   sebelumnya oleh sistem, lalu prodi memeriksa yang belum
   ditempatkan sebelum masa KRS dibuka. Hasil pembukaan massal
   ditampilkan sebagai rekap per prodi dan angkatan.
6. **RPS dan persetujuan kurikulum:** tiap mata kuliah dilengkapi
   Rencana Pembelajaran Semester (RPS) yang terikat pada CPMK-nya,
   berisi pertemuan, materi, dan bentuk penilaian, sebagai bahan
   akreditasi. Kurikulum atau perubahan kurikulum diusulkan prodi
   dan disetujui Dekan sebelum berlaku untuk angkatan tertentu;
   versi yang disetujui tidak dapat diubah diam-diam oleh prodi.
7. **Kesiapan pemakaian nyata:** data awal dimuat dengan berkas
   contoh dan pemeriksaan hasil percobaan sebelum data resmi masuk,
   tercatat jumlah yang berhasil dan yang gagal beserta alasannya.
   Data dicadangkan secara berkala dan latihan memulihkan cadangan
   dilakukan sebelum go-live. Data demo dipisahkan dari data
   produksi, dan mode demo tanpa login dimatikan untuk produksi.
8. **Foto profil semua akun:** setiap akun orang di sistem kampus
   mempunyai foto profil yang dapat diunggah dan diganti sendiri oleh
   pemiliknya, dengan satu sumber foto per jenis orang. Pegawai,
   termasuk dosen, Kaprodi, staf Akademik dan Prodi, serta Super
   Admin, memakai pas foto SIMPEG yang sudah berjalan; tahap ini
   menambah pengunggahan mandiri lewat akunnya sendiri di SIMPEG dan
   menampilkan foto itu di SIAKAD hanya sebagai bacaan, tanpa
   menyimpan salinannya. Mahasiswa memakai foto di SIAKAD. Foto
   pendaftar dari PMB dibawa ke SIAKAD saat NIM terbit bila sudah ada,
   dan bila belum ada mahasiswa melengkapinya sesudah login pertama.
   Foto tampil sebagai avatar di topbar, profil, daftar kelas, dan
   pemilih dosen, dengan inisial nama sebagai cadangan bila foto
   belum ada. Berkas foto disimpan privat dan dibuka lewat tautan
   sementara hanya untuk pengguna dalam cakupan yang berhak;
   penggantian foto lama tercatat di jejak audit. Format yang
   diterima adalah JPG atau PNG dengan pemotongan kotak di tengah
   untuk avatar; khusus foto KTM mahasiswa mengikuti ketentuan
   formal kampus.

Tambahan khusus dari keputusan kampus:

- **Tim pengajar lebih dari satu dosen dalam satu kelas:** terutama
  untuk bidang kesehatan, misalnya satu mata kuliah praktik klinik
  diajar beberapa dosen. Perlu dibedakan dari kelas paralel: kelas
  paralel berarti mata kuliah sama ada kelas A dan kelas B, sedangkan
  tim pengajar berarti satu kelas diisi lebih dari satu dosen.
  Setiap kelas mata kuliah mempunyai satu koordinator mata kuliah
  (dosen utama, yang sekarang tetap dipakai untuk laporan) dan dapat
  mempunyai pengajar tambahan dengan perannya masing-masing, misalnya
  pengajar praktik, pembimbing klinik atau lapangan, dan asisten.
  Prodi memilih semua pengajar itu dari daftar dosen aktif SIMPEG per
  kelas. Hak tiap pengajar dapat dibatasi: koordinator dapat
  mengunci nilai akhir, pengajar praktik dapat mengisi presensi dan
  nilai komponen praktiknya. Beban mengajar tiap pengajar dicatat
  dengan bobot yang diatur prodi agar rekap BKD tidak menghitung satu
  kelas penuh ke banyak orang.
- **Menggabung kelas paralel yang sepi:** prodi dapat menggabung dua
  kelas paralel mata kuliah yang sama (mis. kelas A yang hanya terisi
  8 mahasiswa dengan kelas B) menjadi satu kelas. Sistem memeriksa
  ulang bentrok jadwal dan kapasitas sebelum penggabungan, memindah
  peserta KRS secara sekaligus, menghitung ulang peserta tiap kelas,
  menonaktifkan kelas sumber, dan mencatat penggabungan beserta
  alasannya. Peserta dan dosen kelas lama menerima notifikasi jadwal
  barunya. Penggabungan ditolak bila nilai kelas sudah dikunci.
- **Semester antara:** semester pendek di antara semester genap dan
  gasal, di luar dua semester utama. Isinya hanya mata kuliah pilihan
  yang ditawarkan prodi, biasanya untuk mengulang mata kuliah yang
  belum lulus atau mempercepat kelulusan, dengan pertemuan yang
  dipadatkan dan batas SKS khusus yang lebih kecil dari semester
  biasa dan diatur BAAK. Mahasiswa mengikuti KRS semester antara yang
  terpisah dan disetujui PA atau prodi. Tidak semua mahasiswa dan
  tidak semua mata kuliah ikut; prodi yang menawarkan dan BAAK yang
  membuka periodenya. Biayanya mengikuti ketentuan BAUK bila kampus
  memungut biaya semester antara.

## 5. Urutan dan perkiraan waktu

| Tahap | Isi ringkas | Perkiraan |
|---|---|---|
| 1 | Fondasi peran dan penegakan backend | 1 hari kerja |
| 2 | Sidebar per peran, akun uji, dan beranda sistem/akademik | 1 sampai 2 hari kerja |
| 3 | Portal Dosen | 1 sampai 2 hari kerja |
| 4 | Biodata diri, berkas, cetak KRS mahasiswa | 1 sampai 2 hari kerja |
| 5 | Pengajuan izin/cuti/surat | 1 sampai 2 hari kerja |
| 6 | Ruang kerja prodi dan akademik + jejak audit + rombongan kelas per angkatan | 2 sampai 3 hari kerja |
| 7 | Tambahan operasional: notifikasi, jadwal ujian, pengumuman, jabatan sementara, pembukaan semester massal, RPS dan persetujuan kurikulum, tim pengajar, gabung kelas sepi, semester antara, foto profil semua akun dan KTM, kesiapan go-live | 2 sampai 3 hari kerja |

Total perkiraan menjadi sekitar 9 sampai 16 hari kerja.

## 6. Keputusan yang perlu dipastikan sebelum tahap terkait

1. Nama kode akhir untuk staf akademik: memakai `ADMIN_AKADEMIK` yang sudah
   ada sebagai alias, atau diganti total menjadi peran jabatan SIMPEG
   (`KABIRO`/`KABAG`/`KASUBAG`). Usulan: keduanya diterima (alias), supaya
   akun lama tetap jalan.
2. Siapa yang memverifikasi berkas profil mahasiswa dan perubahan identitas:
   staf prodi, BAAK, atau berjenjang keduanya. Usulan: berkas akademik
   diverifikasi prodi, identitas resmi diverifikasi BAAK.
3. Jenis pengajuan pada Tahap 5 cukup lima jenis di atas, atau ada jenis
   lain yang wajib di kampus (mis. mutasi, pengunduran diri, keberatan
   nilai). Keberatan nilai sebaiknya tetap lewat Berita Acara Revisi Nilai
   yang sudah ada agar tidak ganda.
4. Mode demo tanpa login dipertahankan untuk pengembangan seperti sekarang,
   atau SIAKAD langsung diwajibkan login SSO penuh. Usulan: demo tetap ada
   untuk pengembangan, produksi memakai SSO wajib.
5. Rombongan kelas berlaku menetap dari semester 1 sampai akhir (mahasiswa
   tidak diacak ulang tiap semester), dan kelas mata kuliah inti dikunci
   per rombongan sedangkan pilihan/mengulang/MBKM boleh lintas rombongan.
   Usulan ini mengikuti kebiasaan pembagian kelas angkatan; bila kampus
   ingin rombongan diacak ulang tiap semester, aturannya perlu diubah.
6. **Sudah diputuskan:** akun multi peran (mis. Kaprodi yang juga Dosen)
   memakai pemilih konteks peran di topbar, bukan gabungan semua menu.
   Satu konteks aktif dalam satu waktu menentukan sidebar, dashboard,
   dan wewenang di server; jumlah tugas peran lain hanya menjadi
   penanda pada pemilih. Alasannya: batas wewenang antarperan tetap
   jelas dan jejak audit mencatat konteks peran setiap aksi.

## 7. Hasil akhir yang dituju

- Login sebagai peran apa pun hanya membuka menu dan data sesuai tugasnya,
  dan server menolak percobaan di luar wewenang walau layar diakali.
- Akun multi peran memilih konteks aktifnya lewat pemilih peran, sehingga
  orang yang sama tidak mencampur wewenang Kaprodi dan Dosen dalam satu
  tampilan.
- Super Admin mengendalikan seluruh sistem termasuk Profil Kampus.
- Mahasiswa mengurus KRS, biodata, berkas, jadwal, KHS, cetakan KRS,
  pembayaran, dan pengajuan akademiknya sendiri.
- Akademik menetapkan periode dan aturan kampus; prodi mengatur kurikulum,
  jadwal, pengampu, PA, dan rombongan kelas angkatannya prodinya; dosen
  mengajar, presensi, menilai, dan membimbing kelas serta anak walinya.
