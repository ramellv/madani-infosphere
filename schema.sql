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
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_roles_role_name
    UNIQUE (role_name)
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
  source_type     ENUM('file', 'google_drive') NOT NULL DEFAULT 'file',
  title           VARCHAR(255) NOT NULL,
  description     TEXT,
  file_path       VARCHAR(500) NULL DEFAULT NULL,   -- lokasi file di file storage (NULL jika google_drive)
  external_url    VARCHAR(1000) NULL DEFAULT NULL,  -- URL Google Docs/Sheets/Slides (jika google_drive)
  file_name       VARCHAR(255) NULL DEFAULT NULL,   -- nama asli file saat diupload (NULL jika google_drive)
  file_type       VARCHAR(100) NULL DEFAULT NULL,   -- MIME type, mis. application/pdf (NULL jika google_drive)
  file_size       INT UNSIGNED NULL DEFAULT NULL,   -- ukuran file dalam bytes (NULL jika google_drive)
  index_status    ENUM('pending', 'indexed', 'failed', 'no_text') NOT NULL DEFAULT 'pending',
  module          ENUM('program', 'knowledge_center', 'sop') NOT NULL,
  year            YEAR NOT NULL,
  references_link VARCHAR(255) NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at      DATETIME NULL DEFAULT NULL,
  deleted_by      INT(11) NULL DEFAULT NULL,
  CONSTRAINT fk_document_mengungga_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_document_menghasil_sections
    FOREIGN KEY (section_id) REFERENCES sections(section_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_document_mengelomp_category
    FOREIGN KEY (category_id) REFERENCES categories(category_id)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_documents_deleted_by
    FOREIGN KEY (deleted_by) REFERENCES users(user_id)
    ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX idx_documents_module (module),
  INDEX idx_documents_year (year),
  INDEX idx_documents_deleted_at (deleted_at),
  INDEX idx_documents_source_type (source_type)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 4b. Document Photos (depends on documents)
-- ------------------------------------------------------------

CREATE TABLE document_photos (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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

-- Weekly Meeting Document (1-to-1 relationship with weekly_meetings)
CREATE TABLE meeting_documents (
  document_id INT AUTO_INCREMENT PRIMARY KEY,
  meeting_id  INT NOT NULL,
  user_id     INT NOT NULL,
  file_name   VARCHAR(255) NOT NULL,
  file_path   VARCHAR(500) NOT NULL,
  file_type   VARCHAR(100) NOT NULL,
  file_size   INT UNSIGNED NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_meetingdocument_meeting
    UNIQUE (meeting_id),
  CONSTRAINT fk_meetingdocument_weeklymeeting
    FOREIGN KEY (meeting_id) REFERENCES weekly_meetings(meeting_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_meetingdocument_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 9. Sessions (depends on users)
-- ------------------------------------------------------------

CREATE TABLE sessions (
  session_id       INT AUTO_INCREMENT PRIMARY KEY,
  user_id          INT NOT NULL,
  token_hash       VARCHAR(255) NOT NULL,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_activity_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at       DATETIME NOT NULL,
  user_agent       VARCHAR(255),
  CONSTRAINT fk_session_mendapatk_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_sessions_token_hash (token_hash)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- 10. Activity Logs / Audit Trail (depends on users)
-- ------------------------------------------------------------

CREATE TABLE activity_logs (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

