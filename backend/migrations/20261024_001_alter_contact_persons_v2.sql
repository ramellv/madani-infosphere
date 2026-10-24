-- ==============================================================================
-- MIGRASI MODUL 8 V2 — PENYESUAIAN FIELD CONTACT PERSON
-- Target: Database yang ditentukan secara eksplisit oleh koneksi pemanggil
-- Catatan: Tanpa pernyataan USE agar tidak memicu salah sasaran database.
-- ==============================================================================

-- 1. Perluas kapasitas phone dari VARCHAR(15) menjadi VARCHAR(16)
ALTER TABLE contact_persons
  MODIFY COLUMN phone VARCHAR(16) NULL;

-- 2. Tambahkan kolom baru (seluruhnya NULL untuk kompatibilitas data lama)
ALTER TABLE contact_persons
  ADD COLUMN IF NOT EXISTS category VARCHAR(30) NULL AFTER position,
  ADD COLUMN IF NOT EXISTS classification VARCHAR(30) NULL AFTER category,
  ADD COLUMN IF NOT EXISTS country CHAR(2) NULL AFTER email;
