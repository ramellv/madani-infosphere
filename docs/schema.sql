-- ============================================================
-- Madani Infosphere — Database Schema
-- Generated from finalized CDM/PDM (Sept 2026)
-- Engine: MySQL 8.x, InnoDB, utf8mb4
-- ============================================================

CREATE DATABASE IF NOT EXISTS madani_infosphere
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE madani_infosphere;

SET FOREIGN_KEY_CHECKS = 0;

-- ------------------------------------------------------------
-- 1. Master / reference tables (no dependencies)
-- ------------------------------------------------------------

CREATE TABLE roles (
  role_id     INT AUTO_INCREMENT PRIMARY KEY,
  role_name   VARCHAR(100) NOT NULL,
  description TEXT,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE sections (
  section_id   INT AUTO_INCREMENT PRIMARY KEY,
  section_name VARCHAR(150) NOT NULL,
  description  TEXT,
  module       ENUM('program', 'knowledge_center', 'sop') NOT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE categories (
  category_id   INT AUTO_INCREMENT PRIMARY KEY,
  category_name VARCHAR(100) NOT NULL,
  description   TEXT,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE tags (
  tag_id     INT AUTO_INCREMENT PRIMARY KEY,
  tag_name   VARCHAR(100) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 2. Org structure (depends on sections)
-- ------------------------------------------------------------

CREATE TABLE divisions (
  division_id   INT AUTO_INCREMENT PRIMARY KEY,
  division_name VARCHAR(100) NOT NULL,
  section_id    INT NULL,                 -- nullable: only divisions tied to a Program section have this set
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_division_menangani_section
    FOREIGN KEY (section_id) REFERENCES sections(section_id)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 3. Users (depends on roles, divisions)
-- ------------------------------------------------------------

CREATE TABLE users (
  user_id         INT AUTO_INCREMENT PRIMARY KEY,
  division_id     INT NOT NULL,
  role_id         INT NOT NULL,
  full_name       VARCHAR(150) NOT NULL,
  email           VARCHAR(255) NOT NULL UNIQUE,
  hashed_password VARCHAR(255) NOT NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_menaungi_division
    FOREIGN KEY (division_id) REFERENCES divisions(division_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_user_memiliki_role
    FOREIGN KEY (role_id) REFERENCES roles(role_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 4. Documents (depends on users, sections, categories)
-- ------------------------------------------------------------

CREATE TABLE documents (
  document_id     INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,              -- uploaded_by
  section_id      INT NOT NULL,              -- container: which Program / KC section / SOP section
  category_id     INT NOT NULL,              -- document type: Workplan / Proposal / Report / etc.
  title           VARCHAR(255) NOT NULL,
  description     TEXT,
  file_path       VARCHAR(500) NOT NULL,   -- lokasi file di file storage, bukan isi filenya
  file_name       VARCHAR(255) NOT NULL,   -- nama asli file saat diupload, untuk ditampilkan/didownload
  file_type       VARCHAR(100) NOT NULL,   -- MIME type, mis. application/pdf
  file_size       INT UNSIGNED NOT NULL,   -- ukuran file dalam bytes
  index_status    ENUM('pending', 'indexed', 'failed', 'no_text') NOT NULL DEFAULT 'pending',
  module          ENUM('program', 'knowledge_center', 'sop') NOT NULL,
  year            YEAR NOT NULL,
  references_link VARCHAR(255) NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_document_mengungga_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_document_menghasil_sections
    FOREIGN KEY (section_id) REFERENCES sections(section_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_document_mengelomp_category
    FOREIGN KEY (category_id) REFERENCES categories(category_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX idx_documents_module (module),
  INDEX idx_documents_year (year)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 5. Document ↔ Tag (many-to-many junction)
-- ------------------------------------------------------------

CREATE TABLE document_tags (
  document_id INT NOT NULL,
  tag_id      INT NOT NULL,
  PRIMARY KEY (document_id, tag_id),
  CONSTRAINT fk_documenttag_document
    FOREIGN KEY (document_id) REFERENCES documents(document_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_documenttag_tag
    FOREIGN KEY (tag_id) REFERENCES tags(tag_id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 6. Search index (one document -> many index rows)
-- ------------------------------------------------------------

CREATE TABLE document_index (
  index_id      INT AUTO_INCREMENT PRIMARY KEY,
  document_id   INT NOT NULL,
  term          VARCHAR(255) NOT NULL,
  tf            DECIMAL(10,6) NOT NULL,
  idf           DECIMAL(10,6) NOT NULL,
  tf_idf_score  DECIMAL(10,6) NOT NULL,
  CONSTRAINT fk_documentindex_document
    FOREIGN KEY (document_id) REFERENCES documents(document_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_document_index_term (term)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 7. Contact Person (depends on users)
-- ------------------------------------------------------------

CREATE TABLE contact_persons (
  contact_id     INT AUTO_INCREMENT PRIMARY KEY,
  user_id        INT NOT NULL,
  name           VARCHAR(255) NOT NULL,
  organization   VARCHAR(255),
  position       VARCHAR(255),
  category       VARCHAR(30),
  classification VARCHAR(30),
  email          VARCHAR(255),
  country        CHAR(2),
  phone          VARCHAR(16),
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_contactperson_mengelola_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 8. Weekly Meeting + Photos (depends on users)
-- ------------------------------------------------------------

CREATE TABLE weekly_meetings (
  meeting_id   INT AUTO_INCREMENT PRIMARY KEY,
  user_id      INT NOT NULL,
  meeting_date DATE NOT NULL,
  agenda       TEXT,
  summary      TEXT,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_weeklymeeting_membuat_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE TABLE meeting_photos (
  photo_id   INT AUTO_INCREMENT PRIMARY KEY,
  meeting_id INT NOT NULL,
  file_path  VARCHAR(500) NOT NULL,
  CONSTRAINT fk_meetingphoto_menyisipk_weeklymeeting
    FOREIGN KEY (meeting_id) REFERENCES weekly_meetings(meeting_id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 9. Sessions (depends on users)
-- ------------------------------------------------------------

CREATE TABLE sessions (
  session_id  INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  token_hash  VARCHAR(255) NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at  DATETIME NOT NULL,
  user_agent  VARCHAR(255),
  CONSTRAINT fk_session_mendapatk_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================
-- SEED DATA — sesuaikan nama/isi sebelum dipakai produksi
-- ============================================================

INSERT INTO roles (role_name, description) VALUES
  ('Admin', 'Akses penuh ke seluruh modul dan pengelolaan data referensi'),
  ('Staff', 'Akses lihat semua dokumen lintas program, hanya bisa edit dokumen milik sendiri');

-- 4 Program + 3 section Knowledge Center + 3 section SOP & Guidelines
INSERT INTO sections (section_name, description, module) VALUES
  ('Hutan dan Iklim', NULL, 'program'),
  ('Komoditas Berkelanjutan', NULL, 'program'),
  ('Pembangunan Hijau', NULL, 'program'),
  ('Bio Energi', NULL, 'program'),
  ('Publikasi', NULL, 'knowledge_center'),
  ('Media dan Komunikasi', NULL, 'knowledge_center'),
  ('Riset dan Laporan', NULL, 'knowledge_center'),
  ('Keuangan', NULL, 'sop'),
  ('HRGA', NULL, 'sop'),
  ('Komunikasi', NULL, 'sop');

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

-- Akun admin awal — GANTI hashed_password dengan hash bcrypt asli sebelum dipakai.
-- Contoh generate: node -e "console.log(require('bcryptjs').hashSync('password_anda', 10))"
INSERT INTO users (division_id, role_id, full_name, email, hashed_password, is_active) VALUES
  (9, 1, 'Admin Madani', 'admin@madani.example', '$2b$10$hkve64yjqyUpukZm1OnK4.WVOJb4K3/NiftEoU3KyJtXvHs9ljJLe', 1);
