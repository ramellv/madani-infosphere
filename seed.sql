USE madani_infosphere;

-- ============================================================
-- SEED DATA — sesuaikan nama/isi sebelum dipakai produksi
-- ============================================================

INSERT INTO roles (role_id, role_name, description) VALUES
  (1, 'Admin', 'Mengelola dokumen lintas modul, Contact Person, dan Weekly Meeting tanpa akses Kelola Sistem'),
  (2, 'Staff', 'Akses lihat semua dokumen lintas program, hanya bisa edit dokumen milik sendiri'),
  (3, 'Super Admin', 'Akses penuh ke seluruh modul dokumen dan pengelolaan Kelola Sistem');

-- 4 Program + 4 section Knowledge Center + 3 section SOP & Guidelines
INSERT INTO sections (section_name, description, module) VALUES
  ('Hutan dan Iklim', NULL, 'program'),
  ('Komoditas Berkelanjutan', NULL, 'program'),
  ('Pembangunan Hijau', NULL, 'program'),
  ('Bio Energi', NULL, 'program'),
  ('Publikasi Internal', NULL, 'knowledge_center'),
  ('Media dan Komunikasi', NULL, 'knowledge_center'),
  ('Riset dan Laporan', NULL, 'knowledge_center'),
  ('Keuangan', NULL, 'sop'),
  ('HRGA', NULL, 'sop'),
  ('Komunikasi', NULL, 'sop'),
  ('Publikasi Eksternal', NULL, 'knowledge_center');

-- Contoh tipe dokumen — sesuaikan dengan temuan wawancara Anda
INSERT INTO categories (category_name, description) VALUES
  ('Workplan', NULL),
  ('Proposal', NULL),
  ('Report', NULL),
  ('Publikasi', NULL);

-- Divisi contoh: 4 divisi program (dihubungkan ke section) + 6 divisi non-program
INSERT INTO divisions (division_name, section_id) VALUES
  ('Tim Hutan dan Iklim', 1),
  ('Tim Komoditas Berkelanjutan', 2),
  ('Tim Pembangunan Hijau', 3),
  ('Tim Bio Energi', 4),
  ('Keuangan', NULL),
  ('General Affair', NULL),
  ('Komunikasi', NULL),
  ('Human Resources', NULL),
  ('Knowledge Management', NULL),
  ('Direksi', NULL);

-- Akun Super Admin bootstrap awal (instalasi baru) — GANTI hashed_password dengan hash bcrypt asli sebelum dipakai.
-- Contoh generate: node -e "console.log(require('bcryptjs').hashSync('password_anda', 10))"
INSERT INTO users (division_id, role_id, full_name, email, hashed_password, is_active) VALUES
  (9, 3, 'Admin Madani', 'superadmin@gmail.com', '$2b$10$hkve64yjqyUpukZm1OnK4.WVOJb4K3/NiftEoU3KyJtXvHs9ljJLe', 1);
