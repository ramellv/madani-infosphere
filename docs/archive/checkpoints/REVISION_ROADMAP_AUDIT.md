# COMPREHENSIVE REVISION ROADMAP AUDIT
## MADANI INFOSPHERE — ENTERPRISE CONTENT MANAGEMENT SYSTEM

**Proyek:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Dokumen:** `docs/REVISION_ROADMAP_AUDIT.md`  
**Waktu Audit:** 30 Oktober 2026, 22:45 WIB  
**Status Audit:** READ-ONLY (Tanpa mutasi kode, skema, database, dependensi, atau state Git)

---

## 1. PENDAHULUAN DAN METODOLOGI AUDIT

Audit roadmap revisi ini bertujuan untuk memetakan seluruh kebutuhan pengembangan lanjutan (*revision requirements*), memvalidasi status implementasi aktualnya di seluruh lapisan arsitektur (*Frontend Next.js, Backend Express, Search Service FastAPI, MariaDB, dan Filesystem Storage*), mengidentifikasi celah teknis (*gap analysis*), mengurai potensi konflik dan dependensi antarfitur, serta menyusun urutan tahapan kerja (*implementation roadmap*) yang logis, aman, dan tidak tumpang tindih.

### Sumber Kebenaran yang Diperiksa:
1. `docs/prd-v0.2.md` (Spesifikasi Produk Resmi)
2. `docs/keputusan-teknis.md` (Arsitektur & Keputusan Desain Data Model)
3. `docs/modules/module-2-document-management.md` (Spesifikasi Teknis Modul 2)
4. `docs/testing/module-3-manual-test-report.md` (Laporan Pengujian Modul 3)
5. `schema.sql` dan `seed.sql` (Skema dan Data Awal)
6. Riwayat Commit Git pada branch `feat/modul-10-auto-description`
7. Seluruh basis kode aktual di direktori `backend/`, `frontend/`, dan `search-service/`.

---

## 2. INVENTARISASI KEBUTUHAN REVISI (TUGAS B1)

Berdasarkan penelusuran menyeluruh pada workspace dan riwayat diskusi revisi, kebutuhan dikelompokkan ke dalam 3 kategori formal:

### Kategori 1: Kebutuhan Eksplisit Terverifikasi (8 Fitur Final Review)

| ID Kebutuhan | Nama Kebutuhan / Fitur | Deskripsi Ringkas | Sumber Kebutuhan | Masalah yang Diselesaikan | Prioritas Dokumen | Dependensi Utama |
|:---:|---|---|---|---|:---:|---|
| **REQ-01** | Pengelolaan Tiga Role (Staff, Admin, Super Admin) | Pemisahan kewenangan: Staff (divisi), Admin (operasional dokumen/kontak lintas modul), Super Admin (Kelola Sistem & kontrol user). | Review Revisi & PRD §1.3 | Hak istimewa sistem tidak boleh dipegang oleh Admin operasional harian. | **P0 (Must)** | Skema `roles`, auth middleware. |
| **REQ-02** | Activity Log (Log Aktivitas) | Pencatatan audit trail *append-only* atas tindakan krusial (dokumen, role, user, kategori, tag) khusus Super Admin di Kelola Sistem. | Review Revisi Bagian 3.G | Tidak ada riwayat akuntabilitas siapa yang mengunggah, mengubah, atau menghapus data penting. | **P1 (Should)** | REQ-01, database `activity_logs`. |
| **REQ-03** | Restore Dokumen Terhapus | Mekanisme *soft delete* (`deleted_at`, `deleted_by`) dan pemulihan dokumen oleh Super Admin. | Review Revisi Bagian 3.H | Penghapusan saat ini bersifat *hard delete* permanen; dokumen hilang tidak dapat dikembalikan. | **P1 (Should)** | REQ-01, REQ-02, skema `documents`. |
| **REQ-04** | Integrasi Google Docs sebagai Sumber Dokumen | Pilihan sumber dokumen: unggah berkas fisik lokal atau tautan link Google Docs/Drive lintas modul Program, SOP, KC. | Review Revisi Bagian 3.D | Banyak dokumen kerja yayasan berformat Google Docs kolaboratif tanpa berkas fisik. | **P2 (Could)** | Form dokumen, detail dokumen, skema `documents`. |
| **REQ-05** | Lampiran Foto pada Dokumen | Kemampuan melampirkan beberapa foto pendukung pada dokumen (di luar thumbnail/cover). | Review Revisi Bagian 3.F | Kebutuhan dokumentasi kegiatan lapangan yang menyertai laporan atau proposal. | **P2 (Could)** | Upload middleware, tabel `document_photos`. |
| **REQ-06** | Preview Dokumen In-App | Penampil dokumen langsung di browser (PDF inline iframe, gambar) dengan fallback unduhan. | Review Revisi Bagian 3.E | Pengguna harus mengunduh file terlebih dahulu hanya untuk membaca isi dokumen. | **P1 (Should)** | File streaming endpoint, MIME type handling. |
| **REQ-07** | Session Idle Timeout 30 Menit | Penonaktifan sesi otomatis setelah 30 menit tidak ada aktivitas request API pengguna. | Review Revisi Bagian 3.C | Keamanan terminal/browser yang ditinggalkan staf di kantor agar tidak dibajak. | **P0 (Must)** | Skema `sessions.last_activity_at`, JWT `sid`. |
| **REQ-08** | Perubahan Password Mandiri | Pengguna login dapat mengganti kata sandi sendiri dari menu Pengaturan dengan pencabutan seluruh sesi. | Review Revisi Bagian 3.B | Pengguna tidak dapat mandiri mengamankan akunnya jika kata sandi terkompromi. | **P0 (Must)** | REQ-07, endpoint `/api/account/password`. |

---

### Kategori 2: Penelusuran "Dua Kebutuhan Lain dari Daftar Awal"

> [!IMPORTANT]
> **TEMUAN FAKTUAL:**  
> Di seluruh repositori proyek (`docs/`, `schema.sql`, file konfigurasi, kode program, maupun riwayat git), **TIDAK DITEMUKAN DOKUMEN YANG MENYEBUTKAN SECARA EKSPLISIT DAFTAR 10 KEBUTUHAN REVISI**. 
> Sesuai instruksi audit ("*Jika sumber kebutuhan tidak ditemukan, nyatakan secara eksplisit. Jangan mengarang dua kebutuhan yang belum diketahui.*"), kami menyatakan secara resmi bahwa dua kebutuhan tambahan dari "daftar awal" tersebut **BELUM TERVERIFIKASI SUMBER RESMINYA (UNVERIFIED / NOT FOUND)**.

Namun demikian, penelusuran menemukan dua fitur lanjutan yang sudah pernah diinisiasi pada basis kode dan PRD tetapi berada di luar 8 fitur utama di atas:
1. **Fitur Pengayaan Dokumen — Modul 10 (Generate Deskripsi Otomatis):** Telah diimplementasikan sebagian pada branch `feat/modul-10-auto-description` untuk ekstraksi ringkasan otomatis menggunakan NLP/ekstraktor.
2. **Fitur PRD §7.1 (Mobile Responsiveness / Kalender Madani):** Dinyatakan sebagai *Future Improvement* pada PRD v0.2 butir Q-07 dan Q-09.

---

## 3. AUDIT IMPLEMENTASI AKTUAL (TUGAS B2)

Setiap kebutuhan diperiksa secara menyeluruh dari lapisan Frontend, Backend, Database, Otorisasi, hingga Integrasi Eksternal:

| ID Kebutuhan | Nama Fitur | Status Implementasi | Status Verifikasi | Ringkasan Bukti Audit Kode |
|:---:|---|:---:|:---:|---|
| **REQ-01** | Pengelolaan Tiga Role (Staff, Admin, Super Admin) | **Implemented** | **Partially Verified** | • DB: Role ID 3 & constraint `uq_roles_role_name` aktif di `madani_infosphere`.<br>• Backend: `requireRole.js`, `roles.js`, `permissions.js`, `user.service.js` lengkap.<br>• Frontend: `roles.ts`, `AvatarMenu.tsx`, `ProtectedRoute.tsx` lengkap.<br>• Gap: Runtime verification RBAC (Gelombang 3) belum dieksekusi. |
| **REQ-02** | Activity Log (Log Aktivitas) | **Not Implemented** | **Verified Absent** | • DB: Tidak ada tabel `activity_logs` di `schema.sql` maupun database aktif.<br>• Backend: Tidak ada `activity.controller.js`, `activity.service.js`, maupun hook pencatatan log pada mutasi dokumen/user/kategori.<br>• Frontend: Tab Log Aktivitas belum ada di `/kelola-sistem`. |
| **REQ-03** | Restore Dokumen Terhapus | **Not Implemented** | **Verified Absent** | • DB: Kolom `deleted_at` dan `deleted_by` belum ada pada tabel `documents`.<br>• Backend: `document.service.js` masih menjalankan *hard delete* (`DELETE FROM documents WHERE document_id = ?`) dan langsung menghapus berkas fisik di filesystem.<br>• Frontend: Belum ada antarmuka "Dokumen Terhapus" atau tombol restore. |
| **REQ-04** | Integrasi Google Docs | **Not Implemented** | **Verified Absent** | • DB: Kolom `source_type` dan `external_url` belum ada pada tabel `documents`.<br>• Backend: `document.validation.js` mewajibkan file upload fisik via Multer.<br>• Frontend: `DocumentFormModal.tsx` hanya memiliki dropzone file fisik, tanpa opsi switch ke URL Google Docs. |
| **REQ-05** | Lampiran Foto pada Dokumen | **Partially Implemented** | **Partially Verified** | • Catatan: Fitur foto sudah ada khusus untuk Weekly Meeting (`meeting_photos`).<br>• Untuk Modul Dokumen (Program/SOP/KC): **Belum Ada**. Tidak ada tabel `document_photos`, upload dokumen hanya menerima berkas tunggal (`upload.single('file')`). |
| **REQ-06** | Preview Dokumen In-App | **Partially Implemented** | **Needs Verification** | • Backend: Memiliki endpoint `GET /api/documents/:id/download` dengan header `Content-Disposition: attachment`. Belum ada endpoint khusus streaming inline dengan header `Content-Disposition: inline`.<br>• Frontend: Tombol pada detail dokumen hanya "Unduh Berkas", belum ada in-app viewer modal / iframe viewer. |
| **REQ-07** | Session Idle Timeout 30 Menit | **Implemented** | **Partially Verified** | • DB: Kolom `sessions.last_activity_at` aktif di database.<br>• Backend: Kueri SQL mengecek `TIMESTAMPDIFF(MINUTE, last_activity_at, UTC_TIMESTAMP()) >= 30` di `session.repository.js` dan update atomik saat request authenticated.<br>• Gap: Runtime testing lompatan waktu (Gelombang 4) belum dieksekusi. |
| **REQ-08** | Perubahan Password Mandiri | **Implemented** | **Partially Verified** | • Backend: Endpoint `PUT /api/account/password` lengkap dengan validasi bcrypt dan transaksi pencabutan seluruh sesi.<br>• Frontend: Halaman `/pengaturan` memiliki form interaktif lengkap.<br>• Gap: Runtime testing pengujian riil (Gelombang 4) belum dieksekusi. |

---

## 4. ANALISIS GAP MENDALAM (TUGAS B3)

### 4.1 REQ-02: Activity Log (Log Aktivitas)
- **Kondisi Saat Ini:** Sistem belum mencatat riwayat perubahan data sama sekali. Jika Admin atau Super Admin mengubah kategori, menghapus dokumen, atau mengganti role staf, tidak ada jejak audit yang tersimpan.
- **Kebutuhan Seharusnya:** Super Admin dapat membuka tab "Log Aktivitas" pada halaman `/kelola-sistem` untuk melihat tabel log terpaginasi dengan filter modul, tindakan, dan rentang tanggal.
- **Komponen yang Perlu Diubah:**
  - *Database:* Pembuatan tabel baru `activity_logs (log_id, user_id, action, entity_type, entity_id, description, details_json, ip_address, created_at)`.
  - *Backend:* Service helper `activityLogService.logAction(...)`, integrasi panggilan log pada service dokumen, user, kategori, dan tag; controller & routes `GET /api/activity-logs`.
  - *Frontend:* Komponen tabel log di `frontend/app/kelola-sistem/page.tsx` dengan filter dan detail modal.
- **Risiko Jika Tidak Diperbaiki:** Insiden kehilangan data atau perubahan otorisasi tidak dapat diinvestigasi (*zero auditability*).

### 4.2 REQ-03: Restore Dokumen Terhapus
- **Kondisi Saat Ini:** Penghapusan dokumen di `backend/src/services/document.service.js` menjalankan kueri SQL `DELETE FROM documents` yang secara kaskade menghapus tag di `document_tags` dan indeks pencarian di `document_index`, serta memanggil `fs.promises.unlink` untuk menghapus berkas fisik di disk server secara permanen.
- **Kebutuhan Seharusnya:** Dokumen yang dihapus masuk ke penampungan tersembunyi (*soft delete*). Dokumen tidak lagi muncul di katalog publik maupun hasil pencarian, tetapi berkas fisik di disk tetap dipertahankan dan record di DB diberi penanda `deleted_at`. Super Admin dapat meninjau daftar dokumen terhapus dan melakukan *restore* kapan saja.
- **Komponen yang Perlu Diubah:**
  - *Database:* Menambahkan kolom `deleted_at DATETIME NULL` dan `deleted_by INT UNSIGNED NULL` pada tabel `documents`, serta indeks `idx_documents_deleted_at`.
  - *Backend:* Mengubah `deleteDocument` menjadi pembaruan status `deleted_at = UTC_TIMESTAMP()`, menonaktifkan indeks pencarian tanpa menghapus file fisik; menambahkan endpoint `GET /api/documents/trash` dan `POST /api/documents/:id/restore` khusus Super Admin; menyesuaikan seluruh kueri katalog dan pencarian dengan klausa `WHERE deleted_at IS NULL`.
  - *Frontend:* Tab "Dokumen Terhapus" pada Kelola Sistem dengan tombol aksi "Pulihkan Dokumen".
- **Risiko Jika Tidak Diperbaiki:** Kesalahan penghapusan dokumen penting program/yayasan oleh Admin bersifat fatal dan tidak dapat dikembalikan tanpa restore total seluruh database dari backup SQL.

### 4.3 REQ-04: Integrasi Google Docs
- **Kondisi Saat Ini:** Seluruh dokumen wajib memiliki berkas biner fisik (`file_name`, `file_type`, `file_size`, `file_path`). Form unggah menolak submit tanpa file fisik.
- **Kebutuhan Seharusnya:** Pengguna dapat memilih tipe sumber dokumen (*Radio tab: File Lokal vs Google Docs*). Jika memilih Google Docs, pengguna menginput URL Google Docs/Drive valid. Berkas fisik tidak diwajibkan.
- **Komponen yang Perlu Diubah:**
  - *Database:* Menambahkan `source_type ENUM('file', 'google_docs') NOT NULL DEFAULT 'file'` dan `external_url VARCHAR(500) NULL` pada tabel `documents`; melonggarkan `file_path`, `file_type`, dan `file_size` menjadi `NULL` jika `source_type = 'google_docs'`.
  - *Backend:* Menyesuaikan Zod validation di `document.validation.js`, percabangan di `document.service.js` (tidak memproses Multer jika tipe Google Docs), penanganan indeks teks (isi teks Google Docs tidak dapat diekstrak oleh microservice Python lokal, sehingga diindeks berdasarkan metadata judul, kategori, dan deskripsi saja).
  - *Frontend:* Form modal dokumen `DocumentFormModal.tsx` dengan tab pemilihan sumber dokumen, validasi tautan URL, dan tampilan ikon Google Docs di katalog dan detail dokumen.
- **Risiko Jika Tidak Diperbaiki:** Kebiasaan kerja staf yayasan yang banyak menggunakan Google Docs tidak terakomodasi di sistem ECM.

### 4.4 REQ-05: Lampiran Foto pada Dokumen
- **Kondisi Saat Ini:** Tabel `documents` hanya memuat satu file dokumen utama. Walaupun modul Weekly Meeting sudah mendukung multi-foto via tabel `meeting_photos`, modul Program, SOP, dan KC belum memilikinya.
- **Kebutuhan Seharusnya:** Saat mengunggah atau mengedit dokumen laporan/program, staf dapat melampirkan 1 sampai 5 foto dokumentasi lapangan (JPG/PNG). Foto dapat dilihat dalam galeri/lightbox pada halaman detail dokumen.
- **Komponen yang Perlu Diubah:**
  - *Database:* Pembuatan tabel baru `document_photos (photo_id, document_id, file_name, file_path, file_size, caption, created_at)`.
  - *Backend:* Multer middleware multi-file `upload.fields([{ name: 'file', maxCount: 1 }, { name: 'photos', maxCount: 5 }])`, endpoint unduh foto, dan integrasi cascade soft delete.
  - *Frontend:* Komponen multi-photo uploader pada form dokumen dan thumbnail gallery / photo viewer modal pada detail dokumen.
- **Risiko Jika Tidak Diperbaiki:** Dokumentasi visual kegiatan yayasan terpisah dari dokumen laporan resminya.

### 4.5 REQ-06: Preview Dokumen In-App
- **Kondisi Saat Ini:** Endpoint [`backend/src/controllers/document.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js) hanya menyediakan `downloadDocument` dengan header `res.setHeader('Content-Disposition', `attachment; filename="${encodedName}"`)` yang memaksa browser langsung menyimpan berkas ke folder Download lokal komputer.
- **Kebutuhan Seharusnya:** Pada halaman detail dokumen (`/program/dokumen/[id]`, `/sop/dokumen/[id]`, `/knowledge-center/dokumen/[id]`), terdapat panel atau modal pratinjau (*preview*) in-app:
  - Berkas PDF: ditampilkan langsung di dalam browser menggunakan `<iframe>` native viewer atau PDF.js.
  - Gambar/Foto: ditampilkan via lightbox/image tag.
  - Berkas Office (.docx, .xlsx, .pptx): ditampilkan via Google Docs Viewer embed atau fallback ke tombol unduh jika tidak dapat dirender langsung.
- **Komponen yang Perlu Diubah:**
  - *Backend:* Endpoint streaming `GET /api/documents/:id/preview` dengan header `Content-Disposition: inline` dan verifikasi hak otorisasi baca.
  - *Frontend:* Komponen `DocumentPreviewModal.tsx` atau embedded viewer frame pada halaman detail dokumen.
- **Risiko Jika Tidak Diperbaiki:** Penurunan efisiensi kerja pengguna karena harus mengunduh file berkali-kali untuk sekadar melihat sekilas isi dokumen.

---

## 5. PENYUSUNAN PRIORITAS ROADMAP (TUGAS B4)

Prioritas disusun berdasarkan dependensi teknis, integritas keamanan, risiko perubahan skema database, dan dampak pengguna:

```mermaid
flowchart TD
    P0["P0: Security & Baseline Stabilization<br>(Selesaikan Verifikasi Runtime Tahap 1)"] --> P1A["P1A: Data Protection Foundation<br>(Soft Delete & Restore Dokumen)"]
    P0 --> P1B["P1B: System Accountability<br>(Activity Log & Audit Trail)"]
    P1A --> P2A["P2A: Document Access Extension<br>(Preview Dokumen In-App)"]
    P1B --> P2B["P2B: Source & Attachment Extension<br>(Google Docs & Lampiran Foto)"]
    P2A --> P3["P3: Final Polish & System Hardening<br>(Regression Test, UX Refinement, Thesis Finalization)"]
    P2B --> P3
```

| Tingkat Prioritas | Kode Fitur | Nama Pekerjaan | Alasan Penetapan Prioritas |
|:---:|:---:|---|---|
| **P0 (Kritis / Fundamental)** | **REQ-01, REQ-07, REQ-08** | **Penyelesaian Verifikasi Runtime Tahap 1H (Gelombang 2, 3, 4)** | Merupakan fondasi keamanan seluruh sistem. Fitur sudah diimplementasikan dan skema database sudah diubah. Harus diverifikasi tuntas sebelum menambah fitur baru agar tidak terjadi regresi tersembunyi. |
| **P1 (Tinggi / Perlindungan Data)** | **REQ-03** | **Soft Delete & Restore Dokumen** | Mencegah kehilangan data permanen di database dan filesystem server. Merupakan prasyarat sebelum mengelola volume dokumen yang lebih besar. |
| **P1 (Tinggi / Akuntabilitas)** | **REQ-02** | **Activity Log pada Kelola Sistem** | Dibutuhkan untuk mencatat audit trail atas aksi penghapusan, pemulihan, dan mutasi akun/role. Bergantung erat pada kesiapan REQ-01 dan REQ-03. |
| **P2 (Menengah / Kegunaan)** | **REQ-06** | **Preview Dokumen In-App** | Meningkatkan usability secara signifikan. Tidak memerlukan perubahan skema database (hanya penambahan endpoint inline streaming dan UI iframe). |
| **P2 (Menengah / Fleksibilitas)** | **REQ-04** | **Integrasi Google Docs** | Memerlukan migrasi skema tabel `documents`. Sangat berguna bagi alur kerja kolaboratif yayasan. |
| **P2 (Menengah / Ekstensi)** | **REQ-05** | **Lampiran Foto pada Dokumen** | Memerlukan tabel baru `document_photos` dan penanganan multi-part uploads. Lebih kompleks dari sisi filesystem. |
| **P3 (Penyempurnaan)** | **Modul 10 / UI Polish** | **Auto-Description & Refinement** | Fitur pelengkap skripsi yang dapat dikerjakan setelah seluruh alur dokumen dan keamanan stabil. |

---

## 6. ANALISIS DEPENDENSI DAN POTENSI KONFLIK (TUGAS B5)

### 6.1 User & Role Management dengan Activity Log
- **Keterkaitan:** Setiap entri `activity_logs` mencatat `user_id` pelaku dan `role_id` saat tindakan dilakukan.
- **Potensi Konflik:** Jika seorang pengguna dihapus dari tabel `users`, log audit tidak boleh hilang (*audit log must be immutable*). Foreign key `activity_logs.user_id` wajib menggunakan `ON DELETE SET NULL` atau disimpan sebagai metadata terpisah agar riwayat audit tidak terhapus saat akun dibersihkan.

### 6.2 Restore Dokumen dengan Penyimpanan File Fisik
- **Keterkaitan:** Restore dokumen mengembalikan metadata dokumen ke katalog aktif.
- **Potensi Konflik Kritis:** Pada implementasi saat ini, saat dokumen dihapus, file fisik di folder `backend/uploads/documents/` **langsung dihapus permanen oleh fungsi `fs.promises.unlink`**. Jika berkas fisik sudah terhapus, maka operasi "Restore" dari database akan menghasilkan *broken link* (file 404 saat diunduh).
- **Keputusan Arsitektur:** Pada implementasi Soft Delete nanti, berkas fisik **DILARANG DIHAPUS DARI FILESYSTEM** saat `deleted_at` diisi. File hanya boleh dipindahkan ke folder sampah (`uploads/trash/`) atau dibiarkan di tempat dengan akses unduh publik diblokir oleh guard backend.

### 6.3 Restore Dokumen dengan Layanan Pencarian (Search Service)
- **Keterkaitan:** Dokumen yang berstatus `deleted_at IS NOT NULL` tidak boleh muncul dalam hasil pencarian global maupun modul.
- **Potensi Konflik:** Jika kueri pencarian SQL pada search service tidak memfilter `deleted_at IS NULL`, dokumen yang sedang di tempat sampah akan tetap muncul pada perankingan TF-IDF.
- **Solusi:** Kueri pembacaan koleksi teks di search service wajib menyertakan filter `WHERE d.deleted_at IS NULL`. Saat dokumen di-restore, endpoint reindex dipanggil untuk mengaktifkan kembali vektor dokumen.

### 6.4 Google Docs dengan Penyimpanan Berkas & Preview
- **Keterkaitan:** Dokumen Google Docs tidak memiliki berkas lokal di folder `backend/uploads/`.
- **Potensi Konflik:**
  - Microservice Python (PyMuPDF dan python-docx) akan melempar galat jika mencoba membuka URL web sebagai file lokal. Oleh karena itu, dokumen Google Docs **tidak diekstrak isi teksnya secara biner**, melainkan hanya diindeks berbasis metadata (judul, deskripsi, kategori, tag).
  - Preview dokumen Google Docs tidak menggunakan endpoint streaming backend lokal, melainkan disematkan langsung via URL embed Google Docs iframe (`https://docs.google.com/.../preview`).

### 6.5 Lampiran Foto dengan Struktur File Storage
- **Keterkaitan:** Foto pendukung dokumen disimpan di disk dan terhubung ke `document_id`.
- **Potensi Konflik:** Jika dokumen di-soft delete, seluruh relasi foto pada tabel `document_photos` harus ikut terlindungi dari penghapusan permanen.

---

## 7. REKOMENDASI TAHAPAN IMPLEMENTASI / SPRINT (TUGAS B6)

Untuk meminimalkan risiko regresi, pekerjaan dibagi ke dalam 4 Sprint vertikal yang terurut:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        ROADMAP SPRINT IMPLEMENTASI                     │
├────────────────────────────────────────────────────────────────────────┤
│ SPRINT 1: Finalisasi Pengujian Runtime Tahap 1 (Tanpa Perubahan Kode) │
│           • Eksekusi AUTH-06, AUTH-07, AUTH-08 (Gelombang 2)           │
│           • Eksekusi ROLE-01 s/d ROLE-12 (Gelombang 3)                 │
│           • Eksekusi SESS-01 s/d SESS-07 & PASS-01..05 (Gelombang 4)   │
├────────────────────────────────────────────────────────────────────────┤
│ SPRINT 2: Proteksi Dokumen & Akuntabilitas Sistem                      │
│           • Migrasi Skema: soft delete pada `documents`                │
│           • Migrasi Skema: tabel baru `activity_logs`                  │
│           • Backend: Service soft delete, restore, dan audit logger    │
│           • Frontend: Tab Dokumen Terhapus & Activity Log (Super Admin)│
├────────────────────────────────────────────────────────────────────────┤
│ SPRINT 3: Perluasan Sumber Dokumen & Aksesibilitas Baca                │
│           • Migrasi Skema: `source_type` & `external_url`              │
│           • Backend: Endpoint inline streaming `GET /documents/:id/prv`│
│           • Frontend: Switch Google Docs link pada form upload         │
│           • Frontend: In-app modal viewer (PDF & Google Docs embed)    │
├────────────────────────────────────────────────────────────────────────┤
│ SPRINT 4: Dokumentasi Visual Kegiatan & Pengujian Menyeluruh           │
│           • Migrasi Skema: tabel `document_photos`                     │
│           • Backend: Multi-photo Multer handler & photo gallery API    │
│           • Frontend: Multi-photo uploader & detail gallery lightbox   │
│           • Regression Testing & Laporan Akhir Skripsi                 │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 8. KESIMPULAN AUDIT ROADMAP

1. **Fondasi Tahap 1 Berada di Posisi Matang:** Tiga peran pengguna, pengikatan sesi server, dan proteksi akun Super Admin telah aktif di database dan backend.
2. **Tidak Ada Tumpang Tindih Fitur:** Seluruh 8 kebutuhan revisi memiliki batasan teknis yang jelas. Implementasi Soft Delete dan Activity Log menjadi kunci sebelum memperluas fungsionalitas ke Google Docs dan Lampiran Foto.
3. **Pemberhentian Operasional (Stop Condition):** Seluruh audit telah selesai dilakukan secara *read-only*. Tidak ada kode yang diubah, dan sistem siap menunggu persetujuan operator untuk eksekusi langkah selanjutnya.

