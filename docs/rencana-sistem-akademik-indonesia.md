# Rencana Sistem Akademik Kampus Indonesia

Status: rencana untuk disetujui sebelum pengerjaan lanjutan.
Tanggal susun: 16 Desember 2026.

## 1. Tujuan dan patokan aturan

**Tujuan:** satu sistem akademik yang menjalankan siklus penuh mahasiswa, dari pendaftaran sampai lulus, dengan data yang siap dilaporkan ke pemerintah.

**Patokan utama:**

- **SN-Dikti (Standar Nasional Pendidikan Tinggi):** Permendikbudristek No. 53 Tahun 2023. Mengatur kurikulum, beban belajar dalam SKS, penilaian, dan Sistem Penjaminan Mutu Internal (SPMI).
- **KKNI:** Perpres No. 8 Tahun 2012. Jenjang D3/D4/S1/S2/S3 harus punya capaian pembelajaran lulusan (CPL) yang jelas.
- **PDDikti dan Neo Feeder:** Permendikbudristek No. 61 Tahun 2023 tentang PDDikti. Data mahasiswa wajib dilaporkan dua kali setahun (checkpoint 1 di awal semester untuk KRS, checkpoint 2 di akhir semester untuk AKM dan nilai).
- **MBKM:** Permendikbud No. 3 Tahun 2020. Mahasiswa boleh belajar di luar prodi atau di luar kampus maksimal 3 semester (20 SKS per semester), dengan konversi nilai.
- **RPL:** Rekognisi Pembelajaran Lampau, untuk mahasiswa pindahan atau berpengalaman kerja yang SKS atau portofolionya diakui sebagian.
- **KIP-Kuliah dan beasiswa:** data penerima harus sinkron dengan pusat, dan status pembiayaan mahasiswa dilaporkan ke PDDikti.
- **PISN dan ijazah:** Penomoran Ijazah Nasional lewat PDDikti, plus SKPI (Surat Keterangan Pendamping Ijazah) wajib.
- **UU PDP No. 27 Tahun 2022:** data pribadi mahasiswa dan dosen harus dijaga. Akses dibatasi, perubahan tercatat di audit log.
- **Akreditasi:** BAN-PT atau LAM sesuai prodi. Sistem harus bisa memasok data borang dan LED (Laporan Evaluasi Diri) tanpa input ulang.

## 2. Kondisi sekarang dan celahnya

Sudah ada dan berjalan:

- 4 aplikasi terpisah: SIAKAD (:3100), Manajemen Pegawai/SIMPEG (:3101), Keuangan/BAUK (:3102), PMB (:3103), login tunggal SSO Keycloak.
- PMB dengan jalur SNBP, SNBT, Mandiri, RPL, Pindahan, sampai terbit NIM.
- SIAKAD: mahasiswa, kurikulum sederhana, kelas dan jadwal, KRS dengan gerbang lunas, presensi, nilai dan KHS, yudisium dasar, antrean Neo Feeder.
- Portal mahasiswa: beranda, KRS, jadwal, tagihan dan riwayat bayar, nilai, profil.
- Portal dosen/PA dan admin BAAK pada tingkat dasar.
- Keuangan: tagihan per prodi fleksibel, komponen dan diskon, BRIVA simulasi BRI, slip gaji dan pembayaran gaji otomatis simulasi BRI.
- SIMPEG: daftar pegawai lalu detail penuh, biodata, berkas, SK dan tupoksi, gaji per SK, BKD dan honor.

Celah yang belum memenuhi standar penuh:

- Kurikulum masih sederhana. Belum ada CPL-CPMK per mata kuliah, prasyarat berjenjang, ekuivalensi, dan versi kurikulum per angkatan.
- Belum ada semester antara/pendek, evaluasi hasil studi (IPS/IPK rendah, batas semester, DO), dan peringatan dini.
- MBKM, RPL lanjutan, KKN/KP, dan magang belum punya alur konversi nilai resmi.
- Tugas akhir belum penuh: belum ada bimbingan berkala, seminar, sidang, penguji, dan revisi terstruktur.
- Yudisium dan wisuda masih dasar. Belum ada bebas pustaka SLiMS otomatis, bebas tanggungan, PISN, ijazah, transkrip akhir, dan SKPI.
- PDDikti masih antrean. Belum ada validasi anomali per checkpoint, rekap siap kirim, dan tanda terima resmi.
- Belum ada SPMI/AMI: belum ada siklus PPEPP, audit mutu internal, dan dashboard pimpinan.
- Belum ada LMS terhubung. Presensi dan nilai tugas masih manual di SIAKAD.
- Role dan izin per unit (Kaprodi hanya prodi-nya, Dekan hanya fakultasnya) perlu diaudit menyeluruh.
- Belum ada arsip digital terpadu per mahasiswa dengan tanda tangan elektronik.

## 3. Prinsip pengerjaan

- **Satu data satu pemilik:** data dosen milik SIMPEG, uang milik BAUK, nilai milik SIAKAD. Aplikasi lain membaca lewat API, tidak input ulang.
- **Semua form CRUD lewat modal:** daftar tetap bersih, form muncul di modal. Pola ini sudah dipakai di beberapa halaman dan dipertahankan.
- **Aturan kampus bisa diatur, bukan hard-code:** batas SKS per IPS, syarat kehadiran ujian, batas cuti, dan batas masa studi dibaca dari setelan BAAK.
- **Data sensitif tercatat:** setiap perubahan nilai, status, dan pembayaran masuk audit log (siapa, kapan, sebelum dan sesudah).
- **Simulasi dulu, produksi belakangan:** bank, PDDikti, dan LMS dihubungkan bertahap. Mode simulasi dipakai sampai kampus siap go-live.

## 4. Modul yang direncanakan

### Fase 1. Fondasi kurikulum dan data induk (prioritas pertama)

- **Master institusi:** fakultas, prodi, jenjang, kode PDDikti, tahun akademik, kalender akademik (ganjil, genap, antara).
- **Kurikulum KKNI/OBE:** versi kurikulum per angkatan, mata kuliah dengan bobot teori/praktikum/lapangan, CPL dan CPMK, prasyarat, ekuivalensi mata kuliah lama ke baru.
- **RPS dan persetujuan kurikulum:** tiap mata kuliah dilengkapi Rencana Pembelajaran Semester (RPS) yang terikat CPMK sebagai bahan akreditasi. Kurikulum diusulkan prodi dan disetujui Dekan sebelum berlaku untuk angkatan tertentu.
- **Skala nilai:** huruf dan bobot bisa diatur per kampus, termasuk nilai tidak lengkap dan nilai ulang.
- **Master mahasiswa lengkap:** wajib NIK, NISN, nama ibu kandung, jalur masuk, kelompok UKT, dosen PA, status per semester.

### Fase 2. Siklus semester inti

- **Penawaran dan jadwal:** kelas per semester, hari/jam/ruang, dosen pengampu aktif dari SIMPEG, kuota, bentrok jadwal ditolak sistem.
- **Dosen pengampu kelas paralel:** untuk mata kuliah yang sama dengan kelas berbeda (mis. IF101 kelas A dan IF101 kelas B), dosen pengampunya boleh orang yang sama atau orang yang berbeda. Pengampu ditetapkan per kelas, bukan per mata kuliah, jadi prodi bebas memilih. Batasnya hanya jadwal: satu dosen tidak boleh mengajar dua kelas pada jam yang sama, sedangkan dosen berbeda boleh mengajar mata kuliah yang sama pada jam yang sama selama ruangnya berbeda.
- **Manajemen rombongan kelas:** bila satu angkatan besar (mis. Angkatan 2026 berisi 50 mahasiswa), prodi membaginya menjadi rombongan A, B, dan seterusnya dengan kapasitas ideal per rombongan. Sistem mengusulkan pembagian seimbang, Kaprodi/Sekprodi/Staf Prodi mengatur ulang penempatan mahasiswanya secara manual. Penempatan menetap dari semester 1 sampai akhir studi, kelas mata kuliah inti dikunci per rombongan, dan KRS mahasiswa hanya menampilkan kelas sesuai rombongannya. Detail aturan dan tahap pengerjaannya ada di Tahap 6 dokumen `rencana-role-akses-siakad.md`.
- **Tim pengajar satu kelas:** satu kelas mata kuliah dapat diajar lebih dari satu dosen, terutama praktik klinik di bidang kesehatan. Satu dosen menjadi koordinator mata kuliah, pengajar tambahan berperan sebagai pengajar praktik, pembimbing klinik atau lapangan, atau asisten, lengkap dengan bobot beban mengajar yang diatur prodi. Ini berbeda dari kelas paralel: tim pengajar berarti banyak dosen dalam satu kelas, sedangkan kelas paralel berarti mata kuliah sama dibuka menjadi kelas A dan B.
- **Gabung kelas paralel yang sepi:** prodi dapat menggabungkan kelas paralel yang hanya terisi sedikit mahasiswa menjadi satu kelas. Sistem memeriksa bentrok jadwal dan kapasitas, memindahkan peserta KRS sekaligus, menonaktifkan kelas sumber, mencatat alasannya, dan memberi notifikasi jadwal baru kepada mahasiswa dan dosen. Penggabungan ditolak bila nilai sudah dikunci.
- **Jadwal ujian:** prodi atau BAAK menetapkan jadwal UTS dan UAS per mata kuliah (hari, jam, ruang) dengan peserta dari KRS yang disetujui dan memenuhi syarat kehadiran. Bentrok jadwal ujian mahasiswa dan ruangan dicegah sistem, mahasiswa melihat jadwal ujiannya sendiri.
- **Kartu Tanda Mahasiswa:** mahasiswa mencetak dan mengunduh KTM miliknya dari portal dengan foto mahasiswa, memakai logo dan nama kampus dari Profil Kampus, lengkap dengan NIM, program studi, angkatan, rombongan, masa berlaku, dan kode QR pemeriksa status. KTM hanya terbit bila foto mahasiswanya sudah diterima dan statusnya masih aktif; NIK tidak ditampilkan di kartu. Cetak ulang oleh Akademik atau prodi untuk mahasiswanya dicatat alasannya.
- **Herregistrasi dan KRS:** gerbang lunas atau dispensasi, batas SKS dari IPS sebelumnya, prasyarat dicek, persetujuan PA, masa revisi KRS terkunci otomatis.
- **Pembukaan semester massal:** BAAK membuka semester baru dan sistem membuat status semester untuk semua mahasiswa yang berhak, mengecualikan yang cuti, lulus, DO, atau mengundurkan diri. Penempatan rombongan terbawa otomatis dan prodi memeriksa yang belum ditempatkan sebelum masa KRS dibuka.
- **Semester antara:** semester pendek di antara semester genap dan gasal untuk mengulang mata kuliah yang belum lulus atau mempercepat kelulusan. Hanya mata kuliah tertentu yang ditawarkan prodi, pertemuan dipadatkan, batas SKS diatur khusus oleh BAAK, dan mahasiswa mengikuti KRS semester antara yang terpisah dengan persetujuan PA atau prodi. Biaya mengikuti ketentuan BAUK bila kampus memungutnya.
- **Presensi:** per pertemuan, rekap persen per mahasiswa, gerbang layak ujian (bawaan 75 persen, bisa diatur).
- **Penilaian:** komponen nilai per mata kuliah, input nilai bertahap oleh dosen dalam masa input nilai, penguncian oleh Kaprodi, perubahan hanya lewat berita acara revisi nilai.
- **KHS dan evaluasi studi:** IPS/IPK, batas SKS semester berikut, peringatan IPK rendah, evaluasi awal dan akhir masa studi, usulan DO atau perpanjangan.

### Fase 3. Jalur khusus dan akhir studi

- **MBKM dan KKN/KP:** pengajuan kegiatan luar kampus, perjanjian dengan mitra, konversi SKS dan nilai, maksimal sesuai aturan MBKM.
- **RPL dan pindahan:** penilaian portofolio, konversi SKS yang diakui, sisa beban studi dihitung ulang.
- **Cuti dan status:** cuti maksimal bisa diatur, semester antara, non-aktif, mengundurkan diri, DO, semua tercatat per semester untuk AKM PDDikti.
- **Tugas akhir:** topik, pembimbing dan penguji, bimbingan berkala, seminar proposal dan hasil, sidang, revisi, nilai akhir.
- **Yudisium dan wisuda:** syarat akademik dan keuangan, bebas pustaka dan bebas tanggungan, penetapan lulusan per periode.
- **Dokumen akhir:** transkrip akhir, ijazah dengan nomor PISN, SKPI (prestasi, sertifikasi, pengalaman organisasi dan MBKM).

### Fase 4. Pelaporan dan mutu

- **PDDikti per checkpoint:** validasi anomali (NIK ganda, SKS melebihi batas, status tidak konsisten), rekap per prodi, antrean kirim Neo Feeder, monitoring tanda terima.
- **SPMI/AMI:** standar mutu dan indikator, audit mutu internal per prodi, temuan dan tindak lanjut, siklus PPEPP (penetapan, pelaksanaan, evaluasi, pengendalian, peningkatan).
- **Dashboard pimpinan:** jumlah mahasiswa aktif, rasio dosen dan mahasiswa, tingkat kelulusan tepat waktu, tunggakan, hasil akreditasi. Angka dari data yang sama, bukan input terpisah.
- **Bahan akreditasi:** ekspor data borang dan LED per prodi dari data sistem.

### Fase 5. Penghubung luar

- **LMS:** kelas dan peserta dari KRS, presensi daring dan nilai tugas masuk ke SIAKAD lewat adapter. Mulai dari Google Classroom atau LMS yang dipakai kampus.
- **SLiMS perpustakaan:** anggota otomatis saat NIM terbit, cek bebas pustaka saat yudisium dan cuti.
- **Bank produksi:** BRI dari simulasi ke sandbox lalu produksi setelah PKS dan UAT.
- **Tanda tangan elektronik dan arsip:** ijazah, transkrip, SK, dan surat resmi dengan TTE, tersimpan di arsip digital per mahasiswa dan pegawai.

### Terus berjalan di semua fase

- **Audit izin per role dan unit:** mahasiswa hanya datanya sendiri, dosen hanya kelas dan bimbingannya, Kaprodi hanya prodinya, Dekan hanya fakultasnya.
- **Portal mahasiswa dan dosen diperbarui tiap fase:** menu baru langsung tampil di portal peran yang bersangkutan.
- **Dashboard per peran:** sesudah login tiap peran mendarat di berandanya sendiri sesuai tugasnya. Akun yang memegang lebih dari satu peran (mis. Kaprodi yang juga Dosen) memilih konteks peran aktifnya lewat pemilih peran di topbar, sehingga sidebar, dashboard, dan wewenang mengikuti satu peran dalam satu waktu; jumlah tugas peran lain hanya menjadi penanda pada pemilih itu. Super Admin melihat ringkasan sistem dan profil kampus, Akademik melihat periode berjalan, tenggat KRS/nilai, dan antrean pengajuan, Prodi melihat prodinya sendiri termasuk rombongan yang belum lengkap dan kelas tanpa pengampu, Dosen melihat jadwal mengajar serta presensi dan nilai yang menunggu, dan Mahasiswa melihat KRS, tagihan, presensi, dan status pengajuannya. Rancangan lengkapnya ada di bagian "Rancangan dashboard per peran" dokumen `rencana-role-akses-siakad.md`.
- **Portal Dosen (Tahap 3 plan role akses, sudah dieksekusi):** dosen dengan konteks Dosen mendarat di Beranda Dosen berisi kelas ampu, peserta, anak bimbingan, tugas presensi/nilai/KRS, jadwal hari ini, dan rekap kehadiran; menu Jadwal Mengajar, Kelas Saya (roster, kehadiran, status nilai), Bimbingan PA (persetujuan KRS), dan Profil Dosen (biodata, jabatan, realisasi BKD, dan foto dari SIMPEG) tersedia, dengan presensi dan nilai yang di server hanya boleh dilakukan pengampu kelasnya. Tim pengajar lebih dari satu dosen dalam satu kelas tetap pekerjaan Tahap 7.
- **Portal Mahasiswa dan Data Diri (Tahap 4 plan role akses, sudah dieksekusi 17 Desember 2026):** menu Data Diri menampilkan formulir lengkap A Biodata, B Alamat, C Keluarga, D Sekolah, E Data Pekerjaan, dan F History Pendidikan. Field induk (NIM, nama sesuai ijazah, NIK resmi, prodi, Dosen PA, status PDDIKTI) terkunci dari data akademik; 49 field lainnya bisa diisi mahasiswa lewat endpoint `/student-portal/profile-data`. Berkas foto, KTP, KK, ijazah, dan KIS diunggah lewat `/documents`, disimpan privat di database SIAKAD, dan diverifikasi petugas. Foto yang sudah terverifikasi dipakai untuk mencetak KTM lewat `/student-card`, dengan gerbang status mahasiswa aktif dan NIK tidak ditampilkan di kartu.
- **Foto profil semua akun:** pegawai dan dosen mengunggah pas foto lewat SIMPEG dan SIAKAD menampilkannya sebagai bacaan, mahasiswa mengunggah fotonya di SIAKAD, dengan satu sumber foto per orang agar tidak ada salinan yang berbeda antaraplikasi. Foto tampil di profil, topbar, daftar kelas, dan pemilih dosen, disimpan privat, dan penggantiannya tercatat di audit log.
- **Notifikasi, pengumuman, dan jabatan sementara:** pengguna menerima pengingat tenggat dan hasil pengajuan di dalam sistem mengikuti konteks perannya. Pengumuman diterbitkan BAAK untuk kampus, Dekan untuk fakultas, dan prodi untuk prodinya dengan masa tampil terjadwal. Jabatan di SIMPEG dibaca dengan tanggal berlaku SK-nya, dan pejabat sementara atau dosen pengganti menerima antrean tugas orang yang digantikan selama periode itu.
- **Kesiapan go-live:** data awal dimuat lewat berkas contoh dengan pemeriksaan hasil percobaan, data dicadangkan berkala dan latihan memulihkan cadangan dilakukan sebelum pemakaian nyata, serta data demo dipisahkan dari data produksi.
- **Uji tiap fase:** test otomatis, uji API, dan coba langsung di browser sebagai peran terkait sebelum fase dinyatakan selesai.

## 5. Urutan dan perkiraan waktu

```chart
type: gantt
title: Rencana Sistem Akademik (perkiraan minggu kerja)
task,start,end,group
Fase 1 Kurikulum dan data induk,2026-12-28,2027-01-24,Fondasi
Fase 2 Siklus semester inti,2027-01-25,2027-03-07,Inti
Fase 3 Jalur khusus dan akhir studi,2027-03-08,2027-04-11,Lanjutan
Fase 4 PDDikti SPMI dan dashboard,2027-04-12,2027-05-09,Kepatuhan
Fase 5 LMS SLiMS bank dan TTE,2027-05-10,2027-06-06,Integrasi
Uji dan go-live bertahap,2027-06-07,2027-06-20,Integrasi
```

Waktu adalah perkiraan kasar untuk satu alur pengerjaan berurutan dan bisa dipadatkan bila beberapa fase dikerjakan paralel.

## 6. Keputusan yang perlu dipastikan kampus sebelum fase terkait dimulai

- **Jenis kampus:** PTN atau PTS, dan jenjang yang dibuka (D3, D4, S1, S2, S3, Profesi), karena menentukan kelompok UKT dan aturan KIP-Kuliah.
- **Aturan internal:** statuta, peraturan akademik, dan kalender akademik resmi kampus sebagai sumber nilai batas (SKS maksimal, syarat 75 persen, batas cuti, batas masa studi).
- **Skala nilai resmi** yang dipakai kampus saat ini.
- **LMS dan perpustakaan yang dipakai:** Google Classroom, Moodle, LMS internal, dan SLiMS atau bukan.
- **Kesiapan PDDikti:** operator, akses Neo Feeder, dan jadwal checkpoint semester berjalan.
- **Kesiapan bank:** status PKS dengan BRI dan mode yang dipakai (simulasi, sandbox, atau produksi).
- **Data awal:** apakah data mahasiswa aktif lama akan dimigrasi, dan dari sumber apa.

## 7. Hasil akhir yang dituju

- Mahasiswa bisa menyelesaikan seluruh urusan akademik dari portal mahasiswa tanpa datang ke BAAK untuk hal rutin.
- BAAK, Kaprodi, dan Dekan bekerja dari data yang sama dan tidak input ulang antar-aplikasi.
- Data siap lapor PDDikti tiap checkpoint, siap audit SPMI, dan siap bahan akreditasi.
- Lulusan menerima ijazah PISN, transkrip, dan SKPI dari alur sistem resmi.
