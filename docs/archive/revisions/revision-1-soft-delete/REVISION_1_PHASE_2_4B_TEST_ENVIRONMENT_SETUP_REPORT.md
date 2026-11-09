# REVISION 1 — PHASE 2.4B: TEST ENVIRONMENT SETUP REPORT
## PERSIAPAN ISOLATED TEST ENVIRONMENT — SOFT DELETE & RESTORE DOKUMEN

- **Tanggal Pelaksanaan:** 31 Oktober 2026
- **Status:** SELESAI & TERVERIFIKASI (READY FOR PHASE 2.4C PENDING APPROVAL)
- **Database Uji Terisolasi:** `madani_infosphere_revision1_test`
- **Direktori Berkas Uji:** `backend/uploads_test/documents/2026/`
- **Sumber Backup:** `backup_pre_revision1_20261031_163609.sql`

---

## 1. RINGKASAN EKSEKUTIF

Sesuai instruksi pada **Phase 2.4B Preparation**, telah disiapkan lingkungan pengujian mutatif yang **100% terisolasi** dari database operasional dan direktori berkas utama. 

Pencapaian utama Phase 2.4B:
1. **Database Uji Baru Dibuat & Diisi:**  
   Database `madani_infosphere_revision1_test` telah dibuat dengan konfigurasi charset `utf8mb4` dan collation `utf8mb4_unicode_ci`, diimpor dari backup resmi `backup_pre_revision1_20261031_163609.sql`, dan diterapkan migrasi resmi `20261031_001_add_soft_delete_to_documents.sql`.
2. **Kesesuaian Data & Role Terverifikasi:**  
   Memiliki seluruh 14 tabel, 5 dokumen (seluruhnya awal `deleted_at = NULL`), 5 user (termasuk User 1 sebagai Super Admin dengan `role_id = 3`), 6 relasi tag, dan 3.444 baris indeks pencarian.
3. **Direktori Upload Uji Terisolasi:**  
   5 berkas fixture dari `backend/uploads/documents/2026/` telah disalin ke `backend/uploads_test/documents/2026/` dengan integritas hash SHA-256 yang identik 100%. File operasional di `backend/uploads` tidak disentuh.
4. **Analisis Safety Guard & Environment Test:**  
   Konfigurasi `backend/.env.test` telah diarahkan ke `madani_infosphere_revision1_test` dan `./uploads_test`. Analisis mendalam terhadap `testGuard.js` dan `backend/src/config/env.js` telah dilakukan untuk memastikan kesiapan isolasi pengujian.

---

## 2. DATABASE TARGET & SUMBER BACKUP

| Properti | Nilai Terverifikasi | Status |
|:---|:---|:---:|
| **Nama Database Target** | `madani_infosphere_revision1_test` | DIBUAT BARU |
| **Karakter & Collation** | `utf8mb4` / `utf8mb4_unicode_ci` | IDENTIK |
| **File Backup Sumber** | `backup_pre_revision1_20261031_163609.sql` | TERVERIFIKASI |
| **Ukuran File Backup** | 194.494 bytes | IDENTIK |
| **Checksum SHA-256 Backup** | `95DBC57D663109A350CEAC017F9D096EC6F6BEA52F8D93FF7FB5ACA6A7806290` | VALID |

---

## 3. HASIL IMPORT & MIGRASI RESMI

1. **Import Snapshot Basis Data:**
   - Command: `mysql -u root madani_infosphere_revision1_test < backup_pre_revision1_20261031_163609.sql`
   - Exit Code: `0`
   - Hasil: 14 tabel berhasil dibuat lengkap dengan data awal.
2. **Eksekusi Migrasi Soft Delete:**
   - File Migrasi: `backend/migrations/20261031_001_add_soft_delete_to_documents.sql`
   - Checksum SHA-256 Migrasi: `F558661EFF563F47ABB6DD9B87D77C7A78F92EE8B634D69EAE88C2B9BFF96FB4`
   - Exit Code: `0`
   - Hasil: Penambahan kolom `deleted_at`, `deleted_by`, FK `fk_documents_deleted_by`, dan indeks `idx_documents_deleted_at`.

---

## 4. VALIDASI STRUKTUR & DATA DATABASE TARGET

Kueri verifikasi langsung terhadap `madani_infosphere_revision1_test`:

```sql
SELECT 
  (SELECT COUNT(*) FROM documents) AS doc_count,
  (SELECT COUNT(*) FROM users) AS user_count,
  (SELECT COUNT(*) FROM roles) AS role_count,
  (SELECT COUNT(*) FROM document_tags) AS tag_rel_count,
  (SELECT COUNT(*) FROM document_index) AS index_count;
```

**Hasil Kueri:**
- `doc_count`: **5**
- `user_count`: **5**
- `role_count`: **3** (`1: Admin`, `2: Staff`, `3: Super Admin`)
- `tag_rel_count`: **6**
- `index_count`: **3.444**

**Status Kolom Soft Delete Dokumen:**
Seluruh 5 dokumen awal memiliki status awal bersih:
- `document_id 156`: `deleted_at = NULL`, `deleted_by = NULL`
- `document_id 238`: `deleted_at = NULL`, `deleted_by = NULL`
- `document_id 240`: `deleted_at = NULL`, `deleted_by = NULL`
- `document_id 297`: `deleted_at = NULL`, `deleted_by = NULL`
- `document_id 298`: `deleted_at = NULL`, `deleted_by = NULL`

**Validasi User & Role Super Admin:**
- `user_id = 1`: `full_name = 'Admin Madani'`, `role_id = 3` (**Super Admin**)
- `user_id = 11`: `full_name = 'ofiqs'`, `role_id = 1` (**Admin**)
- `user_id = 12`: `full_name = 'ramel'`, `role_id = 2` (**Staff**)
- `user_id = 20`: `full_name = 'ilham'`, `role_id = 2` (**Staff**)
- `user_id = 26`: `full_name = 'rama'`, `role_id = 2` (**Staff**)

---

## 5. VALIDASI BERKAS FIXTURE UPLOAD (SHA-256 CHECKSUM)

Seluruh 5 berkas dokumen dari direktori operasional telah disalin ke direktori pengujian terisolasi `backend/uploads_test/documents/2026/`. Integritas berkas diverifikasi menggunakan hash SHA-256:

| Nama File Fixture | Ukuran (Bytes) | SHA-256 Sumber (`backend/uploads/`) | SHA-256 Salinan (`backend/uploads_test/`) | Status |
|:---|:---:|:---:|:---:|:---:|
| `1b697202-4564-45b3-a0d8-108778904fcf.pdf` | 687.594 | `CB4C543740106D15...` | `CB4C543740106D15...` | **MATCH** |
| `43aec1ef-1349-415e-9822-a5c186b8207e.pdf` | 959.656 | `B16AD1D839B60A59...` | `B16AD1D839B60A59...` | **MATCH** |
| `a345f430-da88-498f-9c8f-d5600a2ae4eb.pdf` | 687.594 | `CB4C543740106D15...` | `CB4C543740106D15...` | **MATCH** |
| `af6cf691-00e6-4e2d-85c6-3ff9fe5ad39b.docx` | 3.493.677 | `9C208541D3AE499C...` | `9C208541D3AE499C...` | **MATCH** |
| `c9243e83-6304-4812-8ebd-34b55c6978a9.docx` | 44.246 | `17792051AD189E26...` | `17792051AD189E26...` | **MATCH** |

*Catatan: Tidak ada berkas sumber yang dipindahkan, diubah, atau dihapus.*

---

## 6. VALIDASI ENVIRONMENT TEST & SAFETY GUARD

### 6.1. Konfigurasi `backend/.env.test`
File `backend/.env.test` telah dikonfigurasi secara aman:
- `NODE_ENV=test`
- `PORT=4001`
- `DB_NAME=madani_infosphere_revision1_test`
- `UPLOAD_DIR=./uploads_test`

### 6.2. Evaluasi `backend/src/utils/testGuard.js` dan `backend/src/config/env.js`
Sesuai instruksi Bagian 6, dilakukan pemeriksaan terhadap implementasi proteksi:

1. **Temuan Keterbatasan pada `backend/src/config/env.js` (Baris 34-41):**
   Saat ini baris 34 memvalidasi:
   ```javascript
   if (process.env.DB_NAME && process.env.DB_NAME !== 'madani_infosphere_test') {
     process.exit(1);
   }
   ```
   Kode di atas melakukan *hardcode* nama database pengujian lama (`madani_infosphere_test`), sehingga mengeksekusi tes dengan `madani_infosphere_revision1_test` akan memicu `process.exit(1)`.
2. **Temuan Keterbatasan pada `backend/src/utils/testGuard.js`:**
   Saat ini `testGuard.js` mendefinisikan:
   ```javascript
   const REQUIRED_TEST_DB = 'madani_infosphere_test';
   const PROHIBITED_DEV_DB = 'madani_infosphere';
   ```
   Dan belum secara eksplisit mendaftar penolakan terhadap `madani_infosphere_backup_test` dan `madani_infosphere_test`.

### 6.3. Usulan Perubahan Terpisah untuk `testGuard.js` dan `env.js`:
Agar pengujian otomatis Phase 2.4C dapat berjalan pada database terisolasi baru `madani_infosphere_revision1_test` dengan proteksi fail-closed yang komprehensif, diusulkan perubahan terpisah berikut:

**A. Pada `backend/src/config/env.js`:**
```javascript
  const ALLOWED_TEST_DBS = ['madani_infosphere_revision1_test'];
  if (process.env.DB_NAME && !ALLOWED_TEST_DBS.includes(process.env.DB_NAME)) {
    console.error(
      `[env] FATAL: Mode test aktif, tetapi DB_NAME terkonfigurasi sebagai "${process.env.DB_NAME}".\n` +
        `       Pengujian backend DILARANG MUTLAK berjalan pada database selain "${ALLOWED_TEST_DBS.join(', ')}".\n` +
        `       Periksa backend/.env.test Anda.`
    );
    process.exit(1);
  }
```

**B. Pada `backend/src/utils/testGuard.js`:**
```javascript
const REQUIRED_TEST_DB = 'madani_infosphere_revision1_test';
const PROHIBITED_DBS = Object.freeze([
  'madani_infosphere',
  'madani_infosphere_backup_test',
  'madani_infosphere_test',
]);
```
Dengan validasi koneksi langsung (`SELECT DATABASE() AS active_db`) yang memastikan `PROHIBITED_DBS.includes(activeDb)` langsung melempar abort, dan hanya `activeDb === REQUIRED_TEST_DB` yang diizinkan lewat.

---

## 7. STATUS DATABASE LAIN

| Nama Database | Status Data & Skema | Keterangan |
|:---|:---|:---|
| `madani_infosphere` | **AMAN & TIDAK BERUBAH** | Database operasional/utama (5 dokumen, 5 user, role 3). |
| `madani_infosphere_backup_test` | **AMAN & TIDAK BERUBAH** | Database rehearsal Phase 1.2 (5 dokumen, 5 user, role 1 & 2). |
| `madani_infosphere_test` | **AMAN & TIDAK BERUBAH** | Database pengujian lama Modul 6 (0 dokumen, 4 user). |
| `madani_infosphere_revision1_test` | **TERSEDIA & TERVERIFIKASI** | Database terisolasi khusus Phase 2.4C (5 dokumen, 5 user, role 3, soft delete siap). |

---

## 8. STATUS GIT & DAFTAR FILE TERUBAH

- **Branch:** `feat/modul-10-auto-description`
- **File Konfigurasi yang Diperbarui:** `backend/.env.test` (diabaikan oleh git / gitignored).
- **File Fixture Baru:** `backend/uploads_test/documents/2026/*` (diabaikan oleh git / gitignored).
- **Working Tree Git:** Bersih, tidak ada file di luar lingkup yang diubah.

---

## 9. KELAYAKAN LINGKUNGAN PENGUJIAN UNTUK PHASE 2.4C

Lingkungan pengujian **DINYATAKAN LAYAK** untuk mengeksekusi 15 skenario pengujian (`TC-SD-01` s.d. `TC-SD-15`) pada **Phase 2.4C**, dengan catatan usulan pembaruan adaptasi `backend/src/config/env.js` dan `backend/src/utils/testGuard.js` (Bagian 6.3) disetujui untuk diterapkan.

---

## 10. STOP CONDITION

Sesuai instruksi:
- **TIDAK ADA PENGUJIAN MUTATIF ATAU 15 TEST CASE YANG DIJALANKAN.**
- Antigravity berhenti pada tahap ini dan menunggu persetujuan eksplisit pengguna sebelum melangkah ke **Phase 2.4C: Eksekusi 15 Test Case**.

