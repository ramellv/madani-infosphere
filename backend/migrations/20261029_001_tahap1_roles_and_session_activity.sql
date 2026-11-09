-- ==============================================================================
-- MIGRASI TAHAP 1 (SUB-TAHAP 1A) — ROLE SUPER ADMIN & AKTIVITAS SESI
-- Target: Database yang ditentukan secara eksplisit oleh koneksi pemanggil
-- Catatan Keselamatan:
--   1. Tanpa pernyataan USE agar tidak memicu salah sasaran database.
--   2. Tidak menghapus tabel, kolom, foreign key, maupun data yang sudah ada.
--   3. Tidak mengubah role atau password akun pengguna yang sudah terdaftar
--      (promosi akun Super Admin dilakukan terpisah pada Sub-Tahap 1B).
--   4. Menggunakan zona waktu sesi UTC (+00:00) agar inisialisasi nilai awal
--      sessions.last_activity_at konsisten dengan backend (db/pool.js).
--
-- Pemeriksaan Pra-Eksekusi yang Disarankan bagi Operator:
--   SELECT role_id, role_name, description FROM roles ORDER BY role_id ASC;
--   SHOW COLUMNS FROM sessions;
--   SHOW INDEX FROM sessions;
-- ==============================================================================

SET time_zone = '+00:00';

-- ------------------------------------------------------------------------------
-- 1. Tambahkan constraint UNIQUE pada roles(role_name) secara idempoten.
--    Jika terdapat duplikasi role_name pada data lama, langkah ini akan gagal
--    secara aman (fail-closed) sebelum penyisipan role baru dilakukan.
-- ------------------------------------------------------------------------------
SET @has_uq_roles_name := (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'roles'
    AND index_name = 'uq_roles_role_name'
);

SET @sql_add_uq_roles_name := IF(
  @has_uq_roles_name = 0,
  'ALTER TABLE roles ADD CONSTRAINT uq_roles_role_name UNIQUE (role_name)',
  'DO 0'
);

PREPARE stmt_add_uq_roles_name FROM @sql_add_uq_roles_name;
EXECUTE stmt_add_uq_roles_name;
DEALLOCATE PREPARE stmt_add_uq_roles_name;

-- ------------------------------------------------------------------------------
-- 2. Tambahkan role 'Super Admin' dengan role_id = 3.
--    Perlindungan benturan (collision guard):
--    - Jika (role_id = 3 DAN role_name = 'Super Admin') sudah ada -> no-op aman.
--    - Jika role_id = 3 sudah dipakai role lain -> gagal dengan Duplicate PRIMARY.
--    - Jika role_name = 'Super Admin' sudah ada dengan role_id <> 3 -> gagal
--      dengan Duplicate key 'uq_roles_role_name'.
-- ------------------------------------------------------------------------------
INSERT INTO roles (role_id, role_name, description)
SELECT
  3,
  'Super Admin',
  'Akses penuh ke seluruh modul dokumen dan pengelolaan Kelola Sistem'
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1
  FROM roles
  WHERE role_id = 3
    AND role_name = 'Super Admin'
);

-- ------------------------------------------------------------------------------
-- 3. Perbarui deskripsi default role 'Admin' (role_id = 1) secara non-destruktif
--    hanya apabila masih menggunakan teks seed lama atau bernilai NULL.
--    ID dan nama role Admin (1) serta Staff (2) tidak diubah.
-- ------------------------------------------------------------------------------
UPDATE roles
SET description = 'Mengelola dokumen lintas modul, Contact Person, dan Weekly Meeting tanpa akses Kelola Sistem'
WHERE role_id = 1
  AND role_name = 'Admin'
  AND (
    description IS NULL
    OR description = 'Akses penuh ke seluruh modul dan pengelolaan data referensi'
  );

-- ------------------------------------------------------------------------------
-- 4. Tambahkan kolom last_activity_at pada tabel sessions secara idempoten.
--    - Pada eksekusi pertama, baris sesi yang sudah ada diinisialisasi ke waktu
--      UTC saat ini (berkat SET time_zone = '+00:00') sehingga sesi aktif tidak
--      terputus mendadak, dan kode lama tetap kompatibel lewat DEFAULT.
--    - Pada eksekusi ulang, kolom tidak ditimpa sehingga timestamp aktivitas
--      yang sudah tercatat tetap utuh.
-- ------------------------------------------------------------------------------
SET @has_last_activity_col := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'sessions'
    AND column_name = 'last_activity_at'
);

SET @sql_add_last_activity_col := IF(
  @has_last_activity_col = 0,
  'ALTER TABLE sessions ADD COLUMN last_activity_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER created_at',
  'DO 0'
);

PREPARE stmt_add_last_activity_col FROM @sql_add_last_activity_col;
EXECUTE stmt_add_last_activity_col;
DEALLOCATE PREPARE stmt_add_last_activity_col;

-- ------------------------------------------------------------------------------
-- 5. Tambahkan index idx_sessions_token_hash pada sessions(token_hash) secara
--    idempoten untuk mengoptimalkan pencarian dan pencabutan sesi.
-- ------------------------------------------------------------------------------
SET @has_sessions_token_hash_idx := (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'sessions'
    AND index_name = 'idx_sessions_token_hash'
);

SET @sql_add_sessions_token_hash_idx := IF(
  @has_sessions_token_hash_idx = 0,
  'ALTER TABLE sessions ADD INDEX idx_sessions_token_hash (token_hash)',
  'DO 0'
);

PREPARE stmt_add_sessions_token_hash_idx FROM @sql_add_sessions_token_hash_idx;
EXECUTE stmt_add_sessions_token_hash_idx;
DEALLOCATE PREPARE stmt_add_sessions_token_hash_idx;

