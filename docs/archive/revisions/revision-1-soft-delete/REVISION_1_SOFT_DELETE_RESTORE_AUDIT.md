# DEEP TECHNICAL AUDIT: SOFT DELETE & RESTORE DOKUMEN
## REVISI 1 — MADANI INFOSPHERE

**Proyek:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Dokumen:** `docs/REVISION_1_SOFT_DELETE_RESTORE_AUDIT.md`  
**Waktu Audit:** 31 Oktober 2026, 13:35 WIB  
**Status Audit:** READ-ONLY (Tanpa mutasi kode, database, filesystem, dependensi, atau state Git)  
**Penelaah:** Antigravity AI — Advanced Software Engineering Specialist  

---

## 1. EXECUTIVE SUMMARY

Audit mendalam ini menyajikan telaah arsitektural dan teknis terhadap fitur **Soft Delete & Restore Dokumen** pada sistem Madani Infosphere. 

### Temuan Kritis Utama:
1. **Mekanisme Saat Ini adalah Hard Delete Destruktif:**
   Pada [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L701-L722), penghapusan dokumen saat ini secara permanen menghapus baris di tabel `documents`, menghapus relasi tag di `document_tags`, menghapus indeks TF-IDF di `document_index` melalui database foreign key cascade, dan memanggil `safeUnlink(absolutePath)` yang menjalankan `fs.promises.unlink` untuk **menghapus berkas fisik dari disk server**.
2. **Prinsip Utama Soft Delete:**
   **Berkas fisik pada filesystem (`backend/uploads/documents/YYYY/uuid.ext`) DILARANG DIHAPUS saat dokumen di-soft delete.** Berkas harus dipertahankan secara utuh di disk agar saat dokumen dipulihkan (*restore*), tautan berkas dan unduhan dapat berfungsi normal seketika tanpa risiko *broken link* atau file 404.
3. **Cakupan Dampak Luas Lintas Lapisan:**
   Soft delete bukan sekadar penambahan kolom database, melainkan berdampak pada:
   - **Database:** Skema tabel `documents` (kolom `deleted_at`, `deleted_by`, indeks performa).
   - **Backend Express:** 9 kueri pembacaan dokumen aktif, filter katalog, filter detail, filter unduhan, metrik dashboard, penghitungan dokumen per kategori, penghitungan dokumen per tag, dan penghitungan dokumen per pengguna.
   - **Search Service FastAPI:** 3 kueri utama (pencarian teks konten, pencarian metadata, dan reindex corpus) yang saat ini tidak memfilter status dokumen.
   - **Frontend Next.js:** Redaksi konfirmasi dialog pada halaman detail, pembuatan antarmuka tab "Dokumen Terhapus" pada Kelola Sistem khusus Super Admin, serta tombol aksi "Pulihkan Dokumen".

---

## 2. SCOPE DAN METODOLOGI AUDIT

### 2.1 Metodologi Pemeriksaan
Audit dilakukan secara strictly read-only dengan teknik inspeksi statis kode sumber (*static code inspection*), kueri metadata basis data MariaDB melalui klien SQL, pelacakan alur data (*dataflow tracking*), serta pemeriksaan struktur berkas di penyimpanan lokal.

### 2.2 Komponen Repositori yang Diperiksa:
1. **Basis Data MariaDB (`madani_infosphere`):** Tabel `documents`, `document_tags`, `document_index`, `categories`, `tags`, `sections`, `users`, `roles`, dan `divisions`.
2. **Backend API (Node.js/Express.js):**
   - [`backend/src/routes/document.routes.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/routes/document.routes.js)
   - [`backend/src/controllers/document.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js)
   - [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js)
   - [`backend/src/repositories/document.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js)
   - [`backend/src/repositories/dashboard.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/dashboard.repository.js)
   - [`backend/src/repositories/category.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/category.repository.js)
   - [`backend/src/repositories/tag.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/tag.repository.js)
   - [`backend/src/repositories/user.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/user.repository.js)
   - [`backend/src/middleware/upload.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/upload.js)
   - [`backend/src/services/search.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/search.service.js)
3. **Frontend Application (Next.js 16 App Router):**
   - [`frontend/app/program/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/program/dokumen/[id]/page.tsx)
   - [`frontend/app/knowledge-center/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/knowledge-center/dokumen/[id]/page.tsx)
   - [`frontend/app/sop/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/sop/dokumen/[id]/page.tsx)
   - [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx)
   - [`frontend/lib/api-client.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts)
4. **Search Service (FastAPI / Python 3.12):**
   - [`search-service/app/searcher.py`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/app/searcher.py)
   - [`search-service/app/indexer.py`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/app/indexer.py)
   - [`search-service/app/pipeline.py`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/app/pipeline.py)
5. **Filesystem Storage:** Direktori `backend/uploads/documents/2026/`.

---

## 3. CURRENT SYSTEM ARCHITECTURE

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│                             MADANI INFOSPHERE ARCHITECTURE                       │
└──────────────────────────────────────────────────────────────────────────────────┘
   │
   ├── [BROWSER CLIENT] ──► Next.js Frontend (Port 3000)
   │                           │
   │                           ▼  (Cookie-based HTTP Fetch)
   ├── [API GATEWAY]   ──► Express.js Backend (Port 4000)
   │                           │
   │         ┌─────────────────┼─────────────────────────┐
   │         │ (SQL Pool)      │ (Multer / FS)           │ (HTTP Internal JSON)
   │         ▼                 ▼                         ▼
   ├── [MARIADB 10.4]    [LOCAL FILESYSTEM]     [FASTAPI SEARCH SERVICE]
   │   (Port 3306)       `backend/uploads/`     (Port 8000)
   │   - documents       documents/YYYY/uuid    - Preprocessing (PySastrawi)
   │   - document_tags                          - Content Extraction (PyMuPDF)
   │   - document_index                         - Cosine Similarity & TF-IDF
   └───────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. AUDIT STRUKTUR DATABASE (BAGIAN A.5)

Berdasarkan inspeksi langsung menggunakan `SHOW CREATE TABLE` pada database `madani_infosphere`:

### 4.1 Tabel `documents`
- **Primary Key:** `document_id INT(11) AUTO_INCREMENT` (nilai auto_increment saat ini: 355).
- **Foreign Keys:**
  - `fk_document_mengungga_user`: `user_id` $\rightarrow$ `users(user_id) ON UPDATE CASCADE`
  - `fk_document_menghasil_sections`: `section_id` $\rightarrow$ `sections(section_id) ON UPDATE CASCADE`
  - `fk_document_mengelomp_category`: `category_id` $\rightarrow$ `categories(category_id) ON UPDATE CASCADE`
- **Indeks Saat Ini:**
  - `PRIMARY KEY (document_id)`
  - `KEY fk_document_mengungga_user (user_id)`
  - `KEY fk_document_menghasil_sections (section_id)`
  - `KEY fk_document_mengelomp_category (category_id)`
  - `KEY idx_documents_module (module)`
  - `KEY idx_documents_year (year)`
- **Kolom Status Terhapus Saat Ini:** **TIDAK ADA**. Tidak ditemukan kolom `deleted_at`, `deleted_by`, `is_deleted`, maupun status penghapusan dalam bentuk apa pun. Kolom `index_status` bertipe ENUM(`'pending'`,`'indexed'`,`'failed'`,`'no_text'`) hanya merefleksikan status indeks pencarian.

### 4.2 Tabel yang Memiliki Foreign Key ke `documents`
1. **`document_tags`:**
   - Kolom: `document_id INT(11)`, `tag_id INT(11)`
   - Primary Key: `(document_id, tag_id)`
   - Foreign Key: `fk_documenttag_document` $\rightarrow$ `documents(document_id) ON DELETE CASCADE ON UPDATE CASCADE`
2. **`document_index`:**
   - Kolom: `index_id INT(11) AUTO_INCREMENT`, `document_id INT(11)`, `term VARCHAR(255)`, `tf DECIMAL(10,6)`, `idf DECIMAL(10,6)`, `tf_idf_score DECIMAL(10,6)`
   - Primary Key: `index_id`
   - Foreign Key: `fk_documentindex_document` $\rightarrow$ `documents(document_id) ON DELETE CASCADE ON UPDATE CASCADE`

### 4.3 Analisis Perilaku Relasi & Cascade
- **Pada Hard Delete Lama:** Saat `DELETE FROM documents WHERE document_id = ?` dieksekusi, database MariaDB secara otomatis mengeksekusi `CASCADE` untuk menghapus seluruh baris di `document_tags` dan `document_index`.
- **Pada Soft Delete Baru:** Baris pada tabel `documents` **tidak dihapus**, melainkan hanya diperbarui (`UPDATE documents SET deleted_at = UTC_TIMESTAMP(), deleted_by = ?`). Oleh karena itu:
  - Database `CASCADE` **TIDAK AKAN AKTIF**.
  - Baris pada `document_tags` **tetap utuh**, sehingga metadata tag tidak hilang saat dokumen di-restore.
  - Baris pada `document_index` **tetap ada di tabel** kecuali dihapus secara sengaja oleh service backend. (Lihat analisis dampak pada Bab 7).

---

## 5. AUDIT BACKEND DOCUMENT LIFECYCLE (BAGIAN A.6)

| No | Siklus Hidup Dokumen | Endpoint & Method | Controller & Handler | Service & Repository | File Storage & Transaksi | Validasi Otorisasi |
|---|---|---|---|---|---|---|
| 1 | **Upload Dokumen** | `POST /api/documents` | `documentController.uploadDocument` | `documentService.uploadDocument` $\rightarrow$ `documentRepository.create` | Menyimpan berkas fisik ke `uploads/documents/YYYY/uuid.ext`. Transaksi DB memasukkan record dokumen dan relasi tag. | Admin, Super Admin, atau Staff divisi terkait. |
| 2 | **Penyimpanan Metadata** | (Bagian dari POST) | — | `documentRepository.create` | Menyimpan judul, deskripsi, tahun, kategori, section, uploader, dan link referensi. | — |
| 3 | **Penyimpanan Berkas Fisik** | (Bagian dari POST) | — | Multer `storage.diskStorage` di `middleware/upload.js` | Menghasilkan nama acak `UUIDv4.ext`, validasi MIME/ekstensi 25 MB. | Pre-guard `requireDocumentUploadCapability`. |
| 4 | **Pengambilan Katalog** | `GET /api/documents` | `documentController.getDocuments` | `documentService.getDocuments` $\rightarrow$ `documentRepository.findAll` | Menjalankan SQL SELECT terpaginasi dengan filter module, section, category, year, dan title/desc search. | Semua pengguna terautentikasi (Staff, Admin, Super Admin). |
| 5 | **Detail Dokumen** | `GET /api/documents/:id` | `documentController.getDocumentById` | `documentService.getDocumentById` $\rightarrow$ `documentRepository.findById` | Mengambil 1 baris dokumen beserta relasi tags dan uploader. | Semua pengguna terautentikasi. |
| 6 | **Edit Metadata** | `PATCH /api/documents/:id` | `documentController.updateDocument` | `documentService.updateDocument` $\rightarrow$ `documentRepository.update` & `setTags` | Transaksi DB memperbarui metadata dan mengganti daftar tag. Tidak mengubah file fisik. | Admin/Super Admin (universal); Staff (hanya jika pemilik dokumen di divisinya). |
| 7 | **Penggantian Berkas** | *Tidak Didukung* | — | — | Saat ini sistem tidak mendukung penggantian berkas dokumen yang sudah ada. | — |
| 8 | **Unduh Berkas** | `GET /api/documents/:id/download` | `documentController.downloadDocument` | `documentService.getDocumentForDownload` $\rightarrow$ `res.sendFile` | Membaca berkas fisik dari `file_path`, mengirimkan header attachment dengan nama asli dokumen. | Semua pengguna terautentikasi. |
| 9 | **Delete Dokumen (Aktual)** | `DELETE /api/documents/:id` | `documentController.deleteDocument` | `documentService.deleteDocument` $\rightarrow$ `documentRepository.deleteById` | **Destruktif:** Transaksi DB menghapus tag dan menghapus record dokumen. | Hanya Admin dan Super Admin. |
| 10 | **Penghapusan Berkas Fisik** | (Bagian dari DELETE) | — | `safeUnlink(absolutePath)` | **Destruktif:** Memanggil `fs.promises.unlink` untuk menghapus file fisik di disk. | Admin dan Super Admin. |

---

## 6. AUDIT FRONTEND DOCUMENT LIFECYCLE (BAGIAN A.7)

### 6.1 Antarmuka Penghapusan
- **Komponen Halaman:**
  - Program: [`frontend/app/program/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/program/dokumen/[id]/page.tsx#L432-L447)
  - Knowledge Center: [`frontend/app/knowledge-center/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/knowledge-center/dokumen/[id]/page.tsx#L440-L455)
  - SOP & Guidelines: [`frontend/app/sop/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/sop/dokumen/[id]/page.tsx#L460-L475)
- **Tombol Hapus:** Ditampilkan secara kondisional menggunakan guard `isAdminEquivalent(user)` (hanya terlihat oleh Admin `role_id: 1` dan Super Admin `role_id: 3`). Pengguna Staff tidak melihat tombol hapus.
- **Dialog Konfirmasi:** Menggunakan shared component [`ConfirmDialog.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/ConfirmDialog.tsx) dengan teks konfirmasi:  
  `"Apakah Anda yakin ingin menghapus dokumen '...'? Berkas dokumen dan seluruh informasi terkait akan dihapus secara permanen dari sistem."`
- **Penanganan Pasca-Hapus:**  
  Setelah `documentApi.deleteDocument(id)` sukses, antarmuka melakukan pengalihan halaman via `router.push('/<module>?section=<section_id>&deleted=true')`. Halaman katalog menampilkan banner sukses penghapusan berdasarkan query parameter `deleted=true`.
- **Ketiadaan Area Dokumen Terhapus Saat Ini:**  
  Pada halaman [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx), tab yang tersedia saat ini hanya:
  1. Kategori Dokumen
  2. Tag Dokumen
  3. Manajemen Akun  
  **Belum ada tab "Dokumen Terhapus" / "Trash" sama sekali.**

---

## 7. AUDIT IMPACT PADA SEARCH SERVICE (BAGIAN B.9)

### 7.1 Analisis Alur Pencarian FastAPI (`search-service/app/searcher.py`)
Saat pengguna mencari dokumen, FastAPI mengeksekusi tiga langkah SQL:
1. **Content Candidates:**  
   `SELECT DISTINCT di.document_id FROM document_index di JOIN documents d ON di.document_id = d.document_id WHERE di.term IN (...)`
2. **Metadata Candidates:**  
   `SELECT DISTINCT d.document_id FROM documents d LEFT JOIN document_tags dt ON d.document_id = dt.document_id LEFT JOIN tags t ON dt.tag_id = t.tag_id WHERE (...)`
3. **Docs Fetch:**  
   `SELECT d.document_id, d.title, ... FROM documents d WHERE d.document_id IN (...)`

> [!CAUTION]
> **TEMUAN KRITIS PADA SEARCH SERVICE:**  
> Ketiga kueri SQL di atas saat ini **HANYA MEMFILTER `d.module`, `d.section_id`, `d.category_id`, dan `d.year`**. 
> Jika sebuah dokumen di-soft delete di tabel `documents` (misalnya diberi nilai `deleted_at`), dokumen tersebut **AKAN TETAP MUNCUL DI HASIL PENCARIAN GLOBAL MAUPUN MODUL** karena Search Service tidak memeriksa kolom `deleted_at`!

### 7.2 Analisis Perhitungan IDF (`search-service/app/indexer.py`)
Di baris 26 [`indexer.py`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/app/indexer.py#L25-L31):
`SELECT COUNT(DISTINCT document_id) AS total FROM documents WHERE index_status = 'indexed' AND document_id != %s`
Jika dokumen yang di-soft delete tetap berstatus `index_status = 'indexed'` dan tidak difilter dengan `deleted_at IS NULL`, maka jumlah total korpus ($N$) akan mencakup dokumen terhapus, sehingga mendistorsi bobot IDF seluruh istilah dalam sistem.

### 7.3 Rekomendasi Arsitektural untuk Search Service:
Penerapan pendekatan pertahanan berlapis (*Defense-in-Depth*):
1. **Saat Dokumen Di-Soft Delete:**
   Backend Express segera memanggil endpoint microservice `DELETE /api/index/{document_id}`. Fungsi ini menghapus entri indeks dokumen dari `document_index` dan mengubah `index_status` menjadi `'no_text'` atau `'pending'`, sehingga dokumen tidak lagi membebani indeks dan tidak mendistorsi IDF.
2. **Kueri SQL Searcher Diperketat:**
   Menambahkan klausa `AND d.deleted_at IS NULL` pada seluruh kueri kandidat di [`searcher.py`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/app/searcher.py#L125-L137) dan [`pipeline.py`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/app/pipeline.py#L251).
3. **Saat Dokumen Di-Restore:**
   Backend Express secara otomatis memanggil endpoint microservice `POST /api/index/{document_id}` untuk mengekstrak ulang teks dari berkas fisik di disk dan membangun kembali vektor TF-IDF dokumen ke `document_index`.

---

## 8. AUDIT FILE STORAGE & FILESYSTEM (BAGIAN B.10)

### 8.1 Mekanisme Penyimpanan Berkas Saat Ini
- **Direktori Root:** Ditentukan oleh `env.upload.dir` (default: `./uploads` atau `backend/uploads`).
- **Subdirektori:** `documents/{YYYY}/` (tahun berbasis UTC).
- **Format Penamaan File di Disk:** `${crypto.randomUUID()}${ext}` (contoh aktual di repositori: `documents/2026/43aec1ef-1349-415e-9822-a5c186b8207e.pdf`).
- **Penyimpanan di Database:** Kolom `documents.file_path` menyimpan path relatif dari root upload, sedangkan kolom `documents.file_name` menyimpan nama asli yang diunggah pengguna (contoh: `Proposal Tugas Akhir.pdf`).

### 8.2 Analisis Risiko File Storage pada Soft Delete

| Potensi Risiko | Tingkat Risiko | Kondisi Aktual & Mitigasi |
|---|:---:|---|
| **1. Kehilangan Berkas saat Soft Delete** | **CRITICAL** | **Tindakan mitigasi wajib:** Menghapus panggilan `safeUnlink(absolutePath)` pada operasi soft delete. Berkas fisik harus tetap dipertahankan di lokasinya di disk. |
| **2. Berkas Tertimpa saat Restore** | **ZERO RISK** | Karena penamaan file menggunakan UUID v4 acak dan path file tidak pernah berubah selama siklus hidup dokumen, berkas fisik di disk tidak akan pernah tertimpa oleh operasi restore atau upload baru. |
| **3. Akses Berkas Terhapus via URL Langsung** | **ZERO RISK** | Berkas di `backend/uploads/` **tidak diekspos secara statis (static hosting)** oleh Express. Satu-satunya cara mengunduh berkas adalah melalui route API `GET /api/documents/:id/download`. Dengan menambahkan pemeriksaan `deleted_at IS NULL` pada service download, berkas terhapus secara otomatis tidak dapat diakses publik. |
| **4. Restore Menghasilkan Record Tanpa Berkas (File Missing)** | **MEDIUM** | Jika seorang sysadmin atau proses manual di server menghapus file fisik di disk saat dokumen berstatus soft-deleted, operasi restore berisiko mengembalikan metadata yang tidak memiliki file fisik. **Mitigasi:** Service restore wajib memverifikasi keberadaan fisik file via `fs.promises.access(absolutePath)` sebelum mengubah status di database. Jika file hilang, tolak restore dengan error `409 CONFLICT` / `404 NOT_FOUND`. |
| **5. File Orphaned Akibat Gagal Transaksi** | **LOW** | Terjadi hanya saat upload baru gagal (sudah ditangani oleh cleanup Multer). Pada alur soft delete dan restore, tidak ada file baru yang ditulis, sehingga risiko file yatim piatu adalah nol. |

---

## 9. INVENTARISASI SEMUA KUERI DOKUMEN (BAGIAN B.8)

Berikut adalah daftar seluruh kueri database pada backend yang mengakses tabel `documents` dan wajib ditinjau untuk pengecualian dokumen terhapus:

| No | Lokasi File & Fungsi | Jenis Operasi | Kueri SQL Aktual | Dampak Jika Tanpa Filter `deleted_at IS NULL` | Rekomendasi Modifikasi Kueri |
|---|---|:---:|---|---|---|
| 1 | [`document.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L108-L113)<br>`findAll` (Count) | Katalog Aktif | `SELECT COUNT(*) AS total FROM documents d ${whereClause}` | Dokumen terhapus akan terhitung di pagination katalog aktif. | Tambahkan `d.deleted_at IS NULL` ke dalam klausul default `conditions`. |
| 2 | [`document.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L123-L150)<br>`findAll` (Data) | Katalog Aktif | `SELECT d.*, s.section_name, ... FROM documents d ... ${whereClause}` | Dokumen terhapus akan tampil di tabel/kartu katalog Program, SOP, dan KC. | Tambahkan `d.deleted_at IS NULL` ke dalam klausul default `conditions`. |
| 3 | [`document.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L198-L227)<br>`findById` | Detail & Unduh | `SELECT d.* ... FROM documents d WHERE d.document_id = ?` | Detail dan unduh dokumen terhapus tetap dapat diakses jika ID diketahui. | Tambahkan parameter opsi `{ includeDeleted = false }` atau pisahkan `findActiveById`. |
| 4 | [`document.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L398-L426)<br>`findRecentDocuments` | Dashboard Widget | `SELECT d.* ... FROM documents d ... ORDER BY d.created_at DESC LIMIT ?` | Dokumen terhapus akan muncul di widget "Dokumen Terbaru" Dashboard. | Tambahkan `WHERE d.deleted_at IS NULL`. |
| 5 | [`dashboard.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/dashboard.repository.js#L26-L28)<br>`getStats` | Metrik Dashboard | `SELECT COUNT(*) AS total FROM documents WHERE module = '...'` | Metrik kartu dokumen Program, KC, dan SOP di Dashboard menghitung dokumen terhapus. | Tambahkan `WHERE module = '...' AND deleted_at IS NULL`. |
| 6 | [`category.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/category.repository.js#L23-L25)<br>`findAll` & `findById` | Kelola Kategori | `LEFT JOIN documents d ON c.category_id = d.category_id ... COUNT(d.document_id)` | Jumlah dokumen pada daftar kategori di Kelola Sistem menghitung dokumen terhapus. | Ubah join: `LEFT JOIN documents d ON c.category_id = d.category_id AND d.deleted_at IS NULL`. |
| 7 | [`category.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/category.repository.js#L88-L90)<br>`countDocumentsByCategoryId` | Guard Hapus Kategori | `SELECT COUNT(*) AS count FROM documents WHERE category_id = ?` | Kategori tidak dapat dihapus jika pernah digunakan oleh dokumen terhapus. | (Lihat Keputusan D-04: Tetap hitung semua atau hanya dokumen aktif). |
| 8 | [`tag.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/tag.repository.js#L22-L24)<br>`findAll` & `findById` | Kelola Tag | `LEFT JOIN document_tags dt ON t.tag_id = dt.tag_id ... COUNT(dt.document_id)` | Tag menghitung dokumen terhapus. | Join ke `documents`: `LEFT JOIN documents d ON dt.document_id = d.document_id AND d.deleted_at IS NULL`. |
| 9 | [`user.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/user.repository.js#L113-L114)<br>`findAllWithCounts` | Kelola Akun | `LEFT JOIN documents doc ON u.user_id = doc.user_id ... COUNT(doc.document_id)` | Statistik unggahan pengguna di Kelola Sistem menghitung dokumen terhapus. | Ubah join: `LEFT JOIN documents doc ON u.user_id = doc.user_id AND doc.deleted_at IS NULL`. |
| 10 | [`document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L842-L850)<br>`searchDocuments` (Fallback) | SQL Fallback Search | `documentRepository.findAll({ search: query, ... })` | Pencarian fallback SQL menampilkan dokumen terhapus jika `findAll` bocor. | Otomatis aman jika `findAll` memfilter `deleted_at IS NULL`. |

---

## 10. AUTHORIZATION & MATRIKS HAK AKSES (BAGIAN C.11)

Berdasarkan hirarki tiga peran yang telah diuji pada Tahap 1:
- **Staff (Role ID 2):** Dibatasi divisi dan kepemilikan.
- **Admin (Role ID 1):** Kewenangan operasional penuh lintas modul dokumen.
- **Super Admin (Role ID 3):** Seluruh kewenangan Admin + akses eksklusif ke Kelola Sistem.

### Matriks Hak Akses Terhadap Siklus Hidup Soft Delete & Restore:

| Aksi / Kemampuan | Staff (`role_id: 2`) | Admin (`role_id: 1`) | Super Admin (`role_id: 3`) | Status Otorisasi & Alasan |
|---|:---:|:---:|:---:|---|
| **Soft Delete Dokumen** | ❌ Ditolak (403) | ✅ Diizinkan | ✅ Diizinkan | Mengikuti kesetaraan operasional Admin & Super Admin. Staff dilarang menghapus dokumen apapun. |
| **Melihat Daftar Dokumen Terhapus** | ❌ Ditolak (403) | ❌ Ditolak (403) | ✅ Diizinkan | Dibatasi eksklusif pada halaman Kelola Sistem untuk Super Admin. |
| **Melihat Detail Dokumen Terhapus** | ❌ Ditolak (404/403) | ❌ Ditolak (404/403) | ✅ Diizinkan | Dokumen terhapus berstatus non-aktif bagi publik dan Admin harian. |
| **Restore Dokumen Terhapus** | ❌ Ditolak (403) | ❌ Ditolak (403)* | ✅ Diizinkan | Merupakan tindakan recovery administratif sistem yang ditempatkan di Kelola Sistem (*lihat Keputusan D-01*). |
| **Unduh Berkas Dokumen Terhapus** | ❌ Ditolak (404) | ❌ Ditolak (404) | ✅ Diizinkan (Audit) | Super Admin dapat memverifikasi isi berkas sebelum memutuskan memulihkan atau membuang. |
| **Permanent Delete (Hapus Permanen)** | ❌ Ditolak (403) | ❌ Ditolak (403) | ✅ Diizinkan* | Jika diterapkan di masa depan, hanya Super Admin yang boleh mengeksekusi purge fisik berkas. |

---

## 11. BUSINESS RULES & PENDING DECISIONS (BAGIAN C.12)

Sebelum implementasi kode dimulai, terdapat 6 keputusan bisnis dan teknis yang membutuhkan persetujuan operator:

### [NEEDS DECISION] D-01: Batasan Aktor Pemulihan Dokumen (Restore)
- **Masalah:** Siapa yang memiliki kewenangan memulihkan dokumen terhapus?
- **Opsi A (Rekomendasi):** **Hanya Super Admin (`role_id = 3`)**.  
  *Alasan:* Sesuai PRD §1.3 dan Review Revisi, seluruh pemulihan sistem dan audit dipusatkan pada Super Admin di menu Kelola Sistem. Admin operasional hanya berwenang menghapus (soft delete).
- **Opsi B:** Admin (`role_id = 1`) dan Super Admin (`role_id = 3`).  
  *Dampak:* Jika Admin diizinkan me-restore, menu/tombol restore harus dibuka di halaman publik katalog modul atau dibuatkan halaman terpisah untuk Admin.

### [NEEDS DECISION] D-02: Lokasi Antarmuka Dokumen Terhapus di Frontend
- **Masalah:** Di mana daftar dokumen terhapus ditampilkan?
- **Opsi A (Rekomendasi):** **Tab baru "Dokumen Terhapus" pada halaman `/kelola-sistem`**.  
  *Alasan:* Kelola Sistem sudah dilindungi secara ketat khusus Super Admin (`allowedRoles={[ROLE_ID.SUPER_ADMIN]}`). Ini menjaga kebersihan antarmuka katalog modul utama (Program, SOP, KC) agar tidak tercampur dengan item sampah.
- **Opsi B:** Tombol toggle/filter "Tampilkan Dokumen Terhapus" pada katalog masing-masing modul.  
  *Dampak:* Memperumit state management katalog dan membuka risiko kebocoran visual ke pengguna non-Super Admin.

### [NEEDS DECISION] D-03: Integritas Relasi Tag Dokumen saat Soft Delete
- **Masalah:** Apakah relasi di tabel `document_tags` tetap dipertahankan atau dihapus saat soft delete?
- **Opsi A (Rekomendasi):** **Pertahankan relasi di `document_tags`**.  
  *Alasan:* Menghapus relasi tag pada saat soft delete akan menyebabkan dokumen kehilangan seluruh kata kunci tag-nya saat dipulihkan. Dengan mempertahankan relasi, saat dokumen di-restore, seluruh tag langsung aktif kembali tanpa data loss.
- **Opsi B:** Hapus relasi tag dan simpan cadangan tag dalam kolom JSON.  
  *Dampak:* Kompleksitas skema dan query yang tidak perlu.

### [NEEDS DECISION] D-04: Penghapusan Kategori & Tag yang Memiliki Dokumen Terhapus
- **Masalah:** Apakah Admin/Super Admin boleh menghapus master Kategori atau Tag jika kategori/tag tersebut hanya digunakan oleh dokumen yang berstatus *soft-deleted*?
- **Opsi A (Rekomendasi):** **Blokir penghapusan kategori & tag jika masih dirujuk oleh dokumen (baik aktif maupun soft-deleted)**.  
  *Alasan:* Jika kategori ID 5 dihapus dari database, lalu dokumen terhapus yang merujuk kategori ID 5 di-restore, maka kueri restore akan menghasilkan pelanggaran integritas foreign key `fk_document_mengelomp_category`.
- **Opsi B:** Izinkan penghapusan, dan saat restore paksa pengguna memilih kategori baru.  
  *Dampak:* Menuntut form interaktif kompleks saat proses restore.

### [NEEDS DECISION] D-05: Masa Retensi dan Fitur Hapus Permanen (Permanent Purge)
- **Masalah:** Apakah dokumen terhapus memiliki batas kedaluwarsa (retensi)?
- **Opsi A (Rekomendasi Audit):** **Retensi tanpa batas waktu (Infinity Retention)** untuk fase revisi ini, disertai tombol aksi **"Hapus Permanen"** manual yang hanya dapat diakses Super Admin di tab Dokumen Terhapus.  
  *Alasan:* Menghindari penghapusan otomatis tanpa pengawasan di lingkungan yayasan, serta memberikan kontrol penuh kepada Super Admin untuk membersihkan ruang disk bila diperlukan.
- **Opsi B:** Auto-purge otomatis setelah 30 hari via cron/scheduled task.  
  *Dampak:* Memerlukan background daemon/scheduler tambahan.

> [!NOTE]
> **ADDENDUM KEPUTUSAN FINAL D-05 (Disetujui 31 Oktober 2026):**  
> Operator proyek telah menetapkan keputusan final untuk D-05 sebagai berikut:
> 1. Dokumen yang dihapus melalui Soft Delete masuk ke Trash.
> 2. Dokumen di Trash dipertahankan selama **90 hari sebagai masa retensi** (Super Admin dapat melakukan Restore kapan saja).
> 3. Setelah melewati 90 hari, dokumen berstatus *eligible for permanent deletion*.
> 4. **Permanent Delete tidak termasuk ruang lingkup Revisi 1**.
> 5. **Tidak ada penghapusan otomatis atau scheduled purge pada Revisi 1**.
> 6. Mekanisme Permanent Delete akan dirancang dan diimplementasikan pada revisi terpisah.
> 7. Selama fitur Permanent Delete belum tersedia, file fisik dan metadata dokumen tetap dipertahankan penuh. Dilarang mengklaim bahwa dokumen akan otomatis terhapus setelah 90 hari.

### [NEEDS DECISION] D-06: Penanganan Search Index saat Dokumen di-Restore
- **Masalah:** Bagaimana mengembalikan dokumen ke sistem pencarian saat di-restore?
- **Opsi A (Rekomendasi):** **Auto-Reindex Transaksional**: Service restore Express memanggil `searchService.indexDocument(documentId)` secara asinkron segera setelah status database dipulihkan. Dokumen akan langsung diekstraksi ulang dan terindeks dalam hitungan detik.

---

## 12. DATABASE DESIGN ALTERNATIVES (BAGIAN D.13)

### Perbandingan Tiga Alternatif Desain Skema:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        PERBANDINGAN DESAIN DATABASE SOFT DELETE                        │
├──────────────────────┬────────────────────────────┬────────────────────────────────────┤
│ Alternatif           │ Kelebihan                  │ Kekurangan                         │
├──────────────────────┼────────────────────────────┼────────────────────────────────────┤
│ Opsi 1 (Rekomendasi) │ • Standar industri SQL     │ • Seluruh kueri pembacaan wajib    │
│ Tambah kolom         │ • Foreign key tetap utuh   │   menambahkan filter               │
│ `deleted_at` dan     │ • Restore sangat cepat     │   `deleted_at IS NULL`             │
│ `deleted_by` pada    │   (hanya UPDATE 1 baris)   │                                    │
│ tabel `documents`    │ • Riwayat audit uploader   │                                    │
│                      │   dan penghapus tersimpan  │                                    │
├──────────────────────┼────────────────────────────┼────────────────────────────────────┤
│ Opsi 2               │ • Kueri filter sederhana   │ • Kehilangan informasi waktu       │
│ Tambah kolom         │   (`status = 'active'`)    │   penghapusan yang presisi         │
│ `status` ENUM        │                            │ • Kurang informatif untuk audit    │
├──────────────────────┼────────────────────────────┼────────────────────────────────────┤
│ Opsi 3               │ • Tabel `documents` utama  │ • Sangat rumit                     │
│ Tabel terpisah       │   hanya memuat data aktif  │ • Foreign key ke tags, categories, │
│ `deleted_documents`  │ • Kueri aktif tidak perlu  │   dan users harus di-bypass        │
│                      │   filter tambahan          │ • Berisiko ID collision saat       │
│                      │                            │   restore jika ada auto_increment  │
└──────────────────────┴────────────────────────────┴────────────────────────────────────┘
```

### Rekomendasi Desain Konseptual Final (Opsi 1):
Tambahkan dua kolom baru dan satu indeks performa pada tabel `documents`:
```sql
ALTER TABLE documents
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL AFTER updated_at,
  ADD COLUMN deleted_by INT(11) NULL DEFAULT NULL AFTER deleted_at,
  ADD CONSTRAINT fk_documents_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD INDEX idx_documents_deleted_at (deleted_at);
```
- **`deleted_at`:** Bernilai `NULL` untuk dokumen aktif. Berisi timestamp UTC saat dokumen di-soft delete.
- **`deleted_by`:** Menyimpan `user_id` aktor yang melakukan penghapusan. Menggunakan `ON DELETE SET NULL` agar jika akun penghapus dihapus, catatan waktu penghapusan dokumen tidak hilang.
- **`idx_documents_deleted_at`:** Indeks B-Tree krusial agar filtering `WHERE deleted_at IS NULL` pada ratusan dokumen tetap berada pada kompleksitas $O(\log n)$ tanpa melakukan *full-table scan*.

---

## 13. TRANSACTION & CONCURRENCY ANALYSIS (BAGIAN D.14)

### 13.1 Alur Transaksi Soft Delete
```mermaid
sequenceDiagram
    autonumber
    actor Admin as Admin / Super Admin
    participant Route as document.routes.js
    participant Service as document.service.js
    participant DB as MariaDB Pool (Transaction)
    participant Search as FastAPI Search Service

    Admin->>Route: DELETE /api/documents/:id
    Route->>Service: deleteDocument({ documentId, user })
    Service->>DB: BEGIN TRANSACTION
    Service->>DB: SELECT * FROM documents WHERE document_id = ? FOR UPDATE
    Note over Service,DB: Kunci baris dengan FOR UPDATE mencegah race condition update bersamaan
    Service->>DB: UPDATE documents SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE document_id = ?
    Service->>DB: COMMIT
    Note over Service: Berkas fisik di disk TIDAK DIHAPUS
    Service->>Search: DELETE /api/index/:id (Hapus index TF-IDF)
    Service-->>Route: 200 OK {"data": {"message": "Dokumen berhasil dipindahkan ke tempat sampah."}}
```

### 13.2 Alur Transaksi Restore
```mermaid
sequenceDiagram
    autonumber
    actor SuperAdmin as Super Admin
    participant Route as document.routes.js
    participant Service as document.service.js
    participant FS as Local Filesystem
    participant DB as MariaDB Pool (Transaction)
    participant Search as FastAPI Search Service

    SuperAdmin->>Route: POST /api/documents/:id/restore
    Route->>Service: restoreDocument({ documentId, user })
    Service->>DB: BEGIN TRANSACTION
    Service->>DB: SELECT * FROM documents WHERE document_id = ? FOR UPDATE
    Note over Service,DB: Pastikan dokumen ada dan berstatus deleted_at IS NOT NULL
    Service->>FS: fs.promises.access(absolutePath)
    alt Berkas Fisik Hilang di Disk
        Service->>DB: ROLLBACK
        Service-->>Route: 409 CONFLICT ("Berkas fisik dokumen tidak ditemukan di server.")
    else Berkas Fisik Terverifikasi Ada
        Service->>DB: UPDATE documents SET deleted_at = NULL, deleted_by = NULL WHERE document_id = ?
        Service->>DB: COMMIT
        Service->>Search: POST /api/index/:id (Re-index TF-IDF)
        Service-->>Route: 200 OK {"data": {"message": "Dokumen berhasil dipulihkan."}}
    end
```

### 13.3 Potensi Race Condition & Mitigasi
1. **Konkurensi Soft Delete vs Edit Dokumen:**
   Jika Admin A melakukan soft delete saat Admin B sedang menekan simpan pada form edit dokumen, penggunaan `SELECT ... FOR UPDATE` pada awal transaksi `updateDocument` dan penambahan validasi `if (doc.deleted_at !== null) throw AppError('NOT_FOUND')` menjamin transaksi edit akan dibatalkan dengan aman tanpa menimpa data yang sedang dihapus.
2. **Konkurensi Ganda Restore:**
   Jika dua Super Admin secara bersamaan mengklik tombol "Pulihkan", baris yang dikunci dengan `FOR UPDATE` akan memastikan aktor kedua mendeteksi bahwa `doc.deleted_at === null` dan mengembalikan respons `400 VALIDATION_ERROR` (*"Dokumen sudah dalam kondisi aktif."*).

---

## 14. RISK REGISTER (BAGIAN B/D)

| Risk ID | Deskripsi Risiko | Keparahan | Kemungkinan | Dampak pada Sistem | Rencana Mitigasi Pencegahan |
|:---:|---|:---:|:---:|---|---|
| **RSK-01** | Berkas fisik terhapus oleh kode lama `safeUnlink` | **CRITICAL** | **TINGGI** | Dokumen yang di-restore mengalami broken link (file hilang permanen). | Hapus pemanggilan `safeUnlink` pada handler soft delete. Buat unit test khusus yang memastikan berkas fisik tetap ada pasca soft delete. |
| **RSK-02** | Kebocoran dokumen terhapus di Search Service | **HIGH** | **TINGGI** | Pengguna Staff dapat menemukan dokumen sensitif yang sudah dihapus via pencarian. | Hapus entri dari `document_index` saat soft delete dan tambahkan klausul `AND d.deleted_at IS NULL` pada seluruh query `searcher.py`. |
| **RSK-03** | Inkonsistensi metrik Dashboard | **MEDIUM** | **SEDANG** | Jumlah dokumen Program/SOP/KC di Dashboard tidak cocok dengan kenyataan di katalog. | Tambahkan `AND deleted_at IS NULL` pada seluruh query agregasi di `dashboard.repository.js`. |
| **RSK-04** | Pelanggaran Foreign Key saat Restore (Kategori Terhapus) | **HIGH** | **RENDAH** | Dokumen gagal di-restore karena master kategori dokumen sudah dihapus oleh Admin. | Terapkan Keputusan D-04: blokir penghapusan kategori/tag jika masih terikat pada dokumen soft-deleted. |
| **RSK-05** | Akses Download Dokumen Terhapus via URL Langsung | **HIGH** | **SEDANG** | Pengguna yang mengetahui URL `/api/documents/:id/download` tetap bisa mengunduh file terhapus. | Tambahkan pengecekan `if (doc.deleted_at !== null) throw new AppError('NOT_FOUND', 404)` pada `getDocumentForDownload`. |
| **RSK-06** | Kehilangan metadata tag saat Restore | **HIGH** | **TINGGI** | Dokumen hasil pemulihan tidak memiliki tag lagi. | Hapus pemanggilan `documentRepository.setTags(documentId, [], conn)` pada proses penghapusan soft delete. |
| **RSK-07** | Penumpukan sampah disk tak terbatas | **LOW** | **SEDANG** | Ruang penyimpanan server penuh oleh dokumen terhapus berukuran besar. | Sediakan aksi "Hapus Permanen" khusus Super Admin yang secara eksplisit menghapus baris DB dan menjalankan `unlink` file fisik. |

---

## 15. RANCANGAN SKENARIO PENGUJIAN (BAGIAN E.15)

Rancangan pengujian berikut disusun untuk memvalidasi fitur Soft Delete & Restore secara komprehensif saat tahap implementasi nanti (tanpa dieksekusi saat audit ini):

### 15.1 Skenario Soft Delete

| Test ID | Skenario Uji | Prekondisi | Langkah Pengujian | Hasil yang Diharapkan | Prioritas |
|:---:|---|---|---|---|:---:|
| **SOFT-01** | Soft delete dokumen aktif oleh Admin | Dokumen ID $X$ aktif (`deleted_at IS NULL`), berkas fisik ada di disk. | Admin memanggil `DELETE /api/documents/:id`. | HTTP 200. Kolom `deleted_at` terisi timestamp UTC, `deleted_by` terisi user_id Admin. Berkas fisik di disk **tetap ada**. | **P0** |
| **SOFT-02** | Soft delete dokumen aktif oleh Super Admin | Dokumen ID $X$ aktif. | Super Admin memanggil `DELETE /api/documents/:id`. | HTTP 200. Berhasil soft delete. | **P0** |
| **SOFT-03** | Penolakan soft delete oleh Staff | Pengguna login berstatus Staff (`role_id: 2`). | Staff memanggil `DELETE /api/documents/:id`. | HTTP 403 `FORBIDDEN`. Data di DB tidak berubah. | **P0** |
| **SOFT-04** | Pengecualian dari katalog aktif | Dokumen ID $X$ baru saja di-soft delete. | Panggil `GET /api/documents?module=program`. | Dokumen ID $X$ **tidak muncul** dalam daftar respons JSON dan tidak dihitung pada `total_items`. | **P0** |
| **SOFT-05** | Penolakan akses detail dokumen terhapus | Dokumen ID $X$ berstatus soft-deleted. | Pengguna memanggil `GET /api/documents/:id`. | HTTP 404 `NOT_FOUND`. | **P0** |
| **SOFT-06** | Penolakan unduh berkas dokumen terhapus | Dokumen ID $X$ berstatus soft-deleted. | Pengguna memanggil `GET /api/documents/:id/download`. | HTTP 404 `NOT_FOUND`. Berkas tidak terunduh. | **P0** |
| **SOFT-07** | Pengecualian dari hasil pencarian teks | Dokumen ID $X$ berstatus soft-deleted. | Jalankan pencarian kata kunci dokumen tersebut di `GET /api/documents/search`. | Dokumen ID $X$ **tidak muncul** dalam hasil pencarian konten maupun metadata. | **P0** |
| **SOFT-08** | Preservasi relasi tag di basis data | Dokumen ID $X$ memiliki 3 tag di `document_tags`. | Lakukan soft delete pada dokumen ID $X$. | Kueri `SELECT * FROM document_tags WHERE document_id = X` tetap menghasilkan 3 baris tag utuh. | **P0** |

### 15.2 Skenario Restore

| Test ID | Skenario Uji | Prekondisi | Langkah Pengujian | Hasil yang Diharapkan | Prioritas |
|:---:|---|---|---|---|:---:|
| **REST-01** | Restore dokumen oleh Super Admin | Dokumen ID $X$ berstatus `deleted_at IS NOT NULL`. Berkas fisik terverifikasi di disk. | Super Admin memanggil `POST /api/documents/:id/restore`. | HTTP 200. Kolom `deleted_at` dan `deleted_by` kembali `NULL`. Pesan sukses diterima. | **P0** |
| **REST-02** | Penolakan restore oleh Staff | Dokumen ID $X$ berstatus terhapus. | Staff memanggil `POST /api/documents/:id/restore`. | HTTP 403 `FORBIDDEN`. Status dokumen tidak berubah. | **P0** |
| **REST-03** | Penolakan restore oleh Admin biasa | Dokumen ID $X$ berstatus terhapus (jika D-01 = Opsi A). | Admin memanggil `POST /api/documents/:id/restore`. | HTTP 403 `FORBIDDEN`. | **P0** |
| **REST-04** | Kemunculan kembali di katalog aktif | Dokumen ID $X$ berhasil di-restore. | Panggil `GET /api/documents?module=program`. | Dokumen ID $X$ **muncul kembali** pada katalog aktif beserta metadata dan tag lengkap. | **P0** |
| **REST-05** | Pemulihan akses unduh berkas | Dokumen ID $X$ berhasil di-restore. | Panggil `GET /api/documents/:id/download`. | HTTP 200. Berkas terunduh secara normal dengan nama asli. | **P0** |
| **REST-06** | Pengindeksan ulang otomatis ke Search Service | Dokumen ID $X$ berhasil di-restore. | Cek tabel `document_index` dan jalankan pencarian kueri. | Dokumen ID $X$ kembali berstatus `'indexed'` dan dapat ditemukan melalui pencarian TF-IDF. | **P0** |
| **REST-07** | Penanganan file fisik hilang saat restore | Dokumen ID $X$ berstatus terhapus, namun berkas fisik di disk sengaja disimulasikan hilang. | Super Admin memanggil `POST /api/documents/:id/restore`. | Transaksi dibatalkan (ROLLBACK). Menghasilkan HTTP 409/404 ramah pengguna tanpa merusak integritas database. | **P1** |
| **REST-08** | Penolakan restore dokumen yang sudah aktif | Dokumen ID $X$ aktif (`deleted_at IS NULL`). | Super Admin memanggil `POST /api/documents/:id/restore`. | HTTP 400 `VALIDATION_ERROR` (*"Dokumen sudah dalam kondisi aktif"*). | **P1** |

### 15.3 Skenario Regresi

| Test ID | Skenario Uji | Lingkup | Hasil yang Diharapkan | Prioritas |
|:---:|---|---|---|:---:|
| **REGR-01** | Unggah Dokumen Baru Program/SOP/KC | Modul Dokumen | Dokumen baru tersimpan dengan `deleted_at = NULL` dan terindeks normal. | **P0** |
| **REGR-02** | Pembaruan Metadata Dokumen Aktif | Modul Dokumen | Form edit dokumen aktif berfungsi normal tanpa memengaruhi status soft delete. | **P0** |
| **REGR-03** | Otorisasi Matriks Divisi Staff | Keamanan RBAC | Staff tetap hanya dapat mengunggah dan mengedit pada seksi divisi miliknya. | **P0** |
| **REGR-04** | Keakuratan Angka Metrik Dashboard | Dashboard | Metrik kartu dokumen Dashboard menampilkan angka dokumen aktif yang presisi. | **P0** |

---

## 16. RECOMMENDED IMPLEMENTATION PLAN (BAGIAN F.16)

Implementasi fitur Soft Delete & Restore Dokumen direkomendasikan untuk dieksekusi secara bertahap melalui 6 fase terstruktur:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   URUTAN IMPLEMENTASI SOFT DELETE & RESTORE            │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 1: Persetujuan Keputusan Bisnis (D-01 s/d D-06)                 │
│          Operator mengonfirmasi batasan hak akses dan perilaku sistem. │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 2: Migrasi Skema Database MariaDB                                │
│          Membuat dan menerapkan script migrasi SQL:                    │
│          - Kolom `deleted_at`, `deleted_by`, FK, dan indeks B-Tree.    │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 3: Pembaruan Backend Repository & Service                        │
│          - Modifikasi `document.service.js`: hapus unlink, ubah delete │
│            menjadi UPDATE `deleted_at`.                                │
│          - Tambah method `restoreDocument` dan `getTrashDocuments`.    │
│          - Pasang filter `deleted_at IS NULL` pada 9 kueri aktif.      │
│          - Pertahankan relasi di `document_tags`.                      │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 4: Sinkronisasi Search Service (FastAPI)                         │
│          - Tambah filter `d.deleted_at IS NULL` di `searcher.py`.      │
│          - Panggil `deleteDocumentIndex` saat soft delete.             │
│          - Panggil `indexDocument` saat restore.                       │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 5: Penambahan Endpoint API & Routing                             │
│          - `GET /api/documents/trash` (Super Admin).                   │
│          - `POST /api/documents/:id/restore` (Super Admin).            │
│          - Pasang guard `requireRole(ROLE_ID.SUPER_ADMIN)`.            │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 6: Pengembangan Frontend (UI) & Integrasi                        │
│          - Sesuaikan dialog konfirmasi pada detail dokumen.            │
│          - Buat tab "Dokumen Terhapus" pada `/kelola-sistem`.          │
│          - Tambahkan tombol "Pulihkan" dengan modal konfirmasi.        │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 7: Pengujian Terintegrasi & Verifikasi Regresi                   │
│          - Eksekusi skenario SOFT, REST, dan REGR.                     │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 17. KRITERIA PENERIMAAN (ACCEPTANCE CRITERIA)

| ID Kriteria | Deskripsi Kriteria Keberhasilan |
|---|---|
| **AC-SD.1** | Menghapus dokumen oleh Admin atau Super Admin mengubah `documents.deleted_at` menjadi waktu UTC saat ini dan `documents.deleted_by` menjadi ID pengguna pelaku. |
| **AC-SD.2** | Berkas fisik dokumen pada `backend/uploads/documents/YYYY/` tetap utuh dan ukurannya tidak berubah pasca soft delete. |
| **AC-SD.3** | Dokumen yang telah di-soft delete tidak muncul pada katalog `/program`, `/knowledge-center`, `/sop`, dan tidak muncul pada widget Dashboard. |
| **AC-SD.4** | Mengakses detail atau unduhan dokumen terhapus mengembalikan respons HTTP 404 `NOT_FOUND` bagi pengguna biasa. |
| **AC-SD.5** | Pencarian teks dan metadata pada Search Service tidak menyertakan dokumen yang berstatus soft-deleted. |
| **AC-SD.6** | Super Admin dapat melihat daftar dokumen terhapus beserta informasi waktu penghapusan dan nama penghapus pada tab "Dokumen Terhapus" di `/kelola-sistem`. |
| **AC-SD.7** | Menekan tombol "Pulihkan Dokumen" oleh Super Admin mengembalikan nilai `deleted_at` dan `deleted_by` menjadi `NULL`, serta memicu pengindeksan ulang otomatis ke Search Service. |
| **AC-SD.8** | Dokumen yang dipulihkan kembali dapat dibuka, diunduh berkas fisiknya secara lancar, dan muncul kembali pada pencarian global. |
| **AC-SD.9** | Pengguna Staff dilarang keras melakukan soft delete, melihat daftar sampah, maupun memulihkan dokumen (HTTP 403 `FORBIDDEN`). |
| **AC-SD.10** | Jika berkas fisik dokumen tidak sengaja hilang di disk, operasi restore menolak proses dengan aman dan membatalkan transaksi database. |

---

## 18. KESIMPULAN AKHIR AUDIT

Audit teknis membuktikan bahwa arsitektur Madani Infosphere **sangat siap dan kompatibel** untuk menerima fitur Soft Delete & Restore. Karena penamaan berkas fisik di disk sudah menggunakan UUID v4 acak, risiko penimpaan file (*file overwrite*) saat restore adalah **nol**.

Kunci keberhasilan implementasi terletak pada **disiplin filtering di level repository SQL backend dan Search Service FastAPI**, serta **penghapusan total pemanggilan `safeUnlink` pada alur penghapusan**.

Sistem saat ini berada dalam kondisi aman dan siap untuk melanjutkan ke tahap penetapan keputusan bisnis dan penyusunan skrip migrasi.

