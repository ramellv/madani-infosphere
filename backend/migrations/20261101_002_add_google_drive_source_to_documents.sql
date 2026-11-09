-- ==============================================================================
-- MIGRASI REVISI 3 — DUKUNGAN SUMBER DOKUMEN GOOGLE DRIVE (DOCS, SHEETS, SLIDES)
-- File: backend/migrations/20261101_002_add_google_drive_source_to_documents.sql
-- Target: Database yang ditentukan oleh koneksi pemanggil (madani_infosphere)
--
-- Karakteristik Keselamatan & Idempotensi:
--   1. Tanpa 'USE <database>' agar tidak salah sasaran lingkungan database.
--   2. Menggunakan dynamic SQL berbasis 'information_schema' sehingga aman dijalankan
--      berulang kali (idempoten) tanpa memicu error "duplicate column" atau constraint.
--   3. Kolom 'source_type' memiliki DEFAULT 'file' sehingga seluruh dokumen eksisting
--      secara otomatis tetap berstatus dokumen file lokal tanpa migrasi data manual.
--   4. Kolom 'external_url' berstatus NULLABLE ('DEFAULT NULL').
--   5. Kolom 'file_path', 'file_name', 'file_type', dan 'file_size' direlaksasi menjadi
--      NULLABLE ('DEFAULT NULL') agar dokumen eksternal Google Drive tidak dipaksa
--      menyimpan data tiruan/fiktif.
--   6. Ditambahkan indeks pada kolom 'source_type' untuk optimasi filter katalog.
-- ==============================================================================

SET time_zone = '+00:00';

-- ------------------------------------------------------------------------------
-- 1. Tambahkan kolom source_type ENUM('file', 'google_drive') secara idempoten.
-- ------------------------------------------------------------------------------
SET @has_col_source_type := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'source_type'
);

SET @sql_add_col_source_type := IF(
  @has_col_source_type = 0,
  "ALTER TABLE documents ADD COLUMN source_type ENUM('file', 'google_drive') NOT NULL DEFAULT 'file' AFTER category_id",
  'DO 0'
);

PREPARE stmt_add_col_source_type FROM @sql_add_col_source_type;
EXECUTE stmt_add_col_source_type;
DEALLOCATE PREPARE stmt_add_col_source_type;

-- ------------------------------------------------------------------------------
-- 2. Tambahkan kolom external_url VARCHAR(1000) secara idempoten.
-- ------------------------------------------------------------------------------
SET @has_col_external_url := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'external_url'
);

SET @sql_add_col_external_url := IF(
  @has_col_external_url = 0,
  'ALTER TABLE documents ADD COLUMN external_url VARCHAR(1000) NULL DEFAULT NULL AFTER file_path',
  'DO 0'
);

PREPARE stmt_add_col_external_url FROM @sql_add_col_external_url;
EXECUTE stmt_add_col_external_url;
DEALLOCATE PREPARE stmt_add_col_external_url;

-- ------------------------------------------------------------------------------
-- 3. Modifikasi kolom file fisik agar NULLABLE untuk dokumen Google Drive:
--    - file_path VARCHAR(500) NULL DEFAULT NULL
--    - file_name VARCHAR(255) NULL DEFAULT NULL
--    - file_type VARCHAR(100) NULL DEFAULT NULL
--    - file_size INT UNSIGNED NULL DEFAULT NULL
-- ------------------------------------------------------------------------------
SET @is_file_path_nullable := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'file_path'
    AND is_nullable = 'YES'
);

SET @sql_mod_file_path := IF(
  @is_file_path_nullable = 0,
  'ALTER TABLE documents MODIFY COLUMN file_path VARCHAR(500) NULL DEFAULT NULL',
  'DO 0'
);

PREPARE stmt_mod_file_path FROM @sql_mod_file_path;
EXECUTE stmt_mod_file_path;
DEALLOCATE PREPARE stmt_mod_file_path;

SET @is_file_name_nullable := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'file_name'
    AND is_nullable = 'YES'
);

SET @sql_mod_file_name := IF(
  @is_file_name_nullable = 0,
  'ALTER TABLE documents MODIFY COLUMN file_name VARCHAR(255) NULL DEFAULT NULL',
  'DO 0'
);

PREPARE stmt_mod_file_name FROM @sql_mod_file_name;
EXECUTE stmt_mod_file_name;
DEALLOCATE PREPARE stmt_mod_file_name;

SET @is_file_type_nullable := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'file_type'
    AND is_nullable = 'YES'
);

SET @sql_mod_file_type := IF(
  @is_file_type_nullable = 0,
  'ALTER TABLE documents MODIFY COLUMN file_type VARCHAR(100) NULL DEFAULT NULL',
  'DO 0'
);

PREPARE stmt_mod_file_type FROM @sql_mod_file_type;
EXECUTE stmt_mod_file_type;
DEALLOCATE PREPARE stmt_mod_file_type;

SET @is_file_size_nullable := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND column_name = 'file_size'
    AND is_nullable = 'YES'
);

SET @sql_mod_file_size := IF(
  @is_file_size_nullable = 0,
  'ALTER TABLE documents MODIFY COLUMN file_size INT UNSIGNED NULL DEFAULT NULL',
  'DO 0'
);

PREPARE stmt_mod_file_size FROM @sql_mod_file_size;
EXECUTE stmt_mod_file_size;
DEALLOCATE PREPARE stmt_mod_file_size;

-- ------------------------------------------------------------------------------
-- 4. Tambahkan indeks idx_documents_source_type secara idempoten.
-- ------------------------------------------------------------------------------
SET @has_idx_source_type := (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'documents'
    AND index_name = 'idx_documents_source_type'
);

SET @sql_add_idx_source_type := IF(
  @has_idx_source_type = 0,
  'CREATE INDEX idx_documents_source_type ON documents (source_type)',
  'DO 0'
);

PREPARE stmt_add_idx_source_type FROM @sql_add_idx_source_type;
EXECUTE stmt_add_idx_source_type;
DEALLOCATE PREPARE stmt_add_idx_source_type;

