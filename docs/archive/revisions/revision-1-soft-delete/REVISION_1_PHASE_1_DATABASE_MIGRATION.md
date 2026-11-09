# DOKUMENTASI IMPLEMENTASI DATABASE MIGRATION
## REVISI 1 (PHASE 1): SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

**Proyek:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Dokumen:** `docs/REVISION_1_PHASE_1_DATABASE_MIGRATION.md`  
**File Migration:** [`backend/migrations/20261031_001_add_soft_delete_to_documents.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261031_001_add_soft_delete_to_documents.sql)  
**Target Basis Data:** `madani_infosphere` (MariaDB 10.4.32 / XAMPP)  
**Status Eksekusi:** **PENDING OPERATOR APPROVAL** (File migrasi telah dibuat dan ditinjau secara statis; belum dieksekusi pada database mana pun).

---

## 1. STRUKTUR DATABASE SEBELUM PERUBAHAN (BASELINE)

Pemeriksaan aktual terhadap basis data `madani_infosphere` per 31 Oktober 2026 menunjukkan kondisi awal tabel `documents` dan `users`:

### 1.1 Tabel `documents`
- **Total Kolom:** 16 kolom.
- **Kolom Utama:**
  - `document_id`: `INT(11) NOT NULL AUTO_INCREMENT` (Primary Key).
  - `user_id`: `INT(11) NOT NULL` (Foreign Key ke `users.user_id`).
  - `section_id`: `INT(11) NOT NULL` (Foreign Key ke `sections.section_id`).
  - `category_id`: `INT(11) NOT NULL` (Foreign Key ke `categories.category_id`).
  - `title`: `VARCHAR(255) NOT NULL`.
  - `file_path`: `VARCHAR(500) NOT NULL`.
  - `file_name`: `VARCHAR(255) NOT NULL`.
  - `file_type`: `VARCHAR(100) NOT NULL`.
  - `file_size`: `INT(10) UNSIGNED NOT NULL`.
  - `index_status`: `ENUM('pending','indexed','failed','no_text') NOT NULL DEFAULT 'pending'`.
  - `module`: `ENUM('program','knowledge_center','sop') NOT NULL`.
  - `year`: `YEAR(4) NOT NULL`.
  - `references_link`: `VARCHAR(255) NULL`.
  - `created_at`: `TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`.
  - `updated_at`: `TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`.
- **Indeks Saat Ini:**
  - `PRIMARY KEY (document_id)`
  - `KEY fk_document_mengungga_user (user_id)`
  - `KEY fk_document_menghasil_sections (section_id)`
  - `KEY fk_document_mengelomp_category (category_id)`
  - `KEY idx_documents_module (module)`
  - `KEY idx_documents_year (year)`
- **Data Aktual:** Tercatat **5 dokumen aktif**, seluruhnya berstatus aktif tanpa penanda penghapusan apa pun.
- **Konfirmasi Ketiadaan Kolom/Indeks Baru:** Kolom `deleted_at`, `deleted_by`, constraint `fk_documents_deleted_by`, dan indeks `idx_documents_deleted_at` **terverifikasi belum ada di database**.

### 1.2 Tabel `users`
- Kolom acuan foreign key `users.user_id` berjenis: `INT(11) NOT NULL AUTO_INCREMENT` (Primary Key).

---

## 2. MIGRATION SQL LENGKAP (UP & DOWN)

### 2.1 Migration UP Script
**File:** `backend/migrations/20261031_001_add_soft_delete_to_documents.sql`

```sql
-- ==============================================================================
-- MIGRASI REVISI 1 (PHASE 1) — SOFT DELETE & RESTORE DOKUMEN METADATA
-- File: backend/migrations/20261031_001_add_soft_delete_to_documents.sql
-- Target: Database yang ditentukan secara eksplisit oleh koneksi pemanggil (madani_infosphere)
--
-- Karakteristik Keselamatan & Idempotensi:
--   1. Tanpa pernyataan 'USE <database>' agar tidak salah sasaran lingkungan database.
--   2. Menggunakan dynamic SQL berbasis 'information_schema' sehingga script
--      aman dijalankan berulang kali (idempoten) tanpa memicu error "duplicate column".
--   3. Kolom baru berstatus NULLABLE ('DEFAULT NULL') sehingga seluruh data dokumen
--      yang sudah ada tetap berstatus dokumen aktif tanpa perubahan nilai.
--   4. Foreign key 'deleted_by' menggunakan 'ON DELETE SET NULL ON UPDATE CASCADE'
--      agar jika akun pengguna yang menghapus dokumen dihapus di kemudian hari,
--      catatan waktu penghapusan dokumen ('deleted_at') tidak hilang.
--   5. Tidak menghapus, memodifikasi, atau memicu cascade pada tabel 'document_tags'
--      maupun 'document_index'.
--   6. Tidak memengaruhi berkas fisik pada filesystem server.
-- ==============================================================================

SET time_zone = '+00:00';

-- ------------------------------------------------------------------------------
-- 1. Tambahkan kolom deleted_at pada tabel documents secara idempoten.
--    - Bernilai NULL untuk dokumen aktif.
--    - Bernilai DATETIME (UTC) saat dokumen dipindahkan ke tempat sampah.
-- ------------------------------------------------------------------------------
SET @has_col_deleted_at := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'deleted_at'
);

SET @sql_add_col_deleted_at := IF(
  @has_col_deleted_at = 0,
  'ALTER TABLE documents ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL AFTER updated_at',
  'DO 0'
);

PREPARE stmt_add_col_deleted_at FROM @sql_add_col_deleted_at;
EXECUTE stmt_add_col_deleted_at;
DEALLOCATE PREPARE stmt_add_col_deleted_at;

-- ------------------------------------------------------------------------------
-- 2. Tambahkan kolom deleted_by pada tabel documents secara idempoten.
--    - Menyimpan user_id aktor yang melakukan penghapusan (Admin / Super Admin).
-- ------------------------------------------------------------------------------
SET @has_col_deleted_by := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'deleted_by'
);

SET @sql_add_col_deleted_by := IF(
  @has_col_deleted_by = 0,
  'ALTER TABLE documents ADD COLUMN deleted_by INT(11) NULL DEFAULT NULL AFTER deleted_at',
  'DO 0'
);

PREPARE stmt_add_col_deleted_by FROM @sql_add_col_deleted_by;
EXECUTE stmt_add_col_deleted_by;
DEALLOCATE PREPARE stmt_add_col_deleted_by;

-- ------------------------------------------------------------------------------
-- 3. Tambahkan foreign key fk_documents_deleted_by ke tabel users(user_id).
--    - ON DELETE SET NULL: Menjamin audit trail tidak hilang jika user dihapus.
--    - ON UPDATE CASCADE: Menjaga konsistensi jika user_id diperbarui.
-- ------------------------------------------------------------------------------
SET @has_fk_deleted_by := (
  SELECT COUNT(*)
  FROM information_schema.table_constraints
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND constraint_name = 'fk_documents_deleted_by'
);

SET @sql_add_fk_deleted_by := IF(
  @has_fk_deleted_by = 0,
  'ALTER TABLE documents ADD CONSTRAINT fk_documents_deleted_by FOREIGN KEY (deleted_by) REFERENCES users (user_id) ON DELETE SET NULL ON UPDATE CASCADE',
  'DO 0'
);

PREPARE stmt_add_fk_deleted_by FROM @sql_add_fk_deleted_by;
EXECUTE stmt_add_fk_deleted_by;
DEALLOCATE PREPARE stmt_add_fk_deleted_by;

-- ------------------------------------------------------------------------------
-- 4. Tambahkan index idx_documents_deleted_at pada kolom deleted_at.
--    - Mengoptimalkan kueri katalog aktif: WHERE deleted_at IS NULL.
--    - Mengoptimalkan kueri sampah Super Admin: WHERE deleted_at IS NOT NULL.
-- ------------------------------------------------------------------------------
SET @has_idx_deleted_at := (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND index_name = 'idx_documents_deleted_at'
);

SET @sql_add_idx_deleted_at := IF(
  @has_idx_deleted_at = 0,
  'ALTER TABLE documents ADD INDEX idx_documents_deleted_at (deleted_at)',
  'DO 0'
);

PREPARE stmt_add_idx_deleted_at FROM @sql_add_idx_deleted_at;
EXECUTE stmt_add_idx_deleted_at;
DEALLOCATE PREPARE stmt_add_idx_deleted_at;
```

---

### 2.2 Migration DOWN Script (Rollback Script)

Script pemulihan konseptual jika migrasi perlu dibatalkan:

```sql
-- ==============================================================================
-- ROLLBACK SCRIPT (DOWN) — REVISI 1 (PHASE 1)
-- Target: madani_infosphere
-- ==============================================================================

SET time_zone = '+00:00';

-- 1. Hapus Foreign Key jika ada
SET @has_fk_deleted_by := (
  SELECT COUNT(*)
  FROM information_schema.table_constraints
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND constraint_name = 'fk_documents_deleted_by'
);

SET @sql_drop_fk := IF(
  @has_fk_deleted_by > 0,
  'ALTER TABLE documents DROP FOREIGN KEY fk_documents_deleted_by',
  'DO 0'
);

PREPARE stmt_drop_fk FROM @sql_drop_fk;
EXECUTE stmt_drop_fk;
DEALLOCATE PREPARE stmt_drop_fk;

-- 2. Hapus Index jika ada
SET @has_idx_deleted_at := (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND index_name = 'idx_documents_deleted_at'
);

SET @sql_drop_idx := IF(
  @has_idx_deleted_at > 0,
  'ALTER TABLE documents DROP INDEX idx_documents_deleted_at',
  'DO 0'
);

PREPARE stmt_drop_idx FROM @sql_drop_idx;
EXECUTE stmt_drop_idx;
DEALLOCATE PREPARE stmt_drop_idx;

-- 3. Hapus Kolom deleted_by jika ada
SET @has_col_deleted_by := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'deleted_by'
);

SET @sql_drop_col_del_by := IF(
  @has_col_deleted_by > 0,
  'ALTER TABLE documents DROP COLUMN deleted_by',
  'DO 0'
);

PREPARE stmt_drop_col_del_by FROM @sql_drop_col_del_by;
EXECUTE stmt_drop_col_del_by;
DEALLOCATE PREPARE stmt_drop_col_del_by;

-- 4. Hapus Kolom deleted_at jika ada
SET @has_col_deleted_at := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'deleted_at'
);

SET @sql_drop_col_del_at := IF(
  @has_col_deleted_at > 0,
  'ALTER TABLE documents DROP COLUMN deleted_at',
  'DO 0'
);

PREPARE stmt_drop_col_del_at FROM @sql_drop_col_del_at;
EXECUTE stmt_drop_col_del_at;
DEALLOCATE PREPARE stmt_drop_col_del_at;
```

---

## 3. PENJELASAN SETIAP PERUBAHAN SKEMA

1. **`deleted_at DATETIME NULL DEFAULT NULL AFTER updated_at`:**
   - Ditempatkan setelah kolom `updated_at` agar struktur logis audit metadata berurutan (`created_at` $\rightarrow$ `updated_at` $\rightarrow$ `deleted_at`).
   - Sifat `NULL DEFAULT NULL` menjamin seluruh 5 dokumen yang sudah ada saat ini otomatis bernilai `NULL`, yang menandakan dokumen berstatus aktif tanpa perlu memodifikasi baris data lama.
2. **`deleted_by INT(11) NULL DEFAULT NULL AFTER deleted_at`:**
   - Menyimpan `user_id` akun Admin atau Super Admin yang memindahkan dokumen ke tempat sampah.
   - Bernilai `NULL` saat dokumen aktif atau setelah dokumen dipulihkan (*restored*).
3. **`CONSTRAINT fk_documents_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(user_id)`:**
   - Memastikan hanya `user_id` valid yang dapat dicatat sebagai aktor penghapus.
4. **`INDEX idx_documents_deleted_at (deleted_at)`:**
   - Indeks krusial untuk performa query katalog: `WHERE deleted_at IS NULL` dan query sampah: `WHERE deleted_at IS NOT NULL`.

---

## 4. ANALISIS DAMPAK FOREIGN KEY TERHADAP INTEGRITAS DATA

Penggunaan aturan referensial pada foreign key:
```sql
ON DELETE SET NULL ON UPDATE CASCADE
```
memberikan dua perlindungan integritas krusial:
1. **Perlindungan Terhadap Penghapusan Akun Pengguna:**  
   Jika seorang Super Admin menghapus akun Admin yang pernah menghapus dokumen, penetapan `ON DELETE SET NULL` memastikan nilai `deleted_by` pada baris dokumen terhapus berubah menjadi `NULL` tanpa memicu penghapusan dokumen secara kaskade (`CASCADE`), dan tanpa menggagalkan proses penghapusan akun (`RESTRICT`). Catatan waktu penghapusan (`deleted_at`) tetap tersimpan utuh.
2. **Perlindungan Terhadap Perubahan User ID:**  
   `ON UPDATE CASCADE` menjamin jika ID pengguna diperbarui, nilai `deleted_by` akan sinkron secara otomatis.

---

## 5. STRATEGI ROLLBACK & MITIGASI DATA

1. **Keamanan Tanpa Data Loss:**  
   Karena migrasi ini murni bersifat penambahan kolom nullable (`ADD COLUMN ... DEFAULT NULL`), pembatalan migrasi menggunakan script DOWN dijamin aman dan tidak akan merusak relasi foreign key lain (`fk_document_mengungga_user`, `fk_document_menghasil_sections`, `fk_document_mengelomp_category`).
2. **Kesiapan Backup Terverifikasi:**  
   Cadangan basis data utama `backup_pre_tahap1_20261030.sql` (194.366 bytes) dan basis data pengujian `madani_infosphere_backup_test` tersedia dan terbukti dapat dipulihkan kapan saja bila terjadi kegagalan perangkat keras atau lingkungan.

---

## 6. VALIDASI KOMPATIBILITAS MARIADB

1. **Versi Target:** MariaDB 10.4.32 (paket XAMPP lokal).
2. **Dukungan Sintaks:**
   - Perintah `SET time_zone = '+00:00'` didukung penuh.
   - Pengecekan skema melalui kueri `information_schema.columns`, `information_schema.table_constraints`, dan `information_schema.statistics` bekerja optimal pada MariaDB 10.x.
   - Dynamic statement (`PREPARE`, `EXECUTE`, `DEALLOCATE PREPARE`) didukung native pada MariaDB.
   - Penggunaan fallback `'DO 0'` ketika objek skema sudah ada mencegah terjadinya error fatal MySQL/MariaDB (`Error 1060: Duplicate column name` atau `Error 1061: Duplicate key name`).

---

## 7. STATUS EKSEKUSI MIGRATION

* **Status Saat Ini:** **BELUM DIJALANKAN (PENDING APPROVAL)**.
* Sesuai batasan operasional pada prompt:  
  *"JANGAN langsung menjalankan migration terhadap database utama. Tunggu persetujuan eksplisit sebelum menjalankan migration."*
* Tidak ada mutasi DDL atau DML yang dilakukan terhadap database `madani_infosphere`, `madani_infosphere_backup_test`, maupun `madani_infosphere_test`.

---

## 8. RISIKO YANG MASIH PERLU DIPERHATIKAN

1. **Kebutuhan Eksekusi Backend Menyusul:**  
   Setelah migrasi ini diterapkan nanti, backend Express dan Search Service FastAPI belum langsung memfilter kolom `deleted_at` sampai Fase 2 dan Fase 3 implementasi kode selesai dikerjakan.
2. **Konsistensi Tanggal UTC:**  
   Backend Express wajib selalu menggunakan fungsi waktu UTC (`UTC_TIMESTAMP()` pada MariaDB atau `new Date().toISOString()`) saat mengisi `deleted_at`.
3. **Pemberitahuan kepada Operator:**  
   Eksekusi migrasi hanya boleh dilakukan setelah operator menyetujui script SQL di atas secara eksplisit.

