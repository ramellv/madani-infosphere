# PANDUAN PENGGUNA (USER GUIDE) — MADANI INFOSPHERE

Selamat datang di Panduan Pengguna **Madani Infosphere**. Dokumen ini dirancang untuk memandu seluruh pengguna (Staff, Admin, dan Super Admin) dalam mengoperasikan fitur-fitur sistem manajemen pengetahuan dan dokumentasi internal Yayasan Madani Berkelanjutan.

---

## 1. Peran Pengguna & Batasan Hak Akses

Aplikasi membedakan hak akses berdasarkan tiga peran (*roles*):

| Peran | Deskripsi Tanggung Jawab | Batasan Akses |
|---|---|---|
| **Staff (Role 2)** | Anggota tim divisi kerja yayasan. | - Melihat seluruh dokumen publik lintas modul.<br/>- Mengunggah & mengedit dokumen divisinya sendiri.<br/>- **Full CRUD** pada catatan rapat mingguan (*Whats Up Madani*).<br/>- **Full CRUD** pada direktori kontak (*Contact Person*).<br/>- Tidak dapat mengakses menu Kelola Sistem. |
| **Admin (Role 1)** | Pengelola operasional dokumentasi yayasan. | - Seluruh hak akses Staff.<br/>- Mengunggah, mengedit, dan menghapus dokumen lintas divisi.<br/>- Tidak dapat mengakses menu Kelola Sistem. |
| **Super Admin (Role 3)** | Administrator teknis sistem. | - Akses penuh tanpa batas ke seluruh modul.<br/>- Mengelola master pengguna (*Users*), peran, dan divisi.<br/>- Mengelola master kategori dan tag dokumen.<br/>- Mengakses Tempat Sampah (*Trash*) dan memulihkan dokumen terhapus (*Restoration*). |

> **Catatan untuk Divisi Direksi:**
> Pengguna yang tergabung dalam divisi Direksi memiliki hak akses sesuai peran akun yang diberikan oleh administrator (biasanya Admin atau Staff). Pengaturan hak akses diatur berdasarkan peran sistem, bukan berdasarkan nama divisi.

---

## 2. Masuk dan Keluar Sistem (Autentikasi)

### 2.1 Masuk ke Aplikasi (Login)
1. Buka peramban dan akses alamat aplikasi (misal: `http://localhost:3000`).
2. Masukkan **Alamat Email** yang terdaftar pada kolom input (misal: `superadmin@gmail.com` atau alamat email staf terkait; meskipun label visual pada kolom formulir bertuliskan *"Email atau Username"*, validasi sistem secara ketat mewajibkan format alamat email yang valid dan tidak menerima username tanpa domain email).
3. Masukkan **Kata Sandi**.
4. Klik tombol **Masuk**.
5. Setelah berhasil, Anda akan langsung diarahkan ke halaman **Dashboard Utama**.

### 2.2 Keluar dari Aplikasi (Logout)
1. Pada navigasi atas (*top navbar*), klik ikon profil avatar Anda di pojok kanan atas.
2. Pilih menu **Keluar (Logout)**.
3. Konfirmasi pada kotak dialog yang muncul. Sesi Anda akan ditutup secara aman dan Anda akan dikembalikan ke halaman login. Jika Anda membuka beberapa tab aplikasi sekaligus, seluruh tab lainnya otomatis keluar seketika.

### 2.3 Keamanan Sesi & Batas Ketidakaktifan (Idle Timeout 30 Menit)
Demi melindungi kerahasiaan data internal dan dokumen yayasan dari akses fisik yang tidak berizin, sistem menerapkan mekanisme pengamanan sesi otomatis:
1. **Perpanjangan Sesi Senyap (Silent Refresh):** Selama Anda aktif berinteraksi secara fisik dengan aplikasi pada tab yang aktif dan fokus—meliputi **klik/ketukan pointer (`pointerdown`), mengetik pada papan ketik (`keydown`), menggulir halaman (`scroll`), atau sentuhan layar (`touchstart`)**—sesi kerja Anda diperpanjang secara otomatis di latar belakang tanpa mengganggu alur kerja. *(Catatan: sekadar menggerakkan kursor mouse tanpa klik atau gulir tidak dihitung sebagai aktivitas fisik).*
2. **Pengakhiran Sesi Otomatis (Idle Session Timeout):** Jika aplikasi dibiarkan tanpa adanya interaksi fisik yang terdeteksi selama **30 menit berturut-turut**, sesi Anda akan berakhir secara otomatis demi keamanan dan peramban akan diarahkan ke alamat URL `/login?reason=idle_timeout`. Parameter `?reason=idle_timeout` tercatat pada bilah alamat (*address bar*) peramban dan pada implementasi saat ini tidak menampilkan *banner* atau *popup* pesan khusus di halaman login.
3. **Bebas Notifikasi Mengganggu:** Pengakhiran sesi berlangsung secara senyap tanpa menampilkan kotak peringatan (*warning modal*) maupun hitung mundur (*countdown*) sebelum waktu habis, menjaga antarmuka tetap bersih dan tenang.
4. **Sinkronisasi Antar-Tab (Multi-Tab Sync):** Status autentikasi disinkronisasikan secara langsung di seluruh jendela atau tab peramban yang sedang dibuka. Aktivitas fisik, pembaruan token, maupun pengakhiran sesi di satu tab akan diselaraskan ke semua tab lain secara instan.

---

## 3. Navigasi & Penggunaan Dashboard Utama

Halaman Dashboard (`/dashboard`) menyajikan pusat navigasi dan ikhtisar data yayasan:

1. **Banner Sapaan:** Menampilkan nama lengkap dan peran aktif Anda saat ini.
2. **Pencarian Cerdas Terpadu:**
   - Masukkan kata kunci ke dalam kolom pencarian di tengah dashboard.
   - Sistem akan mencari ke dalam isi dokumen menggunakan algoritma kemiripan teks TF-IDF.
   - Hasil pencarian menampilkan cuplikan deskripsi, kategori, tag, dan persentase relevansi.
3. **Kartu Statistik Metrik:**
   - Menampilkan total dokumen per modul: *Whats Up Madani*, *Program Inisiatif*, *Knowledge Center*, *SOP*, dan *Direktori Kontak*.
4. **Widget Dokumen Terbaru:**
   - Menampilkan daftar maksimal 5 dokumen aktif terbaru yang diunggah lintas modul dalam 30 hari terakhir, dilengkapi badge modul tepat di bawah judul dokumen.
   - Tautan **Lihat Semua** pada sudut kanan atas kartu mengarahkan ke halaman khusus `/dashboard/dokumen` yang menampilkan daftar dokumen aktif dalam jendela 30 hari terakhir (*rolling 30-day window*) dengan paginasi 10 dokumen per halaman (halaman ini khusus untuk dokumen 30 hari terakhir, bukan arsip seluruh dokumen).
   - Tombol **Unduh** untuk mengunduh berkas fisik langsung atau **Buka di Google Drive** untuk tautan eksternal.
   - Tombol **Detail** untuk membuka informasi lengkap berkas.
5. **Kalender Madani:**
   - Widget ringkasan jadwal dan kegiatan bulanan yayasan.

---

## 4. Pengelolaan Dokumen (SOP, Program, Knowledge Center)

Ketiga modul dokumen memiliki pola antarmuka yang konsisten:
- **SOP & Guidelines (`/sop`):** Bagian Keuangan, HRGA, Komunikasi.
- **Program Inisiatif (`/program`):** Bidang Hutan dan Iklim, Komoditas Berkelanjutan, Pembangunan Hijau, Bio Energi.
- **Knowledge Center (`/knowledge-center`):** Publikasi Internal, Media & Komunikasi, Riset & Laporan, Publikasi Eksternal.

### 4.1 Menjelajah & Memfilter Dokumen
1. Pilih modul yang ingin dituju dari navigasi atas.
2. Klik salah satu kartu bagian/seksi (misal: *Keuangan* atau *Hutan dan Iklim*).
3. Gunakan bilah filter di atas tabel untuk menyaring dokumen:
   - **Pencarian:** Ketik judul atau deskripsi berkas.
   - **Kategori:** Pilih kategori dokumen (misal: *Workplan*, *Proposal*, *Report*).
   - **Tahun:** Filter dokumen berdasarkan tahun terbit.
   - **Reset Filter:** Membersihkan seluruh filter pencarian.

### 4.2 Mengunggah Dokumen Baru
1. Klik tombol **Unggah Dokumen** pada bagian kanan atas halaman katalog.
2. Lengkapi formulir unggah:
   - **Judul Dokumen:** Wajib diisi secara deskriptif.
   - **Bagian/Seksi:** Pilih seksi tujuan (terkunci otomatis jika mengunggah dari dalam katalog seksi terkait).
   - **Kategori Dokumen:** Pilih kategori yang sesuai.
   - **Tahun Dokumen:** Masukkan 4 digit tahun.
   - **Deskripsi:** Ringkasan singkat mengenai substansi isi dokumen.
   - **Tag Dokumen:** Tambahkan tag kata kunci relevan (tekan Enter untuk menambah tag).
   - **Sumber Dokumen:**
     - *Berkas Lokal:* Unggah file fisik (PDF, DOCX, XLSX, PPTX, CSV) dengan ukuran maksimum 25 MB.
     - *Tautan Google Drive:* Masukkan URL Google Docs atau Google Drive publik.
   - **Tautan Referensi Eksternal (Opsional):** Tautan pelengkap jika ada rujukan tambahan.
3. Klik **Simpan & Unggah**. Dokumen akan diproses dan diindeks oleh sistem.

### 4.3 Melihat Detail, Pratinjau, & Unduh
1. Klik judul dokumen pada tabel untuk membuka halaman detail dokumen (`/modul/dokumen/:id`).
2. **Pratinjau Berkas (Document Preview):**
   - Berkas **PDF** ditampilkan langsung melalui peramban dokumen native.
   - Berkas **CSV** ditampilkan dalam bentuk tabel data tabular interaktif.
   - Dokumen **Google Drive** ditampilkan langsung melalui viewer tersemat (*embedded preview*).
   - Berkas format DOCX, XLSX, dan PPTX menampilkan informasi metadata serta tombol **Unduh Dokumen**.
3. **Mengunduh Berkas:** Klik tombol hijau **Unduh Dokumen** untuk mengunduh salinan berkas lokal.

### 4.4 Mengelola Lampiran Foto (Multi-Photo Attachment)
1. Pada halaman detail dokumen, gulir ke bagian **Galeri Foto Lampiran**.
2. Klik tombol **Unggah Foto Kegiatan** untuk melampirkan dokumentasi pendukung (format JPEG/PNG/WebP, maks 5 MB per foto).
3. Klik salah satu foto untuk membukanya dalam tampilan pembesar (*lightbox*).
4. Pemilik dokumen atau Admin dapat menghapus foto yang keliru dengan mengklik ikon tong sampah pada foto.

### 4.5 Riwayat Aktivitas Dokumen (Document Audit Trail)
1. Pada kartu samping *Informasi Tambahan*, terdapat widget **Riwayat Dokumen**.
2. Widget ini mencatat kronologis aktivitas dokumen: tanggal & jam pengunggahan, penyuntingan metadata, penambahan/penghapusan foto lampiran, hingga riwayat pemulihan berkas.

### 4.6 Mengedit dan Menghapus Dokumen
- **Mengedit Dokumen:** Klik tombol **Edit Dokumen**. Anda dapat memperbarui judul, deskripsi, tahun, kategori, tag, dan tautan referensi. Bagian/seksi dokumen terkunci demi menjaga integritas data.
- **Menghapus Dokumen:** Klik tombol merah **Hapus Dokumen**. Dokumen akan dipindahkan ke Tempat Sampah (*soft-delete*).

---

## 5. Modul Whats Up Madani (Catatan Rapat Mingguan)

Modul ini (`/dashboard/whats-up-madani`) digunakan untuk mendokumentasikan rapat mingguan koordinasi yayasan. **Seluruh Staf dan Admin memiliki akses Full CRUD.**

### 5.1 Menambah Catatan Rapat Baru
1. Klik tombol **Tambah Catatan Rapat** di pojok kanan atas.
2. Isi formulir:
   - **Judul Rapat:** Topik utama agenda rapat mingguan.
   - **Tanggal Rapat:** Tanggal pelaksanaan rapat.
   - **Divisi Terkait:** Pilih divisi penyelenggara atau divisi bahasan.
   - **Ringkasan / Notulen Rapat:** **Wajib diisi.** Tuliskan butir-butir penting keputusan rapat.
   - **Bukti Pendukung (Evidence):** **Wajib melampirkan minimal 1 berkas evidence** (dapat berupa berkas notulen/materi presentasi atau foto dokumentasi rapat).
3. Klik **Simpan Catatan Rapat**.

### 5.2 Melihat dan Mengedit Catatan Rapat
1. Klik kartu rapat pada daftar untuk melihat detail lengkap (`/dashboard/whats-up-madani/:id`).
2. **Mode Tinjau (View Mode):** Menampilkan ringkasan rapat, foto kegiatan, dan berkas lampiran secara bersih tanpa kontrol unggah yang mengganggu.
3. **Mode Sunting (Edit Mode):** Klik tombol **Edit Rapat** untuk memperbarui notulensi, mengganti dokumen evidence, atau mengunggah dokumentasi foto tambahan.

---

## 6. Modul Direktori Contact Person

Modul ini (`/kelola-contact-person` atau tab Kontak pada `/knowledge-center`) mencatat data jejaring narahubung eksternal yayasan. **Seluruh Staf dan Admin memiliki akses Full CRUD.**

### 6.1 Mencari & Memfilter Kontak
- Ketik nama narahubung, nama lembaga, jabatan, atau email pada bilah pencarian.
- Filter berdasarkan klasifikasi lembaga: *Pemerintah / Kementerian*, *LSM / NGO*, *Mitra Donor*, *Akademisi*, *Media*, atau *Swasta*.

### 6.2 Menambah & Mengedit Kontak
1. Klik tombol **Tambah Kontak**.
2. Isi formulir data narahubung: Nama Lengkap, Organisasi/Lembaga, Jabatan, Kategori Kontak, Alamat Email, Nomor Telepon/WhatsApp, dan Catatan.
3. Klik **Simpan Kontak**.
4. Untuk memperbarui atau menghapus data kontak, gunakan ikon edit (pensil) atau hapus (tempat sampah) pada kartu kontak terkait.

---

## 7. Pengaturan Akun Pribadi

Akses menu profil melalui navigasi avatar atau rute `/pengaturan`:
1. **Informasi Akun:** Melihat data profil terdaftar (Nama Lengkap, Email, Peran, dan Divisi Asal).
2. **Ganti Kata Sandi (Password):**
   - Masukkan **Kata Sandi Saat Ini** untuk verifikasi keamanan.
   - Masukkan **Kata Sandi Baru** (minimal 8 karakter).
   - Konfirmasi kata sandi baru.
   - Klik **Perbarui Kata Sandi**.

---

## 8. Modul Kelola Sistem (Khusus Super Admin)

Halaman `/kelola-sistem` hanya dapat diakses oleh akun dengan peran **Super Admin (Role 3)**:

1. **Tab Pengguna (Users):**
   - Melihat daftar seluruh pengguna terdaftar yayasan.
   - Menambahkan akun pengguna baru dengan menetapkan nama, email, divisi, dan peran (Staff, Admin, atau Super Admin).
   - Mengaktifkan atau menonaktifkan status akun pengguna (*is_active*).
2. **Tab Peran & Divisi:**
   - Melihat daftar peran otorisasi sistem dan struktur divisi yayasan.
3. **Tab Kategori & Tag:**
   - Menambah, mengubah nama, dan menghapus master kategori dokumen serta tag kata kunci.
4. **Tab Tempat Sampah & Pemulihan (Trash & Restore):**
   - Menampilkan seluruh berkas dokumen yang telah dihapus (*soft-delete*) oleh pengguna.
   - Memeriksa nama pengunggah, tanggal penghapusan, dan pihak yang menghapus (*deleted_by*).
   - Klik tombol hijau **Pulihkan Dokumen** untuk mengembalikan berkas ke katalog aktif semula tanpa mengubah ID maupun isi berkas.

