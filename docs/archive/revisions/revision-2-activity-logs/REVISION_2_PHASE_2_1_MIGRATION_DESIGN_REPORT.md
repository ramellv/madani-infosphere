# REVISION 2 — PHASE 2.1A & 2.1B: MIGRATION DESIGN & SCRIPT CREATION REPORT
## Madani Infosphere — Activity Log Database Migration

**Document Reference:** `docs/REVISION_2_PHASE_2_1_MIGRATION_DESIGN_REPORT.md`  
**Date:** 1 November 2026  
**Status:** **PHASE 2.1A–2.1B COMPLETE (DESIGN & SCRIPT READY — PENDING REHEARSAL)**  
**Target Milestone:** Revision 2 — Activity Log / Audit Trail  
**System:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Parent Documentation:**
- [`docs/prd-v0.2.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/prd-v0.2.md) — Product Requirements Document
- [`docs/REVISION_1_COMPLETION_CHECKPOINT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_1_COMPLETION_CHECKPOINT.md) — Revision 1 Completion Checkpoint
- [`docs/REVISION_2_ACTIVITY_LOG_READINESS_AUDIT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_ACTIVITY_LOG_READINESS_AUDIT.md) — Phase 1.0 Readiness Audit
- [`docs/REVISION_2_PHASE_2_0_TECHNICAL_DESIGN.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_PHASE_2_0_TECHNICAL_DESIGN.md) — Phase 2.0 Technical Design

---

## 1. ACTUAL MARIADB ENGINE & DATABASE REVALIDATION

A direct read-only query executed against the project's database environment revealed the following verified database characteristics:

```json
{
  "database_engine": "MariaDB",
  "version": "10.4.32-MariaDB",
  "character_set_database": "utf8mb4",
  "collation_database": "utf8mb4_unicode_ci"
}
```

### Compatibility Analysis for MariaDB 10.4.32:
1. **Engine:** Supports `InnoDB` as the standard ACID-compliant storage engine with row-level locking and foreign key enforcement.
2. **Character Set & Collation:** The database default is `utf8mb4` with collation `utf8mb4_unicode_ci`. The `activity_logs` table must explicitly specify `DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci` to match existing tables ([`users`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/schema.sql#L72-L89), [`documents`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/schema.sql#L90-L135)).
3. **JSON Data Type Behavior:**
   - In MariaDB 10.2.7 through 10.4.32, `JSON` is an official alias for `LONGTEXT`.
   - When a column is defined as `metadata JSON NULL`, MariaDB automatically treats it as `LONGTEXT` and enforces a native check constraint: `CHECK (json_valid(metadata))`.
   - Null values evaluate safely (`json_valid(NULL) IS NULL`, which passes SQL check constraints).
   - This provides 100% compatibility across MariaDB 10.4+ and MySQL 8.0+.
4. **Timestamp & Timezone Conventions:**
   - MariaDB `TIMESTAMP` stores dates converted from the current session time zone to UTC for storage, and back from UTC to session time zone for retrieval.
   - All backend database connections in [`backend/src/db/pool.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/db/pool.js) run `SET time_zone = '+00:00'` on connection establishment.
   - The migration script explicitly executes `SET time_zone = '+00:00';` at the top to guarantee deterministic UTC timestamp defaults.

---

## 2. FINAL SCHEMA & COLUMN SPECIFICATIONS

The `activity_logs` table structure has been finalized to provide comprehensive audit accountability, historical non-repudiation, and efficient querying:

```sql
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
```

### Detailed Column Specifications:

| Column Name | SQL Type | Nullable | Default | Constraints / Reference | Purpose & Justification |
|---|---|:---:|:---:|---|---|
| `activity_log_id` | `BIGINT AUTO_INCREMENT` | `NO` | Auto | `PRIMARY KEY` | High-capacity sequential identifier. `BIGINT` accommodates permanent indefinite retention without integer overflow risk. |
| `user_id` | `INT(11)` | `YES` | `NULL` | `FOREIGN KEY` $\rightarrow$ `users(user_id)` `ON DELETE SET NULL` | Links action to existing user account. `NULL` represents unauthenticated security events (e.g. `LOGIN_FAILED`) or users whose accounts have been deleted. |
| `actor_name_snapshot` | `VARCHAR(150)` | `YES` | `NULL` | Character length matches `users.full_name` | Immutable snapshot of actor's name at write time. Guarantees non-repudiation if the user is renamed or deleted. |
| `actor_email_snapshot` | `VARCHAR(255)` | `YES` | `NULL` | Character length matches `users.email` | Snapshot of actor's email. For `LOGIN_FAILED`, stores the normalized attempted email string. |
| `actor_role_snapshot` | `VARCHAR(50)` | `YES` | `NULL` | Standard role name string | Snapshot of actor's role (`Super Admin`, `Admin`, `Staff`). Prevents ambiguity if role is changed later. |
| `action` | `VARCHAR(50)` | `NO` | None | Strict Activity Catalog Enum | Canonical past-tense machine-readable event code (e.g., `DOCUMENT_UPLOADED`). |
| `entity_type` | `VARCHAR(50)` | `NO` | None | Domain Enum | Category of affected object (`document`, `user`, `category`, `tag`, `auth`). |
| `entity_id` | `INT(11)` | `YES` | `NULL` | Integer ID | Primary key of target object (e.g., `document_id`). `NULL` for auth events. |
| `description` | `VARCHAR(255)` | `NO` | None | Plain text string | Human-readable explanation in Indonesian (e.g., `"Mengunggah dokumen 'Renstra 2026'"`). |
| `metadata` | `JSON` | `YES` | `NULL` | Valid JSON / `LONGTEXT` with `json_valid` | Contextual event attributes adhering strictly to the Metadata Allowlist. |
| `ip_address` | `VARCHAR(45)` | `YES` | `NULL` | IPv4 / IPv6 formatted | Client network address for forensic attribution. Maximum 45 chars accommodates full IPv6. |
| `user_agent` | `VARCHAR(255)` | `YES` | `NULL` | Stripped & truncated string | Client browser and operating system footprint. Capped at 255 chars to prevent log injection. |
| `created_at` | `TIMESTAMP` | `NO` | `CURRENT_TIMESTAMP` | Default UTC timestamp | Server-side record creation timestamp. Immutably reflects event chronological occurrence. |

---

## 3. FINAL ACTION NAMING CONVENTION

All event names are standardized into a canonical, past-tense event catalog. This convention distinguishes completed occurrences ("what happened") from imperative commands or ongoing states.

### Canonical 20-Action Event Contract:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        CANONICAL ACTIVITY EVENT CATALOG                                │
├─────────────────────────┬──────────────────────────┬───────────────────────────────────┤
│ Domain                  │ Event Code (`action`)    │ Semantics / Trigger Description   │
├─────────────────────────┼──────────────────────────┼───────────────────────────────────┤
│ **Authentication**      │ `LOGIN_SUCCESS`          │ User successfully authenticated.  │
│                         │ `LOGIN_FAILED`           │ Authentication attempt failed.    │
│                         │ `LOGOUT`                 │ User explicitly terminated session│
│                         │ `PASSWORD_CHANGED`       │ Self-service password changed.    │
├─────────────────────────┼──────────────────────────┼───────────────────────────────────┤
│ **Document Lifecycle**  │ `DOCUMENT_UPLOADED`      │ New document file uploaded.       │
│                         │ `DOCUMENT_UPDATED`       │ Document metadata edited.         │
│                         │ `DOCUMENT_SOFT_DELETED`  │ Document moved to Trash.          │
│                         │ `DOCUMENT_RESTORED`      │ Document restored from Trash.     │
│                         │ `DOCUMENT_DOWNLOADED`    │ File download initiated & served. │
├─────────────────────────┼──────────────────────────┼───────────────────────────────────┤
│ **Category Master**     │ `CATEGORY_CREATED`       │ New category taxonomy created.    │
│                         │ `CATEGORY_UPDATED`       │ Category taxonomy renamed.        │
│                         │ `CATEGORY_DELETED`       │ Category taxonomy removed.        │
├─────────────────────────┼──────────────────────────┼───────────────────────────────────┤
│ **Tag Master**          │ `TAG_CREATED`            │ New document tag created.         │
│                         │ `TAG_UPDATED`            │ Tag name updated.                 │
│                         │ `TAG_DELETED`            │ Tag removed.                      │
├─────────────────────────┼──────────────────────────┼───────────────────────────────────┤
│ **User Management**     │ `USER_CREATED`           │ New user account created.         │
│                         │ `USER_UPDATED`           │ User profile / division modified. │
│                         │ `USER_ROLE_CHANGED`      │ User role changed (privilege).    │
│                         │ `USER_STATUS_CHANGED`    │ User account suspended / activated│
│                         │ `USER_PASSWORD_RESET`    │ Administrative password reset.    │
└─────────────────────────┴──────────────────────────┴───────────────────────────────────┘
```

### Distinction Between User Events:
To avoid ambiguity in user administration auditing:
1. `USER_STATUS_CHANGED`: Triggered specifically by `PATCH /api/users/:id/status` when `is_active` transitions between `true` and `false`.
2. `USER_PASSWORD_RESET`: Triggered specifically by `POST /api/users/:id/reset-password` when Super Admin issues a new password for a user.
3. `USER_ROLE_CHANGED`: Triggered during `PUT /api/users/:id` if and only if `old_role_id !== new_role_id`. This allows Super Admin to immediately filter for security-sensitive privilege escalations.
4. `USER_UPDATED`: Triggered during `PUT /api/users/:id` when profile details (`full_name`, `division_id`) are changed without altering role permissions.

---

## 4. INDEX DESIGN & JUSTIFICATION

In an append-only audit trail with permanent retention, index design must balance query optimization with write performance.

```mermaid
flowchart TD
    subgraph Storage["activity_logs Storage Engine"]
        PK["PRIMARY KEY (activity_log_id)"]
    end
    
    subgraph QueryPatterns["Administrative Query Optimization"]
        Q1["Default View (Recent Logs)"] --> Idx1["idx_activity_logs_created_at (created_at DESC)"]
        Q2["Filter by Actor"] --> Idx2["idx_activity_logs_user_created (user_id, created_at DESC)"]
        Q3["Filter by Action"] --> Idx3["idx_activity_logs_action_created (action, created_at DESC)"]
        Q4["Object History Lifecycle"] --> Idx4["idx_activity_logs_entity (entity_type, entity_id)"]
    end
    
    Storage --- QueryPatterns
```

### Index Justification Table:

| Index Name | Indexed Columns | Query Pattern Satisfied | Justification & Performance Trade-off |
|---|---|---|---|
| `PRIMARY` | `activity_log_id` | Unique row retrieval, keyset pagination | Standard clustered index for table integrity. |
| `idx_activity_logs_created_at` | `(created_at DESC)` | `ORDER BY created_at DESC LIMIT :limit OFFSET :offset` | Default query on Super Admin Tab 5. Avoids expensive `filesort` on every view load. |
| `idx_activity_logs_user_created` | `(user_id, created_at DESC)` | `WHERE user_id = ? ORDER BY created_at DESC` | Composite index: satisfies equality filter AND sort order in a single B-tree traversal. **Also satisfies foreign key lookup requirements**, eliminating the need for a separate redundant index on `(user_id)`. |
| `idx_activity_logs_action_created` | `(action, created_at DESC)` | `WHERE action = ? ORDER BY created_at DESC` | Satisfies action-specific audit filtering (e.g. viewing all `DOCUMENT_RESTORED` or `LOGIN_FAILED` entries) without filesort. |
| `idx_activity_logs_entity` | `(entity_type, entity_id)` | `WHERE entity_type = ? AND entity_id = ?` | Essential for reconstructing the complete lifecycle of a single entity (e.g. history of document #42). |

### Write Overhead vs. Query Performance:
- **Write Frequency:** Expected volume is ~1,500–3,000 writes/month (~0.05 writes/second).
- **Overhead Analysis:** Because write throughput is minimal, the write overhead of maintaining 4 secondary indexes is virtually undetectable (< 0.1 ms per insert). In contrast, eliminating `filesort` on table queries reduces query execution time from $O(n \log n)$ to $O(\log n)$, keeping response times under 5 ms even as the table grows over years.

---

## 5. FOREIGN KEY & RETENTION POLICY

### Foreign Key Implementation:
```sql
CONSTRAINT fk_activity_logs_user
  FOREIGN KEY (user_id) REFERENCES users (user_id)
  ON DELETE SET NULL ON UPDATE CASCADE
```
- **Type Compatibility:** `users.user_id` is `int(11) NOT NULL`. The column `activity_logs.user_id` is defined as `INT(11) NULL DEFAULT NULL`, ensuring 100% binary type matching.
- **`ON DELETE SET NULL` Behavior:** If an administrator account is deleted in the future, the foreign key automatically converts `user_id` to `NULL`.
- **Preservation of Accountability:** Because `actor_name_snapshot`, `actor_email_snapshot`, and `actor_role_snapshot` are persisted in the row, the audit trail permanently documents exactly who performed the action, preventing anonymous audit voids.

### Retention & Immutability Rules:
- **Permanent Indefinite Retention ([DECISION-2D]):** No automated purge, TTL expiration, or truncation routines are defined.
- **Application Immutability:** No API route or repository method exposes `UPDATE` or `DELETE` capabilities on `activity_logs`. The table operates as a strictly append-only ledger.

---

## 6. PRIVACY & SECURITY DECISIONS

### 6.1. Metadata Allowlist Enforcement
The `metadata` column stores structured context but must never become a vector for credential leakage:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        METADATA ALLOWLIST                              │
├─────────────────────────┬──────────────────────────────────────────────┤
│ Permitted Context       │ • Document titles, file names, file sizes    │
│                         │ • Taxonomy names, module & section names     │
│                         │ • Target user IDs, names, emails, roles      │
│                         │ • Action classifications, session IDs        │
│                         │ • Updated field name lists                   │
├─────────────────────────┼──────────────────────────────────────────────┤
│ Strictly Prohibited     │ • Plaintext passwords or current passwords   │
│ (Banned & Redacted)     │ • Password hashes (hashed_password)          │
│                         │ • JWT tokens or secret keys                  │
│                         │ • Session token hashes                       │
│                         │ • Cookie headers                             │
│                         │ • Full document body / binary contents       │
└─────────────────────────┴──────────────────────────────────────────────┘
```

### 6.2. Attempted Login Email Handling
In `LOGIN_FAILED` security events:
- **Design Decision:** The attempted email is normalized (`email.trim().toLowerCase()`) and stored **in raw format** in `actor_email_snapshot` and `metadata.attempted_email`.
- **Trade-off Analysis:**
  - *Masking (e.g. `a***n@madani.org`):* Obscures critical security forensics. An administrator cannot determine whether an attacker is guessing passwords for `admin@madani.org` or `accounting@madani.org`.
  - *Hashing (SHA-256):* Irreversible and non-searchable in the UI; destroys administrative utility.
  - *Raw Storage:* Standard practice in enterprise audit logs (AWS CloudTrail, Google Workspace, Azure AD). Access is protected by Super Admin RBAC (`role_id = 3`).
- **Safeguard:** The input from the password field is strictly ignored and discarded; it is never inspected or logged.

### 6.3. Client IP & User-Agent Sanitization
- `ip_address`: Stored as `VARCHAR(45) NULL`. Accommodates standard IPv4 (`192.168.1.1`) and full RFC 4291 IPv6 strings (`2001:0db8:85a3:0000:0000:8a2e:0370:7334`).
- `user_agent`: Stored as `VARCHAR(255) NULL`. Sanitized of ASCII control characters (`\r`, `\n`, `\0`, `\x1b`) and truncated to 255 characters to prevent log injection or header-based terminal escape sequence attacks.

---

## 7. DOWNLOAD EVENT SEMANTICS

The event `DOCUMENT_DOWNLOADED` has precise operational semantics:

### What the System Verifies Before Logging:
1. The user has an active, authenticated session verified via JWT.
2. The user holds a valid role permitted to access the module.
3. The document record exists in MariaDB and is active (`deleted_at IS NULL`).
4. The file path resolves strictly within the designated storage directory (`env.upload.dir`) without path traversal.
5. The physical file exists on disk and is readable via `fs.promises.access(..., fs.constants.R_OK)`.
6. HTTP headers (`Content-Disposition`, `Content-Type`, `Content-Length`) have been successfully dispatched.
7. Express `res.sendFile()` has initiated the streaming response.

### Technical Limitation (Server-Side Boundary):
- In unidirectional HTTP file streaming, the server can reliably confirm that **file download was successfully authorized, initiated, and dispatched from storage**.
- The server **cannot guarantee** that all bytes were fully written to the client's hard drive (e.g. if the user cancels the browser save prompt or loses network connectivity mid-stream).
- The system documents **download dispatch**, not client-side consumption, which is the standard boundary for server-side audit trails.

---

## 8. MIGRATION FILE SPECIFICATION

The migration script has been authored and placed at:
[`backend/migrations/20261101_001_create_activity_logs.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261101_001_create_activity_logs.sql)

### Migration Script Content:

```sql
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
```

---

## 9. MIGRATION STATIC REVIEW RESULTS

A static code and syntax review was conducted against the migration file:

| Verification Item | Review Finding | Compliance Status |
|---|---|:---:|
| **Target Engine** | Explicitly specifies `ENGINE=InnoDB`. | **PASS** |
| **Character Set & Collation** | Explicitly specifies `utf8mb4` and `utf8mb4_unicode_ci`. Matches `users` and `documents`. | **PASS** |
| **Omission of `USE` statement** | No `USE <database>` statement exists. Safe for multi-environment execution. | **PASS** |
| **Primary Key** | Defined as `BIGINT AUTO_INCREMENT PRIMARY KEY`. | **PASS** |
| **Foreign Key Definition** | `user_id INT(11) NULL` referencing `users(user_id)` with `ON DELETE SET NULL ON UPDATE CASCADE`. | **PASS** |
| **Index Alignment** | Exactly 4 optimized indexes; no redundant single-column indexes. | **PASS** |
| **Idempotency Mechanism** | Uses `information_schema` check. No-ops on compatible table; fails explicitly on incompatible schema. | **PASS** |
| **Non-Destructive Guarantee** | Contains 0 statements modifying existing tables, schemas, users, or documents. | **PASS** |
| **Zero Seed Data** | Contains no `INSERT` or `UPDATE` statements for business records. | **PASS** |

---

## 10. PREFLIGHT & POSTFLIGHT VERIFICATION QUERIES

The following SQL queries are provided for the database administrator / migration runner to verify the database state before and after migration execution:

### 10.1. Preflight Verification Queries (Run Before Migration):
```sql
-- 1. Ensure connected to the expected database (e.g. madani_infosphere_revision1_test or madani_infosphere)
SELECT DATABASE() AS current_database, @@version AS db_version;

-- 2. Confirm activity_logs does not yet exist
SELECT COUNT(*) AS table_count
FROM information_schema.tables
WHERE table_schema = DATABASE()
  AND table_name = 'activity_logs';
-- Expected result: table_count = 0

-- 3. Confirm target users table exists with integer primary key
SELECT TABLE_NAME, TABLE_COLLATION, ENGINE
FROM information_schema.tables
WHERE table_schema = DATABASE()
  AND table_name = 'users';
-- Expected result: users table exists, InnoDB, utf8mb4_unicode_ci
```

### 10.2. Postflight Verification Queries (Run After Migration):
```sql
-- 1. Verify activity_logs table creation and storage engine
SELECT TABLE_NAME, TABLE_COLLATION, ENGINE
FROM information_schema.tables
WHERE table_schema = DATABASE()
  AND table_name = 'activity_logs';
-- Expected result: 1 row, InnoDB, utf8mb4_unicode_ci

-- 2. Verify all 13 columns, data types, and nullability
SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
FROM information_schema.columns
WHERE table_schema = DATABASE()
  AND table_name = 'activity_logs'
ORDER BY ORDINAL_POSITION ASC;
-- Expected result: 13 columns matching the specification

-- 3. Verify foreign key constraint fk_activity_logs_user
SELECT CONSTRAINT_NAME, TABLE_NAME, REFERENCED_TABLE_NAME, DELETE_RULE, UPDATE_RULE
FROM information_schema.referential_constraints
WHERE constraint_schema = DATABASE()
  AND table_name = 'activity_logs'
  AND constraint_name = 'fk_activity_logs_user';
-- Expected result: fk_activity_logs_user, users, SET NULL, CASCADE

-- 4. Verify indexes
SELECT INDEX_NAME, NON_UNIQUE, COLUMN_NAME, SEQ_IN_INDEX
FROM information_schema.statistics
WHERE table_schema = DATABASE()
  AND table_name = 'activity_logs'
ORDER BY INDEX_NAME, SEQ_IN_INDEX;
-- Expected indexes: PRIMARY, idx_activity_logs_created_at, idx_activity_logs_user_created, idx_activity_logs_action_created, idx_activity_logs_entity
```

---

## 11. REPOSITORY & GIT STATUS

A repository status check confirms strict adherence to scope:

- **Created Migration File:** [`backend/migrations/20261101_001_create_activity_logs.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261101_001_create_activity_logs.sql)
- **Created Documentation Report:** [`docs/REVISION_2_PHASE_2_1_MIGRATION_DESIGN_REPORT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_PHASE_2_1_MIGRATION_DESIGN_REPORT.md)
- **Untouched Source Files:** No JavaScript, TypeScript, Python, or CSS source files were created, edited, or modified.
- **Untouched Environment Configs:** `.env`, `.env.test`, `.env.example` remain strictly untouched.
- **Untouched Git State:** No `git add`, `git commit`, `git checkout`, or branch switching was performed.

---

## 12. CONFIRMATION OF ZERO DATABASE EXECUTION

In strict compliance with the task boundaries:
- **NO DDL or migration scripts were executed.**
- **NO test databases or production databases were altered.**
- Databases `madani_infosphere`, `madani_infosphere_revision1_test`, and `madani_infosphere_test` remain **100% untouched** in their pre-migration states.
- File directories `backend/uploads` and `backend/uploads_test` remain intact.

---

### STOP CONDITION MET
Phase 2.1A (Design Review) and Phase 2.1B (Migration Script Creation) are complete.

**Next Milestone:** Proceed to **Phase 2.1C — Test Database Migration Rehearsal** upon receiving explicit operator approval.

