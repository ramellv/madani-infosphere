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

-- ------------------------------------------------------------------------------
-- 5. Kueri Verifikasi Pasca-Eksekusi untuk Operator:
--    SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT
--    FROM information_schema.columns
--    WHERE table_schema = DATABASE() AND table_name = 'documents'
--      AND column_name IN ('deleted_at', 'deleted_by');
--
--    SELECT CONSTRAINT_NAME, REFERENCED_TABLE_NAME, DELETE_RULE
--    FROM information_schema.referential_constraints
--    WHERE constraint_schema = DATABASE() AND table_name = 'documents'
--      AND constraint_name = 'fk_documents_deleted_by';
--
--    SELECT INDEX_NAME, COLUMN_NAME
--    FROM information_schema.statistics
--    WHERE table_schema = DATABASE() AND table_name = 'documents'
--      AND index_name = 'idx_documents_deleted_at';
-- ------------------------------------------------------------------------------

