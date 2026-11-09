-- ==============================================================================
-- MIGRASI REVISI 2 (PHASE 2.1) — TABEL LOG AKTIVITAS (AUDIT TRAIL)
-- File: backend/migrations/20261101_001_create_activity_logs.sql
-- Target: Database yang ditentukan secara eksplisit oleh koneksi pemanggil
--
-- Karakteristik Keselamatan & Idempotensi:
--   1. Tanpa pernyataan 'USE <database>' agar tidak salah sasaran lingkungan database.
--   2. Menggunakan dynamic SQL berbasis 'information_schema' sehingga script
--      aman dijalankan berulang kali (idempoten) tanpa memicu error "table already exists".
--   3. Pemeriksaan ketat: jika tabel 'activity_logs' sudah ada namun memiliki jumlah
--      kolom yang tidak lengkap/berbeda, script gagal secara eksplisit (fail-closed)
--      dan TIDAK menyembunyikan inkonsistensi struktur.
--   4. Menggunakan tipe BIGINT AUTO_INCREMENT untuk primary key agar aman menampung
--      pertumbuhan data audit jangka panjang tanpa batas retensi (DECISION-2D).
--   5. Kolom snapshot ('actor_name_snapshot', 'actor_email_snapshot', 'actor_role_snapshot')
--      menjamin integritas riwayat masa lalu (non-repudiation) sekalipun profil akun
--      diubah atau dihapus di kemudian hari.
--   6. Foreign key 'user_id' menggunakan 'ON DELETE SET NULL ON UPDATE CASCADE'
--      agar baris log audit tidak hilang saat akun pengguna dihapus.
--   7. Menyediakan 4 indeks terarah untuk menjamin performa kueri paginasi dan filter
--      Super Admin tetap O(log n) tanpa beban berlebih pada operasi tulis.
--   8. Tidak mengubah, menyentuh, atau memodifikasi tabel lain dalam database.
--   9. Tidak menyisipkan seed data atau memodifikasi data dokumen/pengguna.
-- ==============================================================================

SET time_zone = '+00:00';

-- ------------------------------------------------------------------------------
-- 1. Evaluasi Keberadaan & Kompatibilitas Tabel activity_logs secara Idempoten
-- ------------------------------------------------------------------------------
SET @table_exists := (
  SELECT COUNT(*)
  FROM information_schema.tables
  WHERE table_schema = DATABASE()
    AND table_name = 'activity_logs'
);

SET @expected_columns_count := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'activity_logs'
    AND column_name IN (
      'activity_log_id',
      'user_id',
      'actor_name_snapshot',
      'actor_email_snapshot',
      'actor_role_snapshot',
      'action',
      'entity_type',
      'entity_id',
      'description',
      'metadata',
      'ip_address',
      'user_agent',
      'created_at'
    )
);

-- Menentukan pernyataan SQL yang akan dieksekusi:
-- - Kasus A: Tabel belum ada (@table_exists = 0) -> Jalankan CREATE TABLE.
-- - Kasus B: Tabel sudah ada dan memiliki 13 kolom yang sesuai (@table_exists > 0 AND @expected_columns_count = 13) -> No-op aman ('DO 0').
-- - Kasus C: Tabel sudah ada tetapi strukturnya tidak kompatibel (@table_exists > 0 AND @expected_columns_count <> 13) -> Gagal eksplisit.
SET @sql_create_activity_logs := CASE
  WHEN @table_exists = 0 THEN
    'CREATE TABLE activity_logs (
      activity_log_id       BIGINT AUTO_INCREMENT PRIMARY KEY,
      user_id               INT(11) NULL DEFAULT NULL,
      actor_name_snapshot   VARCHAR(150) NULL DEFAULT NULL,
      actor_email_snapshot  VARCHAR(255) NULL DEFAULT NULL,
      actor_role_snapshot   VARCHAR(50) NULL DEFAULT NULL,
      action                VARCHAR(50) NOT NULL,
      entity_type           VARCHAR(50) NOT NULL,
      entity_id             INT(11) NULL DEFAULT NULL,
      description           VARCHAR(255) NOT NULL,
      metadata              JSON NULL DEFAULT NULL,
      ip_address            VARCHAR(45) NULL DEFAULT NULL,
      user_agent            VARCHAR(255) NULL DEFAULT NULL,
      created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT fk_activity_logs_user
        FOREIGN KEY (user_id) REFERENCES users (user_id)
        ON DELETE SET NULL ON UPDATE CASCADE,

      INDEX idx_activity_logs_created_at (created_at DESC),
      INDEX idx_activity_logs_user_created (user_id, created_at DESC),
      INDEX idx_activity_logs_action_created (action, created_at DESC),
      INDEX idx_activity_logs_entity (entity_type, entity_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
  WHEN @table_exists > 0 AND @expected_columns_count = 13 THEN
    'DO 0'
  ELSE
    'SELECT `ERROR: Tabel activity_logs sudah ada dengan struktur kolom yang tidak kompatibel!` FROM information_schema.tables WHERE 1 = 0'
END;

PREPARE stmt_create_activity_logs FROM @sql_create_activity_logs;
EXECUTE stmt_create_activity_logs;
DEALLOCATE PREPARE stmt_create_activity_logs;

-- ------------------------------------------------------------------------------
-- 2. Kueri Verifikasi Pasca-Eksekusi untuk Operator (Manual Verification Queries)
--    (Lihat dokumentasi docs/REVISION_2_PHASE_2_1_MIGRATION_DESIGN_REPORT.md)
-- ------------------------------------------------------------------------------

