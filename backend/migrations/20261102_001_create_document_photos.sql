-- ==============================================================================
-- MIGRASI MULTI-PHOTO ATTACHMENT (PHASE 3A) — TABEL LAMPIRAN FOTO DOKUMEN
-- File: backend/migrations/20261102_001_create_document_photos.sql
-- Target: Database yang ditentukan secara eksplisit oleh koneksi pemanggil
--
-- Karakteristik Keselamatan & Idempotensi Terverifikasi (9-Point Deep Guard):
--   1. Tanpa pernyataan 'USE <database>' agar tidak salah sasaran lingkungan database.
--   2. Menggunakan dynamic SQL berbasis 'information_schema' sehingga script
--      aman dijalankan berulang kali (idempoten) tanpa memicu error "table already exists".
--   3. Pemeriksaan ketat dan mendalam (fail-closed): Jika tabel 'document_photos' sudah ada,
--      migrasi memverifikasi 9 titik integritas struktur:
--      a. Total jumlah kolom tepat 7.
--      b. Seluruh 7 nama kolom, tipe data, panjang karakter, dan unsignedness sesuai.
--      c. Nullability seluruh kolom ('is_nullable = NO') dan 'auto_increment' pada primary key.
--      d. Primary key pada 'photo_id'.
--      e. Foreign key 'fk_documentphoto_document' mengarah ke 'documents(document_id)'.
--      f. Aksi referensial 'ON DELETE CASCADE' dan 'ON UPDATE CASCADE'.
--      g. Indeks B-Tree 'idx_documentphotos_document_id' pada kolom 'document_id'.
--      h. Storage engine InnoDB.
--      i. Collation tabel 'utf8mb4_unicode_ci'.
--   4. Jika tabel sudah ada dan ke-9 titik struktur di atas valid -> No-op aman ('DO 0').
--   5. Jika tabel sudah ada namun struktur tidak valid (misal engine MyISAM, kolom kurang,
--      tipe data salah, tanpa FK/PK/Index) -> Gagal eksplisit (fail-closed) dan TIDAK
--      mencoba memperbaikinya secara otomatis.
--   6. Jika tabel belum ada -> Jalankan CREATE TABLE secara atomik.
--   7. Tidak mengubah, menyentuh, atau memodifikasi tabel 'documents' maupun tabel lainnya.
--   8. Tidak menyisipkan seed data atau memodifikasi data dokumen eksisting.
-- ==============================================================================

SET time_zone = '+00:00';

-- ------------------------------------------------------------------------------
-- 1. Evaluasi Keberadaan & Kompatibilitas 9-Titik Struktur secara Idempoten
-- ------------------------------------------------------------------------------

-- 1a. Cek keberadaan tabel
SET @table_exists := (
  SELECT COUNT(*)
  FROM information_schema.tables
  WHERE table_schema = DATABASE()
    AND table_name = 'document_photos'
);

-- 1b. Cek storage engine InnoDB dan collation utf8mb4_unicode_ci
SET @is_engine_and_collation_valid := (
  SELECT COUNT(*)
  FROM information_schema.tables
  WHERE table_schema = DATABASE()
    AND table_name = 'document_photos'
    AND ENGINE = 'InnoDB'
    AND TABLE_COLLATION = 'utf8mb4_unicode_ci'
);

-- 1c. Cek total jumlah kolom (harus tepat 7)
SET @total_columns_count := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'document_photos'
);

-- 1d. Cek detail tipe data, panjang, signedness, dan nullability ke-7 kolom
SET @valid_columns_count := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'document_photos'
    AND (
      (column_name = 'photo_id'    AND data_type = 'int'     AND is_nullable = 'NO' AND extra LIKE '%auto_increment%') OR
      (column_name = 'document_id' AND data_type = 'int'     AND is_nullable = 'NO') OR
      (column_name = 'file_path'   AND data_type = 'varchar' AND character_maximum_length = 500 AND is_nullable = 'NO') OR
      (column_name = 'file_name'   AND data_type = 'varchar' AND character_maximum_length = 255 AND is_nullable = 'NO') OR
      (column_name = 'file_type'   AND data_type = 'varchar' AND character_maximum_length = 100 AND is_nullable = 'NO') OR
      (column_name = 'file_size'   AND data_type = 'int'     AND column_type LIKE '%unsigned%' AND is_nullable = 'NO') OR
      (column_name = 'created_at'  AND data_type = 'timestamp' AND is_nullable = 'NO')
    )
);

-- 1e. Cek Primary Key pada photo_id
SET @has_valid_pk := (
  SELECT COUNT(*)
  FROM information_schema.key_column_usage
  WHERE table_schema = DATABASE()
    AND table_name = 'document_photos'
    AND constraint_name = 'PRIMARY'
    AND column_name = 'photo_id'
);

-- 1f. Cek Foreign Key fk_documentphoto_document menuju documents(document_id)
SET @has_valid_fk := (
  SELECT COUNT(*)
  FROM information_schema.key_column_usage
  WHERE table_schema = DATABASE()
    AND table_name = 'document_photos'
    AND constraint_name = 'fk_documentphoto_document'
    AND column_name = 'document_id'
    AND referenced_table_name = 'documents'
    AND referenced_column_name = 'document_id'
);

-- 1g. Cek aturan cascading ON DELETE CASCADE dan ON UPDATE CASCADE
SET @has_valid_cascade := (
  SELECT COUNT(*)
  FROM information_schema.referential_constraints
  WHERE constraint_schema = DATABASE()
    AND table_name = 'document_photos'
    AND constraint_name = 'fk_documentphoto_document'
    AND delete_rule = 'CASCADE'
    AND update_rule = 'CASCADE'
);

-- 1h. Cek Indeks B-Tree idx_documentphotos_document_id pada kolom document_id
SET @has_valid_index := (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'document_photos'
    AND index_name = 'idx_documentphotos_document_id'
    AND column_name = 'document_id'
);

-- 1i. Agregasi validitas struktur 9-titik (harus bernilai 1 jika tabel sudah ada dan valid)
SET @is_structure_valid := (
  @table_exists > 0
  AND @is_engine_and_collation_valid = 1
  AND @total_columns_count = 7
  AND @valid_columns_count = 7
  AND @has_valid_pk = 1
  AND @has_valid_fk = 1
  AND @has_valid_cascade = 1
  AND @has_valid_index = 1
);

-- ------------------------------------------------------------------------------
-- 2. Penentuan DDL Dinamis Berdasarkan Hasil Evaluasi
-- ------------------------------------------------------------------------------
-- Kasus A: Tabel belum ada (@table_exists = 0) -> Jalankan CREATE TABLE.
-- Kasus B: Tabel sudah ada dan seluruh 9 titik valid (@is_structure_valid = 1) -> No-op aman ('DO 0').
-- Kasus C: Tabel sudah ada tetapi struktur tidak valid -> Gagal eksplisit (fail-closed).
SET @sql_create_document_photos := CASE
  WHEN @table_exists = 0 THEN
    'CREATE TABLE document_photos (
      photo_id    INT AUTO_INCREMENT PRIMARY KEY,
      document_id INT NOT NULL,
      file_path   VARCHAR(500) NOT NULL,
      file_name   VARCHAR(255) NOT NULL,
      file_type   VARCHAR(100) NOT NULL,
      file_size   INT UNSIGNED NOT NULL,
      created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT fk_documentphoto_document
        FOREIGN KEY (document_id) REFERENCES documents (document_id)
        ON DELETE CASCADE ON UPDATE CASCADE,

      INDEX idx_documentphotos_document_id (document_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
  WHEN @is_structure_valid = 1 THEN
    'DO 0'
  ELSE
    'SELECT `ERROR: Tabel document_photos sudah ada tetapi strukturnya TIDAK SESUAI spesifikasi (kolom/tipe/PK/FK/Index/Engine inkompatibel)!` FROM information_schema.tables WHERE 1 = 0'
END;

PREPARE stmt_create_document_photos FROM @sql_create_document_photos;
EXECUTE stmt_create_document_photos;
DEALLOCATE PREPARE stmt_create_document_photos;

-- ==============================================================================
-- PANDUAN ROLLBACK / DOWN MIGRATION (UNTUK OPERATOR JIKA DIPERLUKAN PEMBATALAN)
-- ==============================================================================
-- Untuk membatalkan migrasi ini secara aman, jalankan perintah DDL berikut:
--
-- DROP TABLE IF EXISTS document_photos;
-- ==============================================================================

-- ==============================================================================
-- KUERI VERIFIKASI PASCA-EKSEKUSI (UNTUK OPERATOR / INSPEKSI MANUAL)
-- ==============================================================================
-- 1. Verifikasi keberadaan tabel, engine, dan collation:
--    SELECT table_name, engine, table_collation 
--    FROM information_schema.tables 
--    WHERE table_schema = DATABASE() AND table_name = 'document_photos';
--
-- 2. Verifikasi 7 kolom terdaftar lengkap dengan tipe data dan nullability:
--    SELECT column_name, column_type, is_nullable, column_default, extra 
--    FROM information_schema.columns 
--    WHERE table_schema = DATABASE() AND table_name = 'document_photos'
--    ORDER BY ordinal_position ASC;
--
-- 3. Verifikasi Foreign Key terikat ke documents(document_id):
--    SELECT constraint_name, column_name, referenced_table_name, referenced_column_name 
--    FROM information_schema.key_column_usage 
--    WHERE table_schema = DATABASE() AND table_name = 'document_photos' AND referenced_table_name IS NOT NULL;
--
-- 4. Verifikasi aturan referensial ON DELETE CASCADE:
--    SELECT constraint_name, delete_rule, update_rule 
--    FROM information_schema.referential_constraints 
--    WHERE constraint_schema = DATABASE() AND table_name = 'document_photos';
--
-- 5. Verifikasi Indeks B-Tree:
--    SELECT index_name, column_name, non_unique 
--    FROM information_schema.statistics 
--    WHERE table_schema = DATABASE() AND table_name = 'document_photos';
-- ==============================================================================
