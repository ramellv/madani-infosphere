# Catatan Perubahan (CHANGELOG) — Madani Infosphere

Semua perubahan penting pada proyek **Madani Infosphere** didokumentasikan dalam berkas ini. Format penulisan mengacu pada [Keep a Changelog](https://keepachangelog.com/id/1.0.0/).

---

## [1.6.1] - 2026-11-06

### Ditambahkan
- **Halaman Khusus Dokumen Terbaru (`/dashboard/dokumen`) — Dashboard Revision 1 (Tahap D4):**
  - Halaman dedikasi `frontend/app/dashboard/dokumen/page.tsx` untuk menampung navigasi tautan **"Lihat Semua"** dari kartu Dokumen Terbaru di Dashboard.
  - Menampilkan daftar dokumen aktif lintas modul dalam jendela 30 hari terakhir (*rolling 30-day window*) dengan paginasi sisi server 10 dokumen per halaman (`limit: 10`), dukungan unduh berkas fisik, tautan eksternal Google Drive, serta *guard* koreksi halaman otomatis bebas *infinite loop*.
- **Helper Terpusat Badge Modul (`frontend/lib/document-utils.ts`) — Dashboard Revision 3 (Tahap D4):**
  - Fungsi utilitas `getModuleBadgeConfig()` dan konstanta `MODULE_BADGE_MAP` untuk pemetaan konsisten label dan warna badge modul (`PROGRAM`, `KNOWLEDGE CENTER`, `SOP & GUIDELINES`, serta *fallback* netral `DOKUMEN`).

### Diubah
- **Penyeragaman Posisi Badge Modul & Layout Container Dashboard — Dashboard Revisions 1–3 (Tahap D4):**
  - Mengubah tombol **"Lihat Semua"** pada kartu Dokumen Terbaru di `/dashboard` menjadi navigasi langsung ke `/dashboard/dokumen` (kartu ringkasan Dashboard tetap menampilkan maksimal 5 dokumen terbaru).
  - Menyamakan tinggi container kartu **Dokumen Terbaru** dan **Kalender Madani** pada tampilan desktop (`lg:items-stretch` dan `h-full flex flex-col`) dengan tetap mempertahankan susunan vertikal (*stacked*) pada layar tablet dan mobile.
  - Menyeragamkan posisi badge modul tepat di bawah judul dokumen pada baris tersendiri di kartu Dokumen Terbaru (`/dashboard`), Hasil Pencarian Global (`/dashboard`), dan halaman `/dashboard/dokumen`.
  - Status verifikasi fungsional: `V-01` s.d. `V-04` dan `V-06` s.d. `V-13` berstatus `PASS`; `V-05` berstatus `NOT TESTED` karena belum diuji dengan lebih dari 10 dokumen aktual dalam jendela 30 hari terakhir (simulasi *edge case* `V-07` tidak dianggap sebagai pengganti pengujian paginasi multi-halaman dengan data aktual).

---

## [1.6.0] - 2026-11-05

### Ditambahkan
- **Dashboard Dokumen Terbaru (Tahap D1):**
  - Widget dashboard baru yang menampilkan daftar 5 berkas dokumen terbaru yang diunggah atau diperbarui lintas modul dalam 30 hari terakhir.
  - Tombol aksi cepat unduh langsung berkas lokal dan modal peninjauan detail dokumen lengkap.
- **Mekanisme Single-Flight Silent Refresh (Tahap D2):**
  - Penanganan transparan respons `401 TOKEN_EXPIRED` dan `401 UNAUTHENTICATED` di frontend via `api-client.ts`.
  - Penguncian sinkronisasi lintas tab via Web Locks API (`navigator.locks`) dan fallback polling lock untuk mencegah eksekusi penyegaran token ganda secara bersamaan.
- **Sinkronisasi Sesi Multi-Tab (Tahap D2):**
  - Integrasi `BroadcastChannel` (`madani_session_sync`) dan `StorageEvent` untuk propagasi instan status sesi dan terminasi logout ke seluruh tab peramban yang aktif.

### Diubah
- **Arsitektur Keamanan Dual-Cookie (Tahap D2):**
  - Pemisahan masa berlaku cookie menjadi `access_token` (15 menit, `Path=/`) dan `refresh_token` (7 hari, `Path=/api/auth`).
  - Penegasan kebijakan tanpa rotasi refresh token (*no refresh token rotation*) saat penyegaran access token.
- **Penyederhanaan UX Idle Session Timeout (Tahap D2 Addendum):**
  - Menghilangkan modal peringatan (*IdleWarningModal*) dan hitung mundur (*countdown*) 5 menit sesuai keputusan kenyamanan UX pengguna; sistem kini beralih sepenuhnya ke pengakhiran sesi otomatis secara senyap di latar belakang setelah tepat 30 menit tanpa aktivitas fisik.
- **Konsistensi UI Container & Komponen Modal (Tahap C):**
  - Penyeragaman kontainer halaman pada seluruh modul katalog.
  - Penyempurnaan modal detail dokumen dengan *pinned footer* dan scrollbar internal serta perbaikan dialog konfirmasi pemulihan trash.

### Diperbaiki
- **Defect D2 Premature Logout:**
  - Memperbaiki inisialisasi baseline `lastPhysicalActivityRef` pada `useActivityTracker.ts` agar diset saat proses login berhasil, mencegah perhitungan waktu idle sebelum login yang memicu logout sebelum 30 menit.
- **Defect D2 Login Loop Deadlock:**
  - Membersihkan dan menginisialisasi ulang seluruh nilai timestamp usang di `localStorage` (`madani_last_active_at` dan `madani_last_server_contact`) saat pembuatan sesi baru, melenyapkan siklus redirect loop `reason=idle_timeout`.
- **Zero Background Keep-Alive:**
  - Menegakkan syarat ketat tab aktif dan fokus (`document.visibilityState === 'visible' && document.hasFocus()`) sebelum mengirimkan sinyal keep-alive ke backend, mencegah perpanjangan sesi ilegal saat jendela peramban ditinggalkan.

---

## [1.5.0] - 2026-11-04

### Ditambahkan
- **Manifest Arsip Dokumentasi:** Pembuatan berkas manifest terpusat `docs/archive/revisions/MANIFEST.md` dengan pencatatan checksum SHA-256 untuk seluruh berkas historis.
- **Validasi Rapat Mingguan:** Penegakan aturan bisnis wajib menyertakan ringkasan notulensi (`summary`) dan minimal satu berkas bukti pendukung (*evidence* foto atau dokumen) sebelum catatan rapat dapat disimpan.
- **Koleksi Dokumentasi Inti Sistem:** Pembuatan `README.md`, `docs/SYSTEM_OVERVIEW.md`, `docs/USER_GUIDE.md`, `docs/DEVELOPER_GUIDE.md`, dan `docs/DATABASE.md` berdasarkan implementasi kode aktual.

### Diubah
- **Pembaruan Kebijakan Otorisasi (RBAC Update):** Seluruh pengguna dengan peran **Staff (role_id = 2)** kini memperoleh hak **Full CRUD** pada modul **Whats Up Madani** dan **Direktori Contact Person** tanpa pembatasan divisi asal.
- **Integritas Formulir Edit Dokumen:** Bidang pemilihan bagian/seksi pada formulir penyuntingan dokumen SOP, Program, dan Knowledge Center kini terkunci (*locked*) sesuai konteks asal guna mencegah perubahan kepemilikan struktur dokumen yang tidak disengaja.
- **Penyelarasan Mode Tinjau Whats Up Madani:** Mode tinjau (*view mode*) notulensi rapat kini murni menampilkan dokumen dan foto yang ada tanpa menampilkan tombol unggah, ganti, atau hapus yang membingungkan.
- **Konsolidasi Folder Dokumentasi:** Merestrukturisasi direktori `docs/` dengan memindahkan 55 berkas laporan mikro-langkah dan catatan gladi resik ke `docs/archive/revisions/` serta 3 berkas checkpoint transisi ke `docs/archive/checkpoints/`.

### Dihapus
- Menghapus berkas duplikat `docs/schema.sql` dan `docs/seed.sql` setelah diverifikasi 100% bitwise identik dengan sumber kebenaran di root repository.
- Menghapus folder kosong `docs/erd/`.

### Diperbaiki
- Perbaikan alur verifikasi kata sandi lama pada fitur penggantian kata sandi mandiri di halaman Pengaturan Akun (`/pengaturan`).
- Perbaikan ketahanan penanganan error (*defensive programming*) pada komponen `DocumentPreviewSection.tsx`.

---

## [1.4.0] - 2026-11-02

### Ditambahkan
- **Integrasi Tautan Google Drive / Google Docs:**
  - Penambahan kolom `source_type` (`'local'` vs `'google_drive'`) dan `external_url` pada tabel `documents`.
  - Dukungan penayangan berkas Google Docs/Drive melalui viewer tersemat (*embedded preview iframe*) di halaman detail dokumen.

---

## [1.3.0] - 2026-11-02

### Ditambahkan
- **Audit Trail & Jejak Aktivitas Dokumen:**
  - Pembuatan tabel `activity_logs` untuk mencatat riwayat mutasi dokumen, foto, rapat, dan pengguna.
  - Komponen visual `DocumentAuditTimeline` pada halaman detail dokumen.
- **Peran Super Admin (Role 3):**
  - Pengenalan peran Super Admin untuk manajemen sistem tingkat lanjut.
  - Pembuatan modul antarmuka **Kelola Sistem** (`/kelola-sistem`) mencakup manajemen pengguna, peran, divisi, kategori, dan tag.
- **Multi-Photo Attachments:**
  - Pembuatan tabel `document_photos` untuk melampirkan banyak foto evidence pada satu dokumen.
  - Galeri interaktif dan viewer pembesar (*lightbox*) di halaman detail dokumen.

---

## [1.2.0] - 2026-10-31

### Ditambahkan
- **Penghapusan Aman (Soft Delete) & Pemulihan Dokumen (Restore):**
  - Penambahan kolom `deleted_at` dan `deleted_by` pada tabel `documents`.
  - Tab **Tempat Sampah (Trash)** pada modul Kelola Sistem untuk meninjau berkas yang dihapus.
  - Fitur pemulihan dokumen (*Restoration*) sekali klik oleh Super Admin tanpa kehilangan metadata asli.

---

## [1.1.0] - 2026-10-25

### Ditambahkan
- **Modul Katalog Dokumen Bisnis:**
  - Katalog SOP & Guidelines (`/sop`), Program Inisiatif (`/program`), dan Knowledge Center (`/knowledge-center`).
  - Fitur filter dokumen berdasarkan tahun publikasi dan kategori.
- **Layanan Mikro Pencarian Cerdas (FastAPI Search Service):**
  - Ekstraksi teks berkas PDF dan DOCX.
  - Prapemrosesan teks bahasa Indonesia dengan PySastrawi (case folding, stopword removal, stemming).
  - Pembobotan TF-IDF dan pemeringkatan kemiripan Cosine Similarity.
  - Mekanisme failover transparan ke SQL database metadata search.
- **Modul Whats Up Madani & Direktori Contact Person:**
  - Pencatatan rapat mingguan dan direktori kontak lembaga mitra kerja sama.

---

## [1.0.0] - 2026-10-15

### Ditambahkan
- **Fondasi Repositori & Desain Sistem (Modul 0):**
  - Konfigurasi layout global, `TopNavbar`, `Footer`, dan `PageContainer`.
  - Definisi token desain tema Yayasan Madani Berkelanjutan (Brown `#805534`).
- **Otentikasi & Manajemen Sesi (Modul 1):**
  - Autentikasi berbasis email/username dan password terenkripsi bcrypt.
  - Penyimpanan token JWT pada cookie HTTP-only terproteksi.
  - Pelacakan sesi pengguna di tabel `sessions` dengan validasi masa aktif (*idle timeout*).
  - Halaman Dashboard shell (`/dashboard`) dan halaman akses ditolak (`/403`).

