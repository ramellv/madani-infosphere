# REVISION 3 — GOOGLE DOCS INTEGRATION READINESS AUDIT
## Audit Awal Kesiapan Repositori Madani Infosphere untuk Integrasi Google Docs

**Tanggal Audit:** 1 November 2026  
**Status Audit:** READ-ONLY READINESS AUDIT  
**Target Modul:** Revision 3 — Integrasi Google Docs sebagai Sumber Dokumen (REQ-04)  
**Lingkungan Repositori:**  
- **Frontend:** Next.js 16 (App Router, Tailwind CSS 4, React 19)
- **Backend:** Express.js 5 (CommonJS, MySQL2, Multer)
- **Search Service:** FastAPI (Python, PyMuPDF, python-docx, PySastrawi)
- **Database:** MariaDB / MySQL (`madani_infosphere` & test databases)

---

## 1. Executive Summary

Audit kesiapan teknis ini dilakukan secara *read-only* untuk mengevaluasi arsitektur sistem Madani Infosphere terhadap rencana penambahan **Revision 3: Google Docs Integration**.

Berdasarkan penelusuran artefak kebutuhan, repositori saat ini mengelola seluruh dokumen (`documents`) secara monolitik menggunakan penyimpanan berkas fisik lokal (*local disk storage*) di `backend/uploads/documents/YYYY/` dengan kewajiban unggah file biner (PDF, DOCX, CSV, XLSX, PPTX) berukuran maksimal 25 MB melalui Multer. Dokumen kebutuhan `docs/REVISION_ROADMAP_AUDIT.md` (bagian 4.3 REQ-04) mendokumentasikan kebutuhan operasional staf yayasan yang banyak menggunakan **Google Docs kolaboratif** tanpa berkas fisik.

Audit ini menyimpulkan bahwa integrasi Google Docs **sangat layak diimplementasikan** dengan pendekatan **Sumber Dokumen Berbasis Tautan Eksternal (External Link / Embed Model)** tanpa memerlukan dependensi library Google Cloud yang rumit, namun membutuhkan penyesuaian terkoordinasi pada:
1. Skema basis data tabel `documents` (penambahan penanda tipe sumber dan kolom URL eksternal).
2. Validasi backend dan *search indexing pipeline* (penanganan dokumen non-fisik).
3. Komponen antarmuka pengguna (pemilihan tab sumber dokumen pada form dan tombol aksi pada detail dokumen).

---

## 2. Existing Implementation

Pemeriksaan kode program pada frontend dan backend menunjukkan fakta aktual berikut:

### A. Fakta Repositori (Observed Facts)
1. **Tidak Ada Implementasi Google Docs Saat Ini:**  
   Pencarian string `google`, `docs.google`, maupun `drive` di seluruh basis kode `backend/src/` dan `frontend/` tidak menemukan logika integrasi Google Docs atau Google Drive apapun. Satu-satunya referensi kata `google` di repositori adalah pemanggilan font `next/font/google` pada `frontend/app/layout.tsx`.
2. **Kondisi Kolom Tautan yang Ada (`references_link`):**  
   Tabel `documents` memiliki kolom `references_link VARCHAR(255) NULL`. Namun, kolom ini secara semantik dan implementatif hanya berfungsi sebagai *rujukan artikel/publikasi online sekunder* yang bersifat opsional. Form unggah tetap mewajibkan berkas fisik utama meskipun `references_link` diisi.
3. **Ketergantungan Mutlak pada Berkas Fisik:**  
   - Middleware `backend/src/middleware/upload.js` mengonfigurasi Multer untuk mengekstrak `uploadSingle('file')`.
   - Service `backend/src/services/document.service.js` (baris 237-241) memeriksa keberadaan berkas:  
     ```javascript
     if (!file) {
       throw new AppError('VALIDATION_ERROR', 400, 'Berkas dokumen wajib diunggah.');
     }
     ```
   - Komponen frontend `DocumentFormModal.tsx` dan `DocumentForm.tsx` hanya menyediakan *dropzone/file picker* berkas fisik biner tanpa opsi peralihan ke input URL Google Docs.

---

## 3. Existing Document Architecture

Arsitektur pengelolaan dokumen Madani Infosphere saat ini dirancang dengan alur berikut:

```
[ Klien / Form Dokumen ]
       │  (multipart/form-data: file biner + metadata)
       ▼
[ Express Router: document.routes.js ]
       │  1. requireDocumentUploadCapability (Cek Role & Divisi)
       │  2. uploadMiddleware (Multer diskStorage -> backend/uploads/documents/YYYY/)
       ▼
[ Document Service: document.service.js ]
       │  Validasi metadata & izin divisi
       ▼
[ Database MySQL: documents & document_tags ]
       │  Simpan metadata (file_path, file_name, file_type, file_size, index_status)
       ▼
[ Search Service: FastAPI pipeline.py ]
       │  Baca file_path dari filesystem lokal -> Ekstrak teks (PyMuPDF/docx) -> TF-IDF
       ▼
[ File Download: GET /api/documents/:id/download ]
          Streaming file lokal via res.sendFile()
```

### Karakteristik Arsitektur Dokumen Eksisting:
1. **Skema Tabel `documents`:**
   - Kolom berkas berstatus `NOT NULL`: `file_path VARCHAR(500) NOT NULL`, `file_name VARCHAR(255) NOT NULL`, `file_type VARCHAR(100) NOT NULL`, `file_size INT UNSIGNED NOT NULL`.
   - `file_path` menyimpan path relatif di disk server, misal `documents/2026/c3a0...uuid.pdf`.
2. **Mekanisme Download:**
   - Endpoint `GET /api/documents/:id/download` membaca `file_path`, memeriksa keberadaan file secara fisik di filesystem (`fs.promises.access`), memeriksa batas keamanan upload directory (*anti path traversal*), dan mengalirkan file dengan header `Content-Disposition: attachment`.
3. **Mekanisme Indexing & Pencarian:**
   - `search-service/app/pipeline.py` membaca `documents.file_path` dan meresolve path ke `UPLOAD_DIR / file_path`. Jika file tidak ditemukan di disk lokal, proses indexing menghasilkan status `'failed'`.

---

## 4. Functional Requirements yang Sudah Diketahui

Berdasarkan dokumen perencanaan resmi `docs/REVISION_ROADMAP_AUDIT.md` (§2 Kategori 1, REQ-04) dan review revisi, spesifikasi fungsional untuk Google Docs Integration mencakup:

| Atribut Kebutuhan | Spesifikasi Dokumen Kebutuhan |
| :--- | :--- |
| **ID Kebutuhan** | **REQ-04** — Integrasi Google Docs sebagai Sumber Dokumen |
| **Sumber Kebutuhan** | Review Revisi Bagian 3.D & Roadmap Audit Sprint 3 |
| **Masalah Pokok** | Banyak dokumen operasional yayasan berformat Google Docs kolaboratif yang diperbarui secara langsung di cloud tanpa ada file biner fisik lokal. |
| **Prioritas** | **P2 (Could / Fleksibilitas)** |
| **User Experience (Form)** | Pengguna memiliki opsi pemilihan sumber (*source selector*): **File Lokal** vs **Google Docs**. |
| **Validasi Input** | Jika memilih Google Docs, pengguna wajib memasukkan URL Google Docs/Drive yang valid. Berkas fisik tidak diwajibkan (*zero file upload*). |
| **Aksesibilitas Dokumen** | Pengguna dapat membuka dokumen secara langsung melalui tautan cloud atau embed viewer, bukan melalui mekanisme download biner lokal. |
| **Indeks Pencarian** | Dokumen Google Docs diindeks berdasarkan metadata (judul, deskripsi, kategori, tag, tahun) dengan status `index_status = 'no_text'` tanpa ekstraksi biner oleh service Python. |

---

## 5. Gap Analysis (Kesenjangan Arsitektur)

Tabel berikut menganalisis kesenjangan antara kondisi repositori saat ini dengan kebutuhan Revision 3:

| Komponen / Lapisan | Kondisi Saat Ini (Current State) | Kondisi yang Dibutuhkan (Target State) | Tingkat Kesenjangan |
| :--- | :--- | :--- | :---: |
| **Database Schema** | Seluruh kolom file (`file_path`, `file_name`, `file_type`, `file_size`) wajib diisi (`NOT NULL`). Tidak ada kolom tipe sumber. | Tambah kolom `source_type ENUM('file', 'google_docs') NOT NULL DEFAULT 'file'` dan `external_url VARCHAR(1000) NULL`. Jadikan kolom file fisik bernilai `NULLABLE` bila `source_type = 'google_docs'`. | **Signifikan (Perlu Migrasi)** |
| **Backend Multer Upload** | Router `POST /api/documents` selalu melewati `uploadMiddleware(Multer)` yang mengharapkan input biner form-data `file`. | Middleware harus mendukung request tanpa file biner jika payload menyatakan `source_type = 'google_docs'` (misal menggunakan Multer memory/none atau percabangan content-type). | **Moderat** |
| **Backend Validation** | Service `uploadDocument` melempar error jika `!file`. | Validasi kondisional: jika `source_type = 'google_docs'`, validasi regex URL Google Docs; jika `source_type = 'file'`, validasi file fisik seperti semula. | **Moderat** |
| **Backend Download Endpoint** | Endpoint `downloadDocument` berasumsi seluruh dokumen memiliki berkas fisik lokal di server. | Dokumen bertipe `google_docs` harus memberikan respons redirect ke URL Google Docs atau melempar petunjuk bahwa dokumen diakses via tautan eksternal. | **Rendah** |
| **Search Service Pipeline** | `pipeline.py` memanggil `extract_text_from_file` pada `file_path` lokal. | Tambahkan deteksi: jika `source_type == 'google_docs'` atau `file_path IS NULL`, lewati ekstraksi biner dan tetapkan `index_status = 'no_text'`. | **Rendah** |
| **Frontend Form Modal** | Hanya ada dropzone drag-and-drop file fisik. | Komponen radio/tab pilihan: `File Fisik` vs `Tautan Google Docs`. Jika tab Google Docs aktif, tampilkan field input URL Google Docs. | **Moderat** |
| **Frontend Detail & Actions** | Tombol aksi tunggal: "Unduh Berkas". | Tampilkan badge sumber dokumen ("Google Docs"). Tombol aksi menjadi "Buka di Google Docs" (`target="_blank"`) untuk dokumen cloud. | **Rendah** |
| **Activity Log (Rev 2)** | Event `DOCUMENT_UPLOADED` mencatat `file_name` dan `file_size`. | Tambahkan `source_type` dan `external_url` ke allowlist metadata `DOCUMENT_UPLOADED` dan `DOCUMENT_UPDATED`. | **Rendah** |

---

## 6. External Dependencies & Integration Models

Dalam merancang integrasi Google Docs, terdapat dua model pendekatan arsitektur yang perlu dipertimbangkan:

### Opsi A: Model Tautan & Embed URL (Sesuai Kebutuhan Awal REQ-04) — **DIREKOMENDASIKAN**
- **Mekanisme:** Klien menginput tautan publik/internal organisasi Google Docs/Drive (`https://docs.google.com/document/d/<id>/edit...`). Sistem memvalidasi sintaks URL menggunakan Regular Expression.
- **Dependensi Eksternal:** **TIDAK ADA (Zero External Dependencies)**. Tidak membutuhkan SDK Google Cloud, akun layanan (*service account*), maupun konfigurasi API Console.
- **Autentikasi Akses Dokumen:** Dikelola sepenuhnya oleh akun Google Workspace pengguna di peramban masing-masing (mengikuti permission sharing yang sudah disetel oleh Yayasan Madani).
- **Kesesuaian Metodologi RAD:** Sangat tinggi. Cepat, aman, minim kegagalan operasional (*resilient*), dan tidak ada risiko pembengkakan kuota API atau kedaluwarsa token.

### Opsi B: Model Google Drive & Docs REST API v1 (Google Cloud Platform) — **TIDAK DIREKOMENDASIKAN**
- **Mekanisme:** Backend Express berkomunikasi dengan Google Drive API untuk mengunduh konten teks dokumen secara otomatis menggunakan OAuth 2.0 atau Google Service Account JSON Key.
- **Dependensi Eksternal:** Paket npm `googleapis` atau `@google-cloud/local-auth`, kredensial JSON service account, konfigurasi domain delegation Google Workspace, dan kuota Google Cloud API.
- **Hambatan Teknis:** Sangat kompleks untuk lingkup skripsi, membutuhkan izin administrator Google Workspace yayasan tingkat tinggi, menimbulkan potensi biaya/kuota, dan rentan terhadap kegagalan jaringan eksternal.

---

## 7. Security and Permission Considerations

1. **Validasi dan Sanitasi URL (Cegah SSRF dan XSS):**
   - URL Google Docs harus divalidasi secara ketat menggunakan regex allowlist domain resmi Google:
     - `^https:\/\/(docs|drive)\.google\.com\/(document|spreadsheets|presentation|file|drive)\/.*$`
   - Mencegah input protokol berbahaya seperti `javascript:`, `data:`, atau domain phishing yang menyamar.
2. **Otorisasi Berbasis Peran & Divisi (RBAC):**
   - Penambahan dokumen Google Docs **harus tunduk pada aturan otorisasi yang sama** dengan dokumen fisik:
     - **Admin & Super Admin:** Dapat menambahkan dokumen Google Docs ke semua modul dan section.
     - **Staff:** Hanya dapat menambahkan dokumen Google Docs ke seksi (*section*) yang diizinkan untuk divisinya. Divisi *read-only* (seperti Direksi) tetap ditolak.
3. **Privasi Dokumen di Cloud:**
   - Sistem Madani Infosphere menyimpan URL rujukan. Izin baca/tulis isi dokumen tetap dilindungi oleh kebijakan akses Google Drive organisasi Yayasan Madani Berkelanjutan.

---

## 8. Recommended Implementation Stages

Untuk memastikan implementasi Revision 3 berjalan terstruktur tanpa menimbulkan regresi pada fitur yang telah selesai di Revision 1 dan Revision 2, tahapan berikut direkomendasikan:

```
┌────────────────────────────────────────────────────────────────────────┐
│               REVISION 3: GOOGLE DOCS INTEGRATION ROADMAP              │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 1: Database Migration Design & Test DB Rehearsal                 │
│          • Rancang migrasi idempoten alter table `documents`           │
│          • Uji coba migrasi pada `madani_infosphere_revision2_test`    │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 2: Backend Core & Validation Service Adaptation                  │
│          • Update `document.service.js` (validasi URL Google Docs)     │
│          • Update `document.repository.js` (penyimpanan kolom baru)    │
│          • Update `activity-log.service.js` (metadata allowlist)       │
│          • Sesuaikan `search-service/app/pipeline.py` (skip text biner)│
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 3: Backend API & Integration Testing                             │
│          • Automated unit/integration test (upload, edit, RBAC)        │
│          • Verifikasi atomisitas dan konsistensi Activity Log          │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 4: Frontend UI/UX Integration                                    │
│          • Form Modal: Tab 'File Lokal' vs 'Tautan Google Docs'        │
│          • Detail Modal: Badge Google Docs & tombol 'Buka Dokumen'     │
│          • Katalog Dokumen: Ikon pembeda tipe sumber dokumen           │
├────────────────────────────────────────────────────────────────────────┤
│ TAHAP 5: Browser Runtime Testing & Final Acceptance Revision 3         │
│          • Browser smoke test interaktif (Google Chrome CDP)           │
│          • Laporan penutupan Revision 3                                │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 9. Risks and Unresolved Decisions

Sebelum memulai implementasi Tahap 1, keputusan-keputusan teknis berikut perlu disepakati:

| No | Keputusan Teknis yang Belum Selesai | Pilihan yang Tersedia | Dampak / Risiko | Rekomendasi Auditor |
| :---: | :--- | :--- | :--- | :--- |
| 1 | **Cakupan Tautan Google yang Diizinkan** | A. Khusus Google Docs (`/document/`)<br>B. Mencakup Google Sheets, Slides, & Drive link | Jika opsi B dipilih, penamaan fitur lebih tepat disebut *"Integrasi Google Workspace"*. | **Pilih Opsi B** (Beri kelonggaran untuk Docs, Sheets, Slides karena ketiganya format kerja umum yayasan). |
| 2 | **Strategi Relaksasi Kolom `file_path` di Database** | A. Ubah `file_path` menjadi `NULL`<br>B. Isi string virtual/sentinel (misal `google_docs://<url>`) | Opsi A lebih bersih secara relasional, namun kueri legacy yang tidak mengecek `IS NOT NULL` berpotensi membaca nilai null. | **Pilih Opsi A** dengan penyesuaian pengecekan pada service dan repository. |
| 3 | **Penanganan Endpoint `GET /download` untuk Google Docs** | A. HTTP 400 Bad Request ("Dokumen cloud tidak memiliki berkas lokal")<br>B. HTTP 302 Redirect ke `external_url` | Opsi B memungkinkan tautan unduh otomatis mengarahkan browser ke tab Google Docs. | **Pilih Opsi B** (Redirect 302) untuk kenyamanan integrasi klien. |
| 4 | **Pencatatan Activity Log saat Membuka Google Docs** | A. Tanpa log aktivitas (karena link dibuka di tab baru sisi klien)<br>B. Menambahkan endpoint redirect yang mencatat `DOCUMENT_DOWNLOADED` / `DOCUMENT_ACCESSED` | Opsi B menjaga akuntabilitas forensik siapa saja staf yang mengakses tautan dokumen yayasan. | **Pilih Opsi B** via endpoint redirect tercatat. |

---

*Laporan ini disusun secara read-only untuk memberikan pemetaan teknis yang objektif dan komprehensif bagi Operator sebelum menyetujui pelaksanaan implementasi Revision 3.*
