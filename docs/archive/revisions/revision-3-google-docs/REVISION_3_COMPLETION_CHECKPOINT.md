# REVISION 3 COMPLETION CHECKPOINT: GOOGLE DRIVE DOCUMENT SOURCE SUPPORT

**Tanggal Checkpoint:** 1 November 2026  
**Status Akhir:** **CLOSED**  
**Target Database Pengujian:** `madani_infosphere_revision2_test`  
**Target Service:** Backend (`http://localhost:4001`), Frontend (`http://localhost:3001`), Search Service (`http://localhost:8001`)  
**Metode Verifikasi:** Preflight Safety Audit, Post-Migration Audit, & Integrated Testing Suite (8/8 PASS)

---

## 1. Tujuan dan Ruang Lingkup Revision 3

Revision 3 bertujuan untuk mengimplementasikan dukungan multi-sumber dokumen pada Madani Infosphere, memungkinkan sistem mengelola dua tipe sumber dokumen:
1. **Berkas Fisik Lokal (`source_type = 'file'`)**: Dokumen diunggah sebagai file biner ke sistem penyimpanan lokal server melalui Multer, mendukung pengunduhan langsung dan ekstraksi teks penuh (PDF, DOCX, CSV) untuk korpus pencarian.
2. **Tautan Google Drive (`source_type = 'google_drive'`)**: Mendukung dokumen berbasis cloud dari Google Workspace (Google Docs, Google Sheets, dan Google Slides). Dokumen tidak diunggah secara fisik, melainkan disimpan sebagai URL yang telah divalidasi dan dinormalisasi.

Ruang lingkup mencakup seluruh modul dokumen:
- Modul Program (`/program`)
- Modul SOP (`/sop`)
- Modul Knowledge Center (`/knowledge-center`)
- Modul Dashboard (`/dashboard`)

---

## 2. Keputusan Arsitektur yang Disetujui

Berdasarkan dokumen kesiapan `docs/REVISION_3_GOOGLE_DOCS_READINESS_AUDIT.md` dan konvensi RAD proyek:
1. **Dukungan Tipe Berkas Google**: Mencakup Google Docs (`/document/d/...`), Google Sheets (`/spreadsheets/d/...`), Google Slides (`/presentation/d/...`), dan Google Drive file viewer (`/file/d/...`, `/open?id=...`).
2. **Skema Database Dual Source**:
   - Kolom `source_type ENUM('file', 'google_drive') NOT NULL DEFAULT 'file'`.
   - Kolom `external_url VARCHAR(1000) NULL DEFAULT NULL`.
   - Modifikasi kolom penyimpanan lokal (`file_path`, `file_name`, `file_type`, `file_size`) menjadi `NULL` untuk dokumen Google Drive.
   - Indeks komposit `idx_documents_source_type_deleted_at (source_type, deleted_at)`.
3. **Penyimpanan Non-Fisik**: Dokumen Google tidak membuat entri berkas pada disk lokal server.
4. **Strategi Pengindeksan & Pencarian**:
   - Dokumen Google Drive diberi status `index_status = 'no_text'`.
   - Pencarian dilakukan berdasarkan metadata (judul, deskripsi, tahun terbit, seksi, kategori, dan tag).
   - Layanan ekstraksi teks dan pipeline TF-IDF search service dilewati untuk dokumen eksternal, dengan perlindungan terhadap nilai `file_path = NULL`.
5. **Akses Pengguna Langsung**:
   - Frontend membuka dokumen Google Drive langsung pada tab peramban baru (`target="_blank" rel="noopener noreferrer"`), menghindari panggilan AJAX pengunduhan.
6. **Bebas Ketergantungan Eksternal**:
   - Tidak menggunakan Google Cloud Console Project, OAuth2 client ID/secret, service account credentials, maupun paket pustaka `googleapis`.

---

## 3. Ringkasan Komponen dan File yang Diimplementasikan

### A. Database Migration
- `backend/migrations/20261101_002_add_google_drive_source_to_documents.sql`: Menambahkan kolom `source_type`, `external_url`, mengizinkan NULL pada kolom file fisik, serta menambahkan indeks komposit. Diterapkan secara aman pada `madani_infosphere_revision2_test`.

### B. Backend Services & Controllers
- `backend/src/services/document.service.js`:
  - `validateGoogleDriveUrl`: Memvalidasi protokol HTTPS, memeriksa hostname resmi (`docs.google.com`, `drive.google.com`), memvalidasi path dokumen, membersihkan parameter tracking (`usp`, `authuser`, `token`), serta mempertahankan parameter esensial (`gid`, anchor `#slide=id.p`).
  - `uploadDocument`: Menangani percabangan `source_type='file'` vs `'google_drive'`, menyimpan URL ternormalisasi, menetapkan `index_status='no_text'`, dan mengembalikan `fileSize=null` untuk dokumen eksternal secara null-safe.
  - `assertValidAuthenticatedRole`: Perlindungan *defense-in-depth* yang mengenali objek peran pengguna baik dalam bentuk properti datar (`user.role_id`) maupun bersarang (`user.role.role_id`).
- `backend/src/controllers/document.controller.js`:
  - Menggabungkan data pengguna autentikasi secara lengkap (`req.user` + `req.authSafeUser`) pada seluruh handler dokumen (`uploadDocument`, `getTrashDocuments`, `updateDocument`, `deleteDocument`, `restoreDocument`).
  - `downloadDocument`: Mengalihkan request dokumen Google Drive via HTTP 302 Redirect jika diakses via route download.
- `backend/src/services/auth.service.js`:
  - Memperkaya objek sesi `authUser` dengan metadata profil (`full_name`, `email`, `role_name`, `division_name`) langsung dari database.

### C. Search Service & Pipeline
- `search-service/app/pipeline.py`: Menambahkan guard null-safe pada fungsi `rebuild_corpus` sebelum evaluasi ekstensi berkas, mencegah crash pada dokumen Google Drive (`source_type='google_drive'` atau `file_path IS NULL`).
- `search-service/app/searcher.py`: Mengembalikan `source_type` dan `external_url` pada hasil pencarian hybrid serta memastikan dokumen Google Drive ditemukan melalui pencarian metadata (`index_status='no_text'`).
- `search-service/app/config.py`: Menambahkan database pengujian `madani_infosphere_revision2_test` ke dalam daftar environment test yang diizinkan.

### D. Frontend Interface
- `frontend/components/documents/DocumentForm.tsx` & `DocumentFormModal.tsx`: Menambahkan opsi pemilihan sumber dokumen (Radio button: "Unggah Berkas Lokal" vs "Google Drive URL"), field input URL Google Drive dengan validasi format real-time, serta penyesuaian wajib isi berkas/URL sesuai mode sumber.
- `frontend/components/documents/DocumentDetailModal.tsx`: Menampilkan kartu Cloud Source khusus berwarna biru untuk dokumen Google Drive yang dilengkapi tombol navigasi langsung `Buka di Google Drive ↗`.
- `frontend/app/program/page.tsx`, `frontend/app/sop/page.tsx`, `frontend/app/dashboard/page.tsx`, `frontend/app/knowledge-center/page.tsx`: Membedakan tombol aksi cepat pada tabel/katalog: dokumen Google Drive dirender sebagai hyperlink `<a>` langsung dengan `target="_blank" rel="noopener noreferrer"`, sedangkan dokumen fisik tetap memicu fungsi pengunduhan biner.
- `frontend/types/document.ts` & `frontend/lib/api-client.ts`: Memperbarui antarmuka TypeScript untuk menyertakan `source_type?: 'file' | 'google_drive'`, `external_url?: string | null`, dan null-safety pada nama berkas.

---

## 4. Hasil Integrated Testing (8/8 PASS)

Suite pengujian terintegrasi dieksekusi secara otomatis pada lingkungan pengujian mandiri:

| Skenario Uji | Deskripsi Skenario | Hasil | Bukti Eksekusi |
| :--- | :--- | :---: | :--- |
| **TEST-R3-01** | Unggah Google Docs via JSON payload | **PASS** | `docId=383`, `external_url` bersih dari parameter tracking, atribut fisik NULL, `index_status='no_text'`. |
| **TEST-R3-02** | Unggah Google Sheets & Slides | **PASS** | Parameter esensial `gid=987654321` dan anchor `#slide=id.p` dipertahankan; URL tersimpan rapi di DB. |
| **TEST-R3-03** | Penolakan URL Google Drive Tidak Valid | **PASS** | 5/5 kasus uji (HTTP tidak aman, domain non-Google, phishing/spoofing, Google Forms, path folder) ditolak dengan `HTTP 400 VALIDATION_ERROR`. |
| **TEST-R3-04** | Regresi Berkas Fisik PDF Lokal | **PASS** | `docId=386`, file tersimpan di `backend/uploads_test`, ukuran `85 bytes`, unduhan biner via download endpoint sukses 100%. |
| **TEST-R3-05** | Pencarian Metadata Dokumen Google Drive | **PASS** | Dokumen Google Drive ditemukan via judul/deskripsi (`score=0.97`) menyertakan `source_type` dan `external_url`. Dokumen lokal tetap dapat dicari (`score=0.85`). |
| **TEST-R3-06** | Ketahanan Rebuild Corpus (*Resilience*) | **PASS** | `POST /api/documents/reindex-corpus` mengembalikan `HTTP 200 OK` (`total_processed=9`), tidak crash pada baris dokumen tanpa berkas fisik. |
| **TEST-R3-07** | Soft Delete & Restore Dokumen Google Drive | **PASS** | Admin menghapus dokumen ke Tempat Sampah, Super Admin memulihkan tanpa error 409 conflict, metadata `external_url` tetap terjaga utuh. |
| **TEST-R3-08** | Tombol Frontend & RBAC Authorization | **PASS** | Frontend HTTP 200, tombol aksi terbedakan; Staff diblokir `HTTP 403` pada operasi hapus, akses tempat sampah, restore, dan unggah lintas divisi. |

---

## 5. Bukti Isolasi Database dan Environment

1. **Database Terisolasi**: Seluruh DDL migrasi dan eksekusi pengujian dijalankan secara eksklusif pada `madani_infosphere_revision2_test` di port `3306`.
2. **Database Development Bersih**: Database development utama `madani_infosphere` telah diaudit dan terbukti **100% tidak tersentuh**:
   - Query `SHOW COLUMNS FROM documents LIKE 'source_type'` pada `madani_infosphere` menghasilkan 0 baris (kolom migrasi tidak pernah bocor ke development).
   - File konfigurasi `backend/.env` tetap menunjuk ke `DB_NAME=madani_infosphere`.
3. **Port Server Terpisah**:
   - Backend Test: Port `4001`
   - Frontend Test: Port `3001` (`distDir: .next-test`)
   - Search Service Test: Port `8001`
4. **Pembersihan Fixture Terverifikasi**:
   - Jumlah dokumen baseline awal: **7 dokumen**.
   - Seluruh dokumen fixture uji (ID 383, 384, 385, 386, 387) dan relasi tag telah dibersihkan otomatis.
   - Jumlah dokumen baseline akhir: **7 dokumen** (6 aktif, 1 soft-deleted di tempat sampah).
   - Berkas fisik pengujian `f23c13fd-d0b3-4ed8-9f0c-c8980253cf29.pdf` berhasil di-unlink dari `backend/uploads_test`. Tidak terdapat orphan file.

---

## 6. Keterbatasan Pencarian Metadata Google Drive

Sesuai keputusan arsitektur RAD v0.2:
- Dokumen Google Drive berstatus `index_status = 'no_text'` dan tidak memiliki representation teks badan di server lokal.
- Pencarian untuk dokumen Google Drive dilakukan murni berdasarkan metadata dokumen: **Judul**, **Deskripsi**, **Tahun**, **Seksi**, **Kategori**, dan **Tag Dokumen**.
- Konten teks di dalam berkas Google Docs/Sheets/Slides tidak di-crawl atau di-ekstrak ke dalam korpus TF-IDF.

---

## 7. Ketergantungan Izin Akses pada Google Drive

- Madani Infosphere hanya menyimpan URL rujukan eksternal yang valid dan terverifikasi.
- Izin untuk melihat (*view*), memberi komentar (*comment*), atau menyunting (*edit*) isi dokumen Google sepenuhnya dikelola oleh hak akses Google Workspace dari akun Google masing-masing pengguna.
- Sistem Madani Infosphere tidak mengesampingkan atau memintas pembatasan hak akses internal Google Drive organisasi.

---

## 8. Daftar Perubahan Kode yang Telah Diaudit

1. `backend/migrations/20261101_002_add_google_drive_source_to_documents.sql` (Migration DDL)
2. `backend/src/services/document.service.js` (Validasi URL, penanganan upload dual-source, guard RBAC)
3. `backend/src/controllers/document.controller.js` (Harmonisasi user payload, download redirect)
4. `backend/src/services/auth.service.js` (Pengayaan atribut user context)
5. `search-service/app/pipeline.py` (Guard null-safe pada rebuild corpus)
6. `search-service/app/searcher.py` (Penyertaan field source_type dan external_url)
7. `search-service/app/config.py` (Pengenalan target test DB)
8. `search-service/.env.test` (Konfigurasi DB dan port test search service)
9. `backend/.env.test` (Penyesuaian URL test search service)
10. `frontend/components/documents/DocumentForm.tsx` & `DocumentFormModal.tsx` (Form upload dual-source)
11. `frontend/components/documents/DocumentDetailModal.tsx` (Tampilan modal detail dual-source)
12. `frontend/app/program/page.tsx` (Diferensiasi tombol aksi cepat katalog Program)
13. `frontend/app/sop/page.tsx` (Diferensiasi tombol aksi cepat katalog SOP)
14. `frontend/app/dashboard/page.tsx` (Diferensiasi tombol aksi cepat Dashboard)
15. `frontend/app/knowledge-center/page.tsx` (Diferensiasi tombol aksi cepat Knowledge Center)
16. `frontend/types/document.ts` & `frontend/lib/api-client.ts` (Tipe TypeScript dan fungsi client)

---

## 9. Temuan yang Masih Tersisa

- **Tidak ada blocker atau major issue** yang tersisa pada implementasi Revision 3. Seluruh kebutuhan fungsional dan kriteria keselamatan terpenuhi.

---

## 10. Pernyataan Terkait Activity Log

- **Activity Log BUKAN merupakan bagian dari kebutuhan maupun kriteria penerimaan Revision 3.**
- Kenaikan jumlah baris pada tabel `activity_logs` (tercatat meningkat secara faktual dari 62 menjadi 70 selama integrated testing) tidak dijadikan tolak ukur keberhasilan maupun kegagalan fitur Google Drive Source Support.
- Implementasi Activity Log tetap dibiarkan utuh di dalam basis kode dan database untuk dievaluasi secara terpisah pada tahap berikutnya.

---

## 11. Status Akhir

Seluruh tahapan implementasi, remediasi terarah, validasi integrasi, dan audit read-only keselamatan telah selesai dengan hasil 100% memuaskan.

**STATUS RESMI REVISION 3:**
# **CLOSED (DITUTUP)**

