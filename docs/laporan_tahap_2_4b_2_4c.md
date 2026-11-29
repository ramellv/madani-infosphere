# LAPORAN TAHAP 2.4B–2.4C: PENGUJIAN FITUR PENGGANTIAN BERKAS DAN PERSIAPAN KURASI KORPUS

**Proyek:** Pengembangan Sistem Informasi Madani Infosphere Berbasis RAD Pada Yayasan Madani Berkelanjutan  
**Tanggal:** 21 November 2026  
**Status Tahap A:** LULUS 100% (33 Skenario Backend Integration PASS, 29 Unit Tests PASS, 12 Extractor Tests PASS, 9 Pipeline Tests PASS, End-to-End Search PASS)  
**Status Tahap B:** PERSIAPAN SELESAI, BACKUP BERHASIL DIBUAT, MENUNGGU DOKUMEN PENGGANTI DARI PENGGUNA  

---

## 1. RINGKASAN PENGUJIAN FUNGSIONAL

Pengujian fungsional fitur **Penggantian Berkas Dokumen Fisik Secara In-Place** telah dieksekusi secara aktual pada lingkungan terisolasi (`madani_infosphere_revision2_test` dan direktori `uploads_test`), menjamin nol risiko mutasi atau kerusakan terhadap 15 dokumen operasional di database utama `madani_infosphere`.

Pilar pengujian yang diverifikasi:
1. **Otorisasi & Keamanan:** Akses tanpa token (401), akses oleh peran Staff (403), akses oleh Admin (200), dan akses oleh Super Admin (200) terbukti berjalan sesuai matriks RBAC.
2. **Validasi File:** Validasi format (hanya PDF, DOCX, CSV, XLSX, PPTX yang diterima; format seperti .exe ditolak 400), batas ukuran berkas 25 MB ditegakkan, dan dokumen eksternal Google Drive dilindungi dari operasi penggantian fisik (400).
3. **Integritas Identitas & Relasi Data:** Terbukti secara empiris bahwa `document_id`, `user_id` pengunggah asli, dan `created_at` tidak mengalami perubahan. Relasi tabel anak `document_tags` dan `document_photos` tetap utuh.
4. **Penyimpanan Berkas & Pembersihan:** Berkas baru berhasil tersimpan di disk, berkas lama dibersihkan secara aman setelah transaksi commit, dan **berkas yang masih digunakan oleh dokumen aktif lain (shared file) terbukti TIDAK ikut terhapus**.
5. **Rollback Transaksi:** Kegagalan transaksi database memicu rollback bersih dan berkas baru yang sempat terunggah ke disk langsung di-unlink sehingga tidak meninggalkan file sampah.
6. **Integrasi Search Service (FastAPI):**
   - Format ekstraksi terbukti: PDF, DOCX, dan CSV menghasilkan status `indexed`, sedangkan XLSX dan PPTX secara konsisten menghasilkan status `no_text` (sesuai spesifikasi extractor arsitektur).
   - Pengujian end-to-end membuktikan bahwa teks yang diekstrak dan dicari benar-benar berasal dari berkas baru. Term pencarian berkas lama terbukti dibersihkan secara tuntas dari `document_index` sehingga tidak lagi memicu hasil positif palsu.
   - Skenario Search Service offline ditangani secara anggun: penyimpanan berkas tetap sukses di storage dan database, status dokumen ditandai `index_status = 'failed'`, dan pesan detail error disertakan pada respons tanpa menghilangkan berkas fisik.

---

## 2. TABEL SKENARIO PENGUJIAN DAN HASIL AKTUAL

Pengujian dilakukan melalui rangkaian pengujian otomatis `backend/scripts/test-inplace-file-replacement.js` dan `search-service/scripts/test_pipeline_and_search_replacement.py`.

| No | Kode Skenario | Deskripsi Skenario | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|:---:|
| 1 | `TC-SEC-01` | Penggantian berkas tanpa token otentikasi | HTTP 401 UNAUTHENTICATED | HTTP 401, error UNAUTHENTICATED | **PASS** |
| 2 | `TC-SEC-02` | Penggantian berkas oleh Staff (Role 2) | HTTP 403 FORBIDDEN | HTTP 403, error FORBIDDEN | **PASS** |
| 3 | `TC-SEC-03` | Penggantian berkas pada ID dokumen yang tidak ada (999999) | HTTP 404 NOT_FOUND | HTTP 404, error NOT_FOUND | **PASS** |
| 4 | `TC-SEC-04` | Penggantian berkas pada dokumen bertipe Google Drive | HTTP 400 VALIDATION_ERROR | HTTP 400, pesan validasi berkas lokal | **PASS** |
| 5 | `TC-VAL-01` | Penggantian menggunakan format dilarang (.exe) | HTTP 400 VALIDATION_ERROR | HTTP 400, format tidak didukung | **PASS** |
| 6 | `TC-VAL-02` | Penggantian berkas melebihi batas 25 MB (25 MB + 1 KB) | HTTP 400 VALIDATION_ERROR | HTTP 400, pesan limit 25 MB | **PASS** |
| 7 | `TC-PRE-01` | Verifikasi keberadaan berkas fisik lama sebelum penggantian | Berkas lama ada di storage | Berkas lama terverifikasi di disk | **PASS** |
| 8 | `TC-REP-01` | Penggantian berkas PDF valid oleh Admin (Role 1) | HTTP 200 OK | HTTP 200 OK | **PASS** |
| 9 | `TC-REP-02` | Respons memuat nama berkas pengganti yang benar | `file_name` sesuai berkas baru | `file_name` = `dokumen-kurasi-admin.pdf` | **PASS** |
| 10 | `TC-IDN-01` | Preservasi `document_id` dokumen | ID dokumen tetap sama persis | `document_id` sebelum = sesudah (529) | **PASS** |
| 11 | `TC-IDN-02` | Preservasi `user_id` pengunggah awal | `user_id` tetap milik uploader asli | `user_id` tetap 12 (Staff awal) | **PASS** |
| 12 | `TC-IDN-03` | Preservasi `created_at` dokumen | Waktu pembuatan awal tidak berubah | Timestamp `created_at` identik | **PASS** |
| 13 | `TC-IDN-04` | Pembaruan kolom `file_name` di database | Kolom terbarui ke nama berkas baru | Terbarui ke `dokumen-kurasi-admin.pdf` | **PASS** |
| 14 | `TC-IDN-05` | Pembaruan kolom `file_size` di database | Kolom mencerminkan ukuran berkas baru | Sesuai ukuran byte berkas baru | **PASS** |
| 15 | `TC-IDN-06` | Pembaruan kolom `file_type` di database | Kolom mencerminkan MIME berkas baru | `application/pdf` | **PASS** |
| 16 | `TC-STR-01` | Verifikasi berkas fisik baru tersimpan di disk storage | Berkas baru ada dan dapat dibaca | File ada di `uploads_test/documents/2026/` | **PASS** |
| 17 | `TC-STR-02` | Pembersihan berkas fisik lama (single reference) | Berkas lama di-unlink dari disk | Berkas lama terbukti tidak ada di disk | **PASS** |
| 18 | `TC-REL-01` | Preservasi relasi tabel `document_tags` | Tag tetap terhubung ke dokumen | 1 tag (ID 7) tetap terhubung | **PASS** |
| 19 | `TC-REL-02` | Preservasi relasi tabel `document_photos` | Foto lampiran tetap terhubung | 1 foto tetap terhubung | **PASS** |
| 20 | `TC-LOG-01` | Audit trail `activity_logs` | Event `DOCUMENT_FILE_REPLACED` tercatat | Log tercatat dengan aktor Admin | **PASS** |
| 21 | `TC-REP-03` | Penggantian berkas DOCX oleh Super Admin via endpoint POST | HTTP 200 OK | HTTP 200 OK | **PASS** |
| 22 | `TC-REP-04` | Pembaruan metadata setelah penggantian oleh Super Admin | `file_name` terbarui ke file DOCX | Terbarui ke `dokumen-kurasi-sa.docx` | **PASS** |
| 23 | `TC-STR-03` | Verifikasi berkas DOCX tersimpan di disk | File DOCX ada di disk | File DOCX terverifikasi | **PASS** |
| 24 | `TC-STR-04` | Pembersihan berkas PDF admin sebelumnya | File PDF admin di-unlink dari disk | File PDF sebelumnya terbukti terhapus | **PASS** |
| 25 | `TC-SHR-01` | Penggantian berkas pada Dokumen X yang berbagi file dengan Dokumen Y | HTTP 200 OK | HTTP 200 OK | **PASS** |
| 26 | `TC-SHR-02` | Proteksi berkas bersama (*Shared File Guard*) | Berkas lama TIDAK dihapus karena Dokumen Y masih memakainya | `fs.existsSync(sharedFile) === true` | **PASS** |
| 27 | `TC-ROL-01` | Simulasi kegagalan transaksi database | Service melempar AppError | Error terlempar dengan tepat | **PASS** |
| 28 | `TC-ROL-02` | Pembersihan berkas baru saat transaksi rollback | Berkas baru langsung di-unlink dari disk | Berkas baru tidak tersisa di disk | **PASS** |
| 29 | `TC-IDX-01` | Penggantian berkas saat Search Service offline | HTTP 200 OK (berkas & DB tersimpan) | HTTP 200 OK | **PASS** |
| 30 | `TC-IDX-02` | Transisi status indeks saat Search Service offline | `index_status = 'failed'` di database | `index_status` tercatat `'failed'` | **PASS** |
| 31 | `TC-IDX-03` | Informasi error pada respons JSON | Field `reindex_error` memuat pesan error | `reindex_error` berisi pesan kegagalan | **PASS** |
| 32 | `TC-IDX-04` | Integritas berkas fisik saat reindex gagal | Berkas baru tetap aman di disk | Berkas baru tetap ada di storage | **PASS** |
| 33 | `TC-IDX-05` | Eksekusi endpoint reindex manual (`POST /api/documents/:id/index`) | HTTP 200 OK dengan status handling | HTTP 200 OK, `index_status: 'failed'` | **PASS** |
| 34 | `TC-SRH-01` | Ekstraksi teks dari berkas baru (Search Service) | Ekstraksi term dari berkas baru berhasil | Term baru terindeks di `document_index` | **PASS** |
| 35 | `TC-SRH-02` | Pencarian kata kunci dari isi berkas baru | Dokumen ditemukan dengan relevansi tinggi | Dokumen ditemukan oleh query baru | **PASS** |
| 36 | `TC-SRH-03` | Pembersihan term lama (*Purge Old Index Terms*) | Kata kunci berkas lama tidak lagi menemukan dokumen | Query lama menghasilkan 0 match | **PASS** |

---

## 3. BUG YANG DITEMUKAN DAN PERBAIKANNYA

Selama proses pengujian aktual, ditemukan **2 masalah kritis** yang langsung dianalisis dan diperbaiki:

### Bug 1: Aksi `DOCUMENT_FILE_REPLACED` Belum Terdaftar pada Katalog Audit Trail
- **Gejala:** Transaksi penggantian berkas di `document.service.js` mengalami rollback otomatis karena `activityLogService.logActivity` melempar error:  
  `AppError: Aksi aktivitas 'DOCUMENT_FILE_REPLACED' tidak valid atau tidak terdaftar.`
- **Penyebab:** Pada implementasi sebelumnya, `activityLogService.logActivity` menerapkan whitelist ketat `CANONICAL_ACTIONS` dan `METADATA_ALLOWLIST_BY_ACTION`. Aksi penggantian berkas belum didaftarkan di katalog tersebut.
- **Perbaikan:**
  1. Menambahkan `'DOCUMENT_FILE_REPLACED'` ke array `CANONICAL_ACTIONS` di `backend/src/services/activity-log.service.js`.
  2. Menambahkan skema allowlist metadata untuk `DOCUMENT_FILE_REPLACED` (`document_id`, `title`, `old_file_name`, `new_file_name`, `new_file_size`, `new_file_type`).
  3. Memperbarui ekspektasi pada unit test `backend/tests/unit/test-safety-guard-unit.js` agar pengujian unit tetap 100% lulus.

### Bug 2: Status Indeks Tidak Berubah Menjadi `'failed'` Saat Search Service Gagal
- **Gejala:** Ketika Search Service offline atau gagal melakukan indexing, dokumen tetap berada dalam status `'pending'` di database, sehingga pengguna atau admin tidak mengetahui bahwa proses indexing perlu diulang.
- **Penyebab:** Blok penanganan error di `document.service.js` hanya menangkap pesan error ke variabel `reindexError`, namun belum memanggil `documentRepository.update(documentId, { indexStatus: 'failed' })`.
- **Perbaikan:**
  Menambahkan pembaruan eksplisit `await documentRepository.update(parsedId, { indexStatus: 'failed' })` pada blok `catch` dan evaluasi respons `indexResult.success === false` baik pada fungsi `replaceDocumentFile` maupun `reindexDocument`.

---

## 4. BUKTI PRESERVASI IDENTITAS DAN RELASI DOKUMEN

Berdasarkan pengujian `TC-IDN-01` s.d. `TC-REL-02`, diperoleh bukti empiris sebagai berikut:

```
[Kondisi Awal Dokumen ID 529]
- document_id : 529
- user_id     : 12 (Pengunggah awal / Staff)
- created_at  : 2026-11-21T08:48:22.000Z
- file_name   : test-initial-1793845702123.pdf
- tags        : [tag_id: 7]
- photos      : [photo_id: 1, file_path: 'photos/test-photo.jpg']

[Operasi]
Admin (user_id: 11) menjalankan PUT /api/documents/529/file dengan berkas 'dokumen-kurasi-admin.pdf'

[Kondisi Akhir Dokumen ID 529]
- document_id : 529                     ===> IDENTIK (TIDAK BERUBAH)
- user_id     : 12                      ===> IDENTIK (TIDAK BERUBAH MENJADI 11)
- created_at  : 2026-11-21T08:48:22.000Z===> IDENTIK (TIMESTAMP AWAL TERJAGA)
- file_name   : dokumen-kurasi-admin.pdf===> TERBARUI DENGAN BERKAS BARU
- tags        : [tag_id: 7]             ===> UTUH TERHUBUNG KE DOKUMEN 529
- photos      : [photo_id: 1]           ===> UTUH TERHUBUNG KE DOKUMEN 529
- activity_log: DOCUMENT_FILE_REPLACED  ===> TERCATAT LENGKAP
```

---

## 5. HASIL VALIDASI KORPUS AWAL (INVENTARISASI AKTUAL)

Kondisi baseline 15 dokumen aktif di database `madani_infosphere` saat ini:

| ID | Modul | Judul Saat Ini | Tipe | Berkas Fisik / URL Saat Ini | Status Riil Berkas Fisik |
|:---:|:---:|---|:---:|---|---|
| **156** | Program | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat Kalimantan | file | `documents/2026/43aec1ef-...pdf` (Proposal Tugas Akhir.pdf) | **Proposal Skripsi Madani Infosphere** (50 halaman) |
| **238** | Program | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur... | file | `documents/2026/c9243e83-...docx` (UTS_Software_Testing_QA...) | Berkas tugas perkuliahan (Bukan domain Madani) |
| **240** | Program | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4 Tahun 2025 | file | `documents/2026/af6cf691-...docx` (Jurnal_MPB_Kel9.docx) | Berkas tugas perkuliahan (Bukan domain Madani) |
| **297** | SOP | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan Acara... | file | `documents/2026/a345f430-...pdf` (ProjectCapstone_Elevenplayid) | Berkas proyek capstone (Bukan domain Madani) |
| **298** | Program | Dokumen Pelaksanaan Ramah Gambut untuk Masyarakat Wilayah Pesisir | file | `documents/2026/1b697202-...pdf` (ProjectCapstone_Elevenplayid) | Duplikat fisik dengan file 297 |
| **364** | Program | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat Adat... | file | `documents/2026/0358ca21-...pdf` (Validitas Black Box Testing) | Berkas tugas pengujian perangkat lunak |
| **365** | Program | Deforestasi Hutan di Kalimantam Barat dengan Luas Lahan Terbakar... | drive | `https://docs.google.com/document/d/1pnKKJXPWtMm30x-5PrXFzp3lKXKvZs07a66M4cpScZE/edit` | Tautan Google Docs eksternal aktif |
| **366** | KC | Acara Debrief COP17 di Ascot Menteng 2026 | drive | `https://docs.google.com/spreadsheets/d/17PhK_3oX-oApNJprZ_N6q8Bd1jqJVPXJC7y1VPIImmc/edit` | Tautan Google Sheets eksternal aktif |
| **367** | SOP | SOP Settlement Madani Berkelanjutan | file | `documents/2026/a534ab69-...pdf` (ProjectCapstone_Elevenplayid) | Duplikat fisik dengan file 297 & 298 |
| **368** | SOP | dummy test validasi | file | `documents/2026/4dce26cb-...pdf` (Validitas Black Box Testing) | Berkas dummy & tugas perkuliahan |
| **369** | KC | Hasil Analisis dan Pengembangan | file | `documents/2026/66a0e2c9-...pdf` (Psychometric Evaluation SUS) | Berkas paper jurnal akademik asing |
| **370** | KC | Hasil Diskusi Publik Terhadap Pemangku Adat dan Pemerintah... | file | `documents/2026/00d7bfd2-...pdf` (Psychometric Evaluation SUS) | Duplikat fisik dengan file 369 |
| **371** | KC | Aturan Resmi Terbaru Pengelolaan Sarana Yayasan Madani... | file | `documents/2026/b7907b9e-...pdf` (Proposal Tugas Akhir (5).pdf) | Duplikat fisik proposal skripsi |
| **372** | KC | Pengembangan Strategi dan Pendekatan Media yang lebih Berkelanjutan | drive | `https://docs.google.com/spreadsheets/d/17PhK_3oX-oApNJprZ_N6q8Bd1jqJVPXJC7y1VPIImmc/edit?gid=0#gid=0` | **Duplikat URL identik dengan ID 366** (Deskripsi spam teks dummy) |
| **373** | KC | Pemberdayaan Lahan Masyarakat Adat serta Kebijakan yang lebih... | file | `documents/2026/ed38d51b-...pdf` (Psychometric Evaluation SUS) | Duplikat fisik dengan file 369 & 370 |

---

## 6. STATUS KURASI DAN DAFTAR TUNGGU FILE PENGGANTI

Sesuai instruksi dan batas penghentian (*Stop Condition*):
> *"Jangan mengganti file dengan dokumen fiktif, dummy, atau dokumen yang dibuat hanya untuk memanipulasi hasil pencarian. Gunakan dokumen nyata yang relevan dengan konteks Yayasan Madani Berkelanjutan. Jika dokumen pengganti belum tersedia, tandai sebagai menunggu dokumen. Jangan mengarang isi atau membuat file palsu."*

### A. Dokumen yang Dipertahankan & Disesuaikan Metadatanya:
1. **Dokumen ID 156:**  
   - Berkas fisik: `Proposal Tugas Akhir.pdf` (Proposal Skripsi Madani Infosphere oleh Ilham Rizky Ramadhan).
   - Rencana penyesuaian metadata: Judul diubah menjadi *"Proposal Pengembangan Sistem Informasi Madani Infosphere Berbasis Rapid Application Development (RAD)"* dan deskripsi disesuaikan dengan isi proposal skripsi sebenarnya.
2. **Dokumen ID 365 & 366 (Google Drive):**  
   - Dipertahankan sementara sebagai perwakilan dokumen Google Drive.
   - Dokumen 365: Google Docs Analisis Deforestasi Kalbar.
   - Dokumen 366: Google Sheets Media Briefing COP17 Madani Berkelanjutan.

### B. Dokumen yang Teridentifikasi Sebagai Duplikat:
1. **Dokumen ID 372:**  
   - Terbukti merujuk ke URL spreadsheet yang sama persis dengan Dokumen ID 366 (`17PhK_3oX-oApNJprZ_N6q8Bd1jqJVPXJC7y1VPIImmc`).
   - Sesuai instruksi: **Tidak diperlakukan sebagai dokumen independen**. Disarankan untuk diarsip/dibersihkan setelah persetujuan pengguna.

### C. Daftar Dokumen yang Menunggu Berkas Fisik Pengganti dari Pengguna:
Sebanyak **11 dokumen fisik** saat ini **belum memiliki berkas pengganti resmi di repositori** dan ditandai berstatus **`MENUNGGU BERKAS PENGGANTI`**:

| Document ID | Judul Rencana / Domain Target | Status Saat Ini | Tindakan yang Dibutuhkan dari Pengguna |
|:---:|---|:---:|---|
| **238** | Data Komoditas / Perkebunan Berkelanjutan Madani | Menunggu Berkas | Unggah berkas asli PDF/DOCX domain komoditas sawit/karet |
| **240** | Laporan Mitra Pembangunan Hijau Madani | Menunggu Berkas | Unggah berkas asli PDF/DOCX pembangunan hijau/daerah |
| **297** | SOP Pengeluaran dan Budgeting Madani | Menunggu Berkas | Unggah dokumen resmi SOP keuangan/anggaran Madani |
| **298** | Panduan Pengelolaan Gambut Ramah Lingkungan | Menunggu Berkas | Unggah laporan/panduan restorasi gambut Madani |
| **364** | Kajian Perlindungan Lahan Masyarakat Adat | Menunggu Berkas | Unggah dokumen kebijakan/kajian masyarakat hukum adat |
| **367** | SOP Settlement / Operasional Madani | Menunggu Berkas | Unggah dokumen resmi SOP settlement/administrasi Madani |
| **368** | SOP / Dokumen Pendukung Operasional | Menunggu Berkas | Unggah dokumen resmi SOP/kebijakan internal Madani |
| **369** | Laporan Analisis Bioenergi Madani | Menunggu Berkas | Unggah laporan transisi energi/bioenergi Madani |
| **370** | Notulensi / Catatan Diskusi Publik Madani | Menunggu Berkas | Unggah laporan diskusi publik/konsultasi multipihak |
| **371** | Aturan Pengelolaan Sarana dan Prasarana Madani | Menunggu Berkas | Unggah aturan internal sarana prasarana Madani |
| **373** | Kajian Kebijakan Iklim dan Hutan Madani | Menunggu Berkas | Unggah policy brief / laporan analisis iklim Madani |

---

## 7. LOKASI BACKUP DAN PROSEDUR PEMULIHAN (*DISASTER RECOVERY*)

Sebelum pelaksanaan kurasi korpus, seluruh data operasional telah diamankan pada:

### Lokasi Backup
1. **Database Dump (MariaDB/MySQL):**  
   `D:\Kuliah Rama\Skripsi\madani-infosphere\backups\pre_kurasi_20261121\madani_infosphere_pre_kurasi_20261121.sql` (Ukuran: 623 KB)
2. **File Storage Directory:**  
   `D:\Kuliah Rama\Skripsi\madani-infosphere\backups\pre_kurasi_20261121\uploads_backup\` (Memuat seluruh direktori `documents/` dan `meetings/`)

### Prosedur Pemulihan (*Restoration Procedure*)
Jika terjadi kendala saat proses kurasi:
```bash
# 1. Pemulihan Database:
mysql -u root madani_infosphere < "D:\Kuliah Rama\Skripsi\madani-infosphere\backups\pre_kurasi_20261121\madani_infosphere_pre_kurasi_20261121.sql"

# 2. Pemulihan Berkas Penyimpanan Fisik:
# Salin kembali direktori uploads_backup ke direktori uploads operasional:
Copy-Item -Path "D:\Kuliah Rama\Skripsi\madani-infosphere\backups\pre_kurasi_20261121\uploads_backup\*" -Destination "D:\Kuliah Rama\Skripsi\madani-infosphere\backend\uploads\" -Recurse -Force

# 3. Sinkronisasi Ulang Indeks:
curl -X POST http://localhost:8000/api/index/reindex-corpus
```

---

## 8. REKOMENDASI LANGKAH BERIKUTNYA

Sesuai aturan *Stop Condition*:
1. **Pengguna menyediakan 11 berkas fisik nyata** (PDF/DOCX) yang relevan dengan domain Yayasan Madani Berkelanjutan (misal diletakkan pada folder sementara `docs/dokumen_kurasi_pengganti/`).
2. Setelah berkas fisik tersedia, eksekusi penggantian berkas in-place dapat dijalankan secara bertahap melalui API atau script kurasi otomatis yang memanfaatkan method `replaceDocumentFile`.
3. Penyesuaian metadata Dokumen 156 (Proposal Skripsi) dieksekusi.
4. Dokumen 372 diputuskan statusnya (diarsip/dihapus karena duplikat 366).
5. Setelah seluruh berkas tergantikan, FastAPI Search Service dijalankan untuk memproses full-corpus indexing (`POST /api/index/reindex-corpus`).
6. Setelah korpus final tervalidasi 100%, lanjutkan ke penyusunan ground truth dan evaluasi metrik Information Retrieval (Precision@5, Recall@5, F1@5, MRR, MAP).
