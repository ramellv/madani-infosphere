# REVISION 2 — PHASE 2.0: FINAL TECHNICAL DESIGN & ARCHITECTURE SPECIFICATION
## Madani Infosphere — Activity Log / Audit Trail

**Document Reference:** `docs/REVISION_2_PHASE_2_0_TECHNICAL_DESIGN.md`  
**Date:** 1 November 2026  
**Status:** **FINAL TECHNICAL SPECIFICATION (READ-ONLY DESIGN CHECKPOINT)**  
**Target Milestone:** Revision 2 — Activity Log / Audit Trail  
**System:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Parent Documentation:**
- [`docs/prd-v0.2.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/prd-v0.2.md) — Product Requirements Document
- [`docs/REVISION_1_COMPLETION_CHECKPOINT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_1_COMPLETION_CHECKPOINT.md) — Official Revision 1 Checkpoint
- [`docs/REVISION_2_ACTIVITY_LOG_READINESS_AUDIT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_ACTIVITY_LOG_READINESS_AUDIT.md) — Phase 1.0 Readiness Audit

---

## 1. EXECUTIVE SUMMARY

Madani Infosphere is an internal Enterprise Content Management (ECM) and Knowledge Management System (KMS) for Yayasan Madani Berkelanjutan, developed using Rapid Application Development (RAD). Following the conditional completion of Revision 1 (Soft Delete & Restore Dokumen), Revision 2 addresses the critical requirement for an **Activity Log / Audit Trail** system.

An audit trail provides transparency, accountability, and operational security across the platform by recording **who** (*actor*), **did what** (*action*), **to which object** (*entity*), **when** (*timestamp*), and **from where** (*IP address & client context*). 

This technical design document establishes the definitive, end-to-end architecture for Revision 2 across the database, backend application layers, security policies, and frontend administrative interfaces.

### Key Architectural Tenets:
1. **Append-Only Immutability:** Activity logs can only be inserted; no `UPDATE` or `DELETE` API endpoints or repository methods exist.
2. **Actor Snapshot Resilience:** Actor attributes (`user_name`, `user_email`, `user_role`) are snapshotted at write time, ensuring historical non-repudiation even if a user account is subsequently renamed, deactivated, or deleted (`ON DELETE SET NULL`).
3. **Transaction Consistency:** High-priority business mutations (e.g., document upload, metadata update, soft delete, restore, user role change) log atomically within the active database transaction (`conn`), eliminating phantom logs on rollback.
4. **Resilient Failure Decoupling:** Non-transactional logging (e.g., document downloads, login successes, failed login attempts) uses defensive fail-safe error handling to avoid disrupting primary user flows.
5. **Strict PII & Credential Sanitization:** Clear-text passwords, password hashes, JWTs, session tokens, and authentication cookies are strictly prohibited from entering log storage or API responses.
6. **Exclusive Super Admin Visibility:** Log consumption via API and UI is strictly restricted to Super Admin (`role_id = 3`), implemented as Tab 5 on [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx).

---

## 2. APPROVED ARCHITECTURE DECISIONS

The following four foundational architectural decisions have been formally approved:

### [DECISION-2A] Activity Log Access Control
- **Viewing Permissions:** **Strictly Super Admin only (`role_id = 3`)**.
- **Audit Scope:** **Universal recording across all roles**. The activities of Staff (`role_id = 2`), Admin (`role_id = 1`), and Super Admin (`role_id = 3`) are comprehensively logged. Non-Super Admin roles cannot view the activity log UI or access the activity log API.

### [DECISION-2B] Document Download Auditing
- **Auditing Requirement:** Every **successful document download** must generate a `DOCUMENT_DOWNLOAD` activity log entry.
- **Trigger Condition:** Download logging occurs only after authentication, authorization, database record validation, and physical file accessibility checks succeed, and file streaming begins. Failed attempts (e.g., 404 Not Found, 403 Forbidden) must not be recorded as successful downloads.

### [DECISION-2C] Failed Login Security Events
- **Security Event Recording:** Failed login attempts are recorded as `LOGIN_FAILED` security events.
- **Permitted Payload:** Normalized attempted email, client IP address, client User-Agent, UTC timestamp, and high-level failure classification (`INVALID_CREDENTIALS`, `ACCOUNT_INACTIVE`, `RATE_LIMITED`).
- **Strictly Prohibited:** Clear-text passwords, password hashes, session tokens, JWTs, or cookies. Under no circumstances may input from the password field be written to database logs (mitigating typo passwords).
- **Zero Account Enumeration:** The HTTP response to the client must remain generic (`"Email atau kata sandi salah."`, HTTP 401) and must never reveal whether an email exists. Logging failure must never bypass authentication or reveal account status.

### [DECISION-2D] Permanent Retention Policy
- **Retention Strategy:** **Indefinite permanent retention** in MariaDB.
- **No Automatic Purge:** No scheduled job, TTL, or background purge will delete historical logs during Revision 2.
- **Scalability Safeguards:** Controlled logging scope (excluding high-frequency read/search traffic) combined with optimized indexing and strict pagination bounds ensures database footprint grows by less than 2 MB/year for the organization.

---

## 3. REPOSITORY REVALIDATION

A comprehensive read-only revalidation of the codebase was conducted on 1 November 2026. The findings confirm the structural prerequisites for Revision 2:

| Component / Layer | Actual File Path | Verified Current State & Conventions |
|---|---|---|
| **Database Pool** | [`backend/src/db/pool.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/db/pool.js) | Uses `mysql2/promise` with UTC timezone enforcement (`SET time_zone = '+00:00'`) on each connection. Pool supports transactional connections via `pool.getConnection()`. |
| **Authentication Middleware** | [`backend/src/middleware/authenticate.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/authenticate.js) | Injects both `req.user` (`{ user_id, role_id, division_id, session_id }`) and `req.authSafeUser` (`{ user_id, full_name, email, role_name, division_name }`) into all authenticated requests. |
| **Role Authorization Guard** | [`backend/src/middleware/requireRole.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/requireRole.js) | Enforces role permissions based on database-verified `req.user.role_id`. Supports multi-role matching. |
| **Role Constants** | [`backend/src/constants/roles.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/constants/roles.js) | Defines `ROLE_ID.ADMIN = 1`, `ROLE_ID.STAFF = 2`, `ROLE_ID.SUPER_ADMIN = 3`, `ADMIN_EQUIVALENT_ROLE_IDS = [1, 3]`. |
| **Authentication Service** | [`backend/src/services/auth.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js) | Handles `login()`, `logout()`, `refreshSession()`, and `validateAuthenticatedRequest()`. Uses dummy bcrypt comparisons to mitigate timing attacks. |
| **Document Service & Controller** | [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js)<br>[`backend/src/controllers/document.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js) | Implements document lifecycle (`uploadDocument`, `updateDocument`, `deleteDocument`, `restoreDocument`, `getDocumentForDownload`). Transactions (`conn`) already used for upload, update, soft delete, and restore. |
| **User Service & Controller** | [`backend/src/services/user.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js)<br>[`backend/src/controllers/user.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js) | `req.user` is already passed from controller into all mutation service methods (`createUser`, `updateUser`, `updateUserStatus`, `resetUserPassword`). Transactions (`conn`) already used. |
| **Account Service & Controller** | [`backend/src/services/account.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js)<br>[`backend/src/controllers/account.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/account.controller.js) | Handles self-service password changes (`changePassword`). Receives `actorUser: req.user` and manages an internal transaction `conn`. |
| **Category Service & Controller** | [`backend/src/services/category.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js)<br>[`backend/src/controllers/category.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js) | `createCategory`, `updateCategory`, and `deleteCategory` in `category.controller.js` currently **do not** forward `req.user` to `categoryService`. Context propagation must be added in Phase 2.3. |
| **Tag Service & Controller** | [`backend/src/services/tag.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js)<br>[`backend/src/controllers/tag.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js) | `createTag`, `updateTag`, and `deleteTag` in `tag.controller.js` currently **do not** forward `req.user` to `tagService`. Context propagation must be added in Phase 2.3. |
| **Contact Person Service** | [`backend/src/services/contact.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/contact.service.js) | Implements directory CRUD. Restricted to Admin/Super Admin. |
| **Weekly Meeting Service** | [`backend/src/services/weekly-meeting.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/weekly-meeting.service.js) | Implements meeting notes and photo uploads. Restricted to Admin/Super Admin. |
| **Frontend Kelola Sistem** | [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx) | Super Admin protected page (currently 2,800 lines). Contains 4 tabs (`categories`, `tags`, `users`, `trash`). Tab 5 (`activity_logs`) should be integrated via a dedicated child component to maintain modularity. |
| **Database Migration Conventions** | [`backend/migrations/`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/) | Existing files use `YYYYMMDD_001_<description>.sql`. Revision 1 migration was `20261031_001_add_soft_delete_to_documents.sql`. Next migration: `20261101_001_create_activity_logs.sql`. |

---

## 4. DEFINITIVE ACTIVITY CATALOG

All application events are categorized into **Mandatory Activities** (Core Revision 2 scope), **Secondary Activities** (Extended scope), and **Excluded Activities** (Explicitly omitted).

```
┌────────────────────────────────────────────────────────────────────────┐
│                      ACTIVITY CATALOG STRUCTURE                        │
├──────────────────────────┬─────────────────────────────┬───────────────┤
│ Mandatory (Core Scope)   │ Secondary (Extended Scope)  │ Excluded      │
├──────────────────────────┼─────────────────────────────┼───────────────┤
│ • Authentication (4)     │ • Contact Persons (3)       │ • Read/Browse │
│ • Document Lifecycle (5) │ • Weekly Meetings (4)       │ • Text Search │
│ • Category Master (3)    │                             │ • Dashboard   │
│ • Tag Master (3)         │                             │ • Token Touch │
│ • User Management (4)    │                             │               │
└──────────────────────────┴─────────────────────────────┴───────────────┘
```

### 4.1. Mandatory Activities (Core Scope)

| Action Code (`action`) | Entity Type | Trigger Function | Actor Context | Transaction Strategy | Metadata Allowlist (JSON) | Rationale & Inclusion Justification |
|---|---|---|---|---|---|---|
| `LOGIN_SUCCESS` | `auth` | `authService.login` | Authenticated user (`user_id`, name, role) | Non-transactional | `{"session_id": 45, "email": "admin@madani.org", "role_name": "Super Admin"}` | Essential for access tracking and session forensics. |
| `LOGIN_FAILED` | `auth` | `authController.login` (catch block) | Unauthenticated / anonymous (`user_id = NULL`) | Non-transactional | `{"attempted_email": "user@madani.org", "reason": "INVALID_CREDENTIALS"}` | Critical security event for brute-force and credential stuffing detection. |
| `LOGOUT` | `auth` | `authService.logout` | User initiating logout (`user_id`) | Non-transactional | `{"session_id": 45, "reason": "USER_LOGOUT"}` | Proves intentional session termination and distinguishes from timeouts. |
| `PASSWORD_CHANGE` | `user` | `accountService.changePassword` | Current user (`user_id`) | Shares business transaction (`conn`) | `{"action_type": "SELF_SERVICE", "revoked_sessions_count": 2}` | Audits account security credential modifications (passwords omitted). |
| `DOCUMENT_UPLOAD` | `document` | `documentService.uploadDocument` | Uploading user (`user_id`) | Shares business transaction (`conn`) | `{"title": "Renstra 2026", "module": "program", "section_name": "Hutan", "category_name": "Laporan", "file_name": "renstra.pdf", "file_size": 245000}` | Core ECM audit: records origin, classification, and physical file footprint. |
| `DOCUMENT_UPDATE` | `document` | `documentService.updateDocument` | Modifying user (`user_id`) | Shares business transaction (`conn`) | `{"title": "Renstra 2026 Rev 1", "updated_fields": ["title", "category_id"], "old_category": "Draft", "new_category": "Final"}` | Tracks field-level metadata changes without duplicating document binaries. |
| `DOCUMENT_SOFT_DELETE` | `document` | `documentService.deleteDocument` | Deleting Admin (`user_id`) | Shares business transaction (`conn`) | `{"title": "Renstra 2026", "module": "program", "section_name": "Hutan", "file_name": "renstra.pdf"}` | Audits movement of records to Trash per Revision 1 specification. |
| `DOCUMENT_RESTORE` | `document` | `documentService.restoreDocument` | Super Admin (`user_id`) | Shares business transaction (`conn`) | `{"title": "Renstra 2026", "module": "program", "section_name": "Hutan", "file_name": "renstra.pdf"}` | Audits resurrection of deleted content from Trash by Super Admin. |
| `DOCUMENT_DOWNLOAD` | `document` | `documentController.downloadDocument` | Authenticated user (`user_id`) | Non-transactional (post-validation) | `{"title": "Renstra 2026", "module": "program", "file_name": "renstra.pdf", "file_size": 245000}` | Detects data exfiltration and measures asset utilization (DECISION-2B). |
| `CATEGORY_CREATE` | `category` | `categoryService.createCategory` | Admin user (`user_id`) | Non-transactional / atomic insert | `{"category_id": 8, "category_name": "Analisis Kebijakan"}` | Tracks creation of organizational classification taxonomy. |
| `CATEGORY_UPDATE` | `category` | `categoryService.updateCategory` | Admin user (`user_id`) | Non-transactional / atomic update | `{"category_id": 8, "old_name": "Analisis", "new_name": "Analisis Kebijakan"}` | Tracks taxonomy modifications affecting document cataloging. |
| `CATEGORY_DELETE` | `category` | `categoryService.deleteCategory` | Admin user (`user_id`) | Non-transactional / atomic delete | `{"category_id": 8, "category_name": "Analisis Kebijakan"}` | Tracks taxonomy pruning and potential classification disruption. |
| `TAG_CREATE` | `tag` | `tagService.createTag` | Admin user (`user_id`) | Non-transactional / atomic insert | `{"tag_id": 14, "tag_name": "deforestasi"}` | Tracks metadata label creation. |
| `TAG_UPDATE` | `tag` | `tagService.updateTag` | Admin user (`user_id`) | Non-transactional / atomic update | `{"tag_id": 14, "old_name": "deforest", "new_name": "deforestasi"}` | Tracks label normalization. |
| `TAG_DELETE` | `tag` | `tagService.deleteTag` | Admin user (`user_id`) | Non-transactional / atomic delete | `{"tag_id": 14, "tag_name": "deforestasi"}` | Tracks label removal. |
| `USER_CREATE` | `user` | `userService.createUser` | Super Admin (`user_id`) | Shares business transaction (`conn`) | `{"target_user_id": 12, "target_name": "Budi", "target_email": "budi@madani.org", "role_name": "Staff", "division_name": "GI"}` | Audits onboarding and initial privilege assignment. |
| `USER_UPDATE` | `user` | `userService.updateUser` | Super Admin (`user_id`) | Shares business transaction (`conn`) | `{"target_user_id": 12, "target_name": "Budi Santoso", "target_email": "budi@madani.org", "old_role": "Staff", "new_role": "Admin"}` | Audits privilege escalation and profile adjustments. |
| `USER_STATUS_CHANGE` | `user` | `userService.updateUserStatus` | Super Admin (`user_id`) | Shares business transaction (`conn`) | `{"target_user_id": 12, "target_name": "Budi Santoso", "is_active": false, "reason": "OFFBOARDING"}` | Audits account suspension and reactivation. |
| `USER_PASSWORD_RESET` | `user` | `userService.resetUserPassword` | Super Admin (`user_id`) | Shares business transaction (`conn`) | `{"target_user_id": 12, "target_name": "Budi Santoso", "target_email": "budi@madani.org", "reset_by_admin": true}` | Audits administrative credential resets (passwords omitted). |

### 4.2. Secondary Activities (Extended Scope)
The following events represent auxiliary business domains. They follow the same architectural pattern and will be incorporated once Core Scope reaches stability:
- **Contact Persons:** `CONTACT_CREATE`, `CONTACT_UPDATE`, `CONTACT_DELETE` (Module 8).
- **Weekly Meetings:** `MEETING_CREATE`, `MEETING_UPDATE`, `MEETING_DELETE`, `MEETING_PHOTO_UPLOAD`, `MEETING_DOCUMENT_UPLOAD` (Module 7).

### 4.3. Excluded Activities
To prevent log bloat, database saturation, and performance degradation, the following read operations are **strictly excluded** from activity logging:
- Catalog browsing: `GET /api/documents`, `GET /api/documents/:id`.
- Hybrid search queries: `GET /api/documents/search`.
- Dashboard overview requests: `GET /api/dashboard/*`.
- Reference dropdown lookups: `GET /api/categories`, `GET /api/tags`, `GET /api/divisions`, `GET /api/roles`.
- Session token refresh and idle touches: `POST /api/auth/refresh`, `touchSessionActivity()`.

*Justification:* Normal reading and searching generate high query frequency (~thousands of events per day) with negligible security or governance audit value. Excluding them protects storage efficiency and ensures audit queries remain performant.

---

## 5. PROPOSED DATABASE SCHEMA

The proposed database structure introduces a single, dedicated, indexed table: **`activity_logs`**.

### 5.1. Table Definition (`activity_logs`)

```sql
CREATE TABLE activity_logs (
  activity_log_id       BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id               INT NULL,                          -- Foreign key to users(user_id)
  actor_name_snapshot   VARCHAR(150) NULL,                 -- Denormalized actor name at write time
  actor_email_snapshot  VARCHAR(255) NULL,                 -- Denormalized actor email at write time
  actor_role_snapshot   VARCHAR(50) NULL,                  -- Denormalized actor role at write time
  action                VARCHAR(50) NOT NULL,              -- Standardized action code (e.g. DOCUMENT_UPLOAD)
  entity_type           VARCHAR(50) NOT NULL,              -- Target entity category (document, user, auth, etc.)
  entity_id             INT NULL,                          -- ID of target record (NULL for auth events)
  description           VARCHAR(255) NOT NULL,             -- Human-readable summary in Indonesian
  metadata              JSON NULL,                         -- Contextual JSON payload (restricted allowlist)
  ip_address            VARCHAR(45) NULL,                  -- IPv4 or IPv6 client address
  user_agent            VARCHAR(255) NULL,                 -- Sanitized and truncated client user agent
  created_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT fk_activity_logs_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE SET NULL ON UPDATE CASCADE,

  INDEX idx_activity_logs_created_at (created_at DESC),
  INDEX idx_activity_logs_user_id (user_id),
  INDEX idx_activity_logs_action (action),
  INDEX idx_activity_logs_entity (entity_type, entity_id),
  INDEX idx_activity_logs_composite_filter (action, entity_type, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 5.2. Detailed Column Analysis

| Column Name | SQL Type | Nullable | Default | Purpose & Description | Privacy & Security Considerations |
|---|---|:---:|:---:|---|---|
| `activity_log_id` | `BIGINT AUTO_INCREMENT` | `NO` | Auto | Unique sequential identifier. `BIGINT` prevents primary key overflow in an append-only audit log. | None (internal machine identifier). |
| `user_id` | `INT` | `YES` | `NULL` | Foreign key referencing `users(user_id)`. Identifies the responsible actor. Set to `NULL` for unauthenticated actions (e.g., `LOGIN_FAILED`) or when a user is deleted. | Direct link to user identity. Protected by Super Admin RBAC. |
| `actor_name_snapshot` | `VARCHAR(150)` | `YES` | `NULL` | Historical snapshot of the user's `full_name` at the moment the action took place. Preserves identity even if user account is updated or deleted. | Name of internal staff/admin. |
| `actor_email_snapshot` | `VARCHAR(255)` | `YES` | `NULL` | Historical snapshot of the user's `email` at write time. For `LOGIN_FAILED`, stores the normalized attempted email string. | User identifier. Subject to privacy review (Section 11). |
| `actor_role_snapshot` | `VARCHAR(50)` | `YES` | `NULL` | Snapshot of the actor's role name (`Super Admin`, `Admin`, `Staff`). Prevents confusion if a user's role is later modified. | Access tier context. |
| `action` | `VARCHAR(50)` | `NO` | None | Machine-readable enum-like code from the definitive Activity Catalog (e.g., `DOCUMENT_UPLOAD`, `LOGIN_FAILED`). | High-level categorization. |
| `entity_type` | `VARCHAR(50)` | `NO` | None | Broad domain classification of the target object (`document`, `user`, `category`, `tag`, `auth`, `contact_person`, `weekly_meeting`). | Architectural domain indicator. |
| `entity_id` | `INT` | `YES` | `NULL` | Target record ID (e.g., `document_id`, `target_user_id`). `NULL` for non-record events such as login or logout. | Reference to entity. Does not expose confidential entity data directly. |
| `description` | `VARCHAR(255)` | `NO` | None | Natural-language sentence in Indonesian describing the event (e.g., `"Mengunggah dokumen 'Renstra 2026'"`). | Summarized context. Strict ban on credentials. |
| `metadata` | `JSON` | `YES` | `NULL` | Structured key-value object containing domain-specific event details adhering strictly to the Metadata Allowlist. | **Strictly sanitized.** Banned: passwords, tokens, full file contents. |
| `ip_address` | `VARCHAR(45)` | `YES` | `NULL` | Client IP address formatted as standard IPv4 (`192.168.1.1`) or IPv6 (`2001:db8::1`). | Network metadata. Retained for forensic attribution. |
| `user_agent` | `VARCHAR(255)` | `YES` | `NULL` | Browser and operating system signature, sanitized of control characters and capped at 255 characters. | Device environment info. Stripped of potential XSS vectors. |
| `created_at` | `TIMESTAMP` | `NO` | `CURRENT_TIMESTAMP` | UTC timestamp generated by MariaDB indicating the exact second the log row was written. | Non-modifiable temporal anchor. |

### 5.3. Design Rationale & Foreign Key Behavior
1. **Actor Snapshot Strategy:**
   A classic audit problem occurs when an administrator edits their name from "John Doe" to "Jane Doe", or when an employee account is deleted: traditional relational queries `JOIN users ON activity_logs.user_id = users.user_id` will either distort historical truth or yield `NULL` for deleted users. By recording `actor_name_snapshot`, `actor_email_snapshot`, and `actor_role_snapshot` at the time of insertion, **historical integrity is guaranteed**.
2. **Foreign Key Constraint (`ON DELETE SET NULL`):**
   If an administrator executes a user deletion in the future, the foreign key constraint updates `activity_logs.user_id = NULL`. Because the snapshot columns persist, the audit trail continues to clearly state that "Budi Santoso (Admin, budi@madani.org)" performed the historical actions.
3. **JSON Storage Compatibility:**
   In MariaDB 10.2+, `JSON` is an alias for `LONGTEXT` with an automated `CHECK (JSON_VALID(metadata))` constraint, ensuring fast parsing and valid syntax while remaining natively compatible with MySQL 8.x.

---

## 6. INDEXING STRATEGY

An effective indexing strategy is essential to guarantee $O(\log n)$ query execution on a table that continually accumulates data.

```mermaid
flowchart TD
    Query["Incoming Audit Query"]
    Query -->|"Default Table View (Pagination)"| IdxCreated["idx_activity_logs_created_at (created_at DESC)"]
    Query -->|"Actor Filter"| IdxUser["idx_activity_logs_user_id (user_id)"]
    Query -->|"Action Filter"| IdxAction["idx_activity_logs_action (action)"]
    Query -->|"Target Object History"| IdxEntity["idx_activity_logs_entity (entity_type, entity_id)"]
    Query -->|"Combined Action + Date Filter"| IdxComposite["idx_activity_logs_composite_filter (action, entity_type, created_at DESC)"]
```

### 6.1. Index Definitions & Query Patterns

1. **`idx_activity_logs_created_at (created_at DESC)`**
   - *Target Pattern:* Default administrative view without filters (`SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 10 OFFSET 0`).
   - *Impact:* Bypasses file sort operations (`Using filesort`), streaming results directly from the index tree.
2. **`idx_activity_logs_user_id (user_id)`**
   - *Target Pattern:* Filtering all activities performed by a specific staff member or administrator (`WHERE user_id = ? ORDER BY created_at DESC`).
3. **`idx_activity_logs_action (action)`**
   - *Target Pattern:* Filtering specific event types across the system (e.g., viewing all `DOCUMENT_RESTORE` or `LOGIN_FAILED` events).
4. **`idx_activity_logs_entity (entity_type, entity_id)`**
   - *Target Pattern:* Reconstructing the lifecycle history of a specific object (e.g., `"Show complete audit trail for document ID 42"`).
5. **`idx_activity_logs_composite_filter (action, entity_type, created_at DESC)`**
   - *Target Pattern:* Multi-parameter searches combining action, entity type, and date range filters (e.g., `"Show all DOCUMENT_UPLOAD events from last month"`).

### 6.2. Index Maintenance & Write Overhead
Because the activity scope excludes high-frequency read and search operations, the system will record an estimated 1,000 to 3,000 log entries per month. At this write volume (~0.05 writes/second average), the overhead of maintaining 5 B-tree indexes is negligible and provides a massive performance boost for analytical queries.

---

## 7. LOGGING ARCHITECTURE

The activity logging architecture adheres to the existing 4-layer design pattern: `Route` $\rightarrow$ `Controller` $\rightarrow$ `Service` $\rightarrow$ `Repository`.

```mermaid
sequenceDiagram
    autonumber
    actor Client as User / Browser
    participant Ctrl as Business Controller
    participant Svc as Business Service
    participant Repo as Business Repository
    participant ActSvc as Activity Service
    participant ActRepo as Activity Repository
    participant DB as MariaDB

    Client->>Ctrl: POST /api/documents (Upload)
    Ctrl->>Svc: uploadDocument({ user, file, body })
    Svc->>DB: conn = pool.getConnection()
    Svc->>DB: conn.beginTransaction()
    Svc->>Repo: create(documentData, conn)
    Repo-->>Svc: documentId = 42
    Note over Svc,ActRepo: Transactional Logging Hook
    Svc->>ActSvc: logActivity({ actor, action, ... }, conn)
    ActSvc->>ActRepo: create(logPayload, conn)
    ActRepo->>DB: INSERT INTO activity_logs (...) [via conn]
    Svc->>DB: conn.commit()
    Svc-->>Ctrl: result
    Ctrl-->>Client: 201 Created
```

### 7.1. Layer Responsibilities

1. **`activity.repository.js`:**
   - Dedicated solely to raw database interactions on `activity_logs`.
   - Exposes `create(payload, [connectionOrPool])` which accepts an optional transaction connection `conn`.
   - Exposes `findAndCountAll({ page, limit, search, action, entityType, userId, startDate, endDate })` for paginated administrative queries.
   - **Does NOT expose `update()`, `delete()`, or `truncate()` methods.**
2. **`activity.service.js`:**
   - Exposes `logActivity({ actor, action, entityType, entityId, description, metadata, ipAddress, userAgent }, [conn])`.
   - Validates event payload against schema rules and the Metadata Allowlist.
   - Automatically sanitizes user agent strings (length capped at 255 chars, control characters stripped).
   - Injects actor snapshots (`actor_name_snapshot`, `actor_email_snapshot`, `actor_role_snapshot`) from the passed `actor` context.
   - Exposes `getActivityLogs(queryParams)` with role-guard assertions.
3. **Business Services (`document.service.js`, `user.service.js`, etc.):**
   - Invoke `activityService.logActivity()` at the conclusion of successful business state mutations.
   - For transactional operations, passes the active transaction `conn` into the logging call.

### 7.2. Actor Context Propagation Strategy
In existing controllers such as `document.controller.js` and `user.controller.js`, `req.user` is already forwarded into service methods. 

For `category.controller.js` and `tag.controller.js`, where `req.user` is not currently forwarded, controller methods will be updated in Phase 2.3 to pass `req.user` as a parameter:
```javascript
// Controller change pattern:
const created = await categoryService.createCategory(parseResult.data, req.user);
```
In the service, `req.user` is unpacked to extract `user_id`, while the actor snapshot values are populated from `req.authSafeUser` (or looked up via `req.user`).

---

## 8. TRANSACTION CONSISTENCY

A fundamental flaw in naive audit implementations is logging an operation that subsequently fails and rolls back, producing a "phantom" audit record. Revision 2 eliminates phantom logs through strict transaction alignment:

### 8.1. Atomic Business Mutations (Shared Transaction)
For all state-changing operations wrapped in an existing database transaction:
1. `documentService.uploadDocument`
2. `documentService.updateDocument`
3. `documentService.deleteDocument` (Soft Delete)
4. `documentService.restoreDocument` (Restore)
5. `userService.createUser`
6. `userService.updateUser`
7. `userService.updateUserStatus`
8. `userService.resetUserPassword`
9. `accountService.changePassword`

**Mechanism:** The `activityRepository.create()` method accepts `conn` as an optional parameter. If `conn` is provided, the SQL `INSERT INTO activity_logs` is executed on that connection **before** `conn.commit()`.
- If the business mutation or the activity log insert fails, `conn.rollback()` rolls back **both** the business change and the audit row.
- If and only if `conn.commit()` succeeds, both the business entity change and the audit log become permanent.

### 8.2. Non-Transactional Events
Certain events occur outside database transactions or represent operations that do not modify database entity state:
1. `LOGIN_SUCCESS`: Authenticated session creation.
2. `LOGIN_FAILED`: Failed authentication attempt.
3. `LOGOUT`: Session revocation.
4. `DOCUMENT_DOWNLOAD`: File stream initiation.
5. Master data CRUD (Categories and Tags currently execute atomic single-query operations).

**Mechanism:** These events invoke `activityService.logActivity()` without a `conn` parameter, executing directly via `pool.query`.

---

## 9. LOGGING FAILURE POLICY

The system must handle errors gracefully without compromising security or causing unintended side effects:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        LOGGING FAILURE POLICIES                        │
├──────────────────────────┬─────────────────────────────────────────────┤
│ Policy Type              │ Applicable Events                           │
├──────────────────────────┼─────────────────────────────────────────────┤
│ Fail-Closed (Strict)     │ • All Atomic Business Mutations             │
│                          │   (Upload, Edit, Soft Delete, Restore,      │
│                          │    User Management, Password Change)        │
├──────────────────────────┼─────────────────────────────────────────────┤
│ Fail-Safe (Controlled)   │ • Document Downloads (DOCUMENT_DOWNLOAD)    │
│                          │ • Login Success (LOGIN_SUCCESS)             │
│                          │ • Login Failure (LOGIN_FAILED)              │
│                          │ • Logout (LOGOUT)                           │
└──────────────────────────┴─────────────────────────────────────────────┘
```

### 9.1. Fail-Closed Policy (Atomic Business Mutations)
- **Principle:** A business mutation must not be committed to the database if its audit record cannot be written.
- **Behavior:** If `activityRepository.create(..., conn)` encounters an error (e.g., disk full, database constraint violation), it throws an exception. The enclosing `catch` block executes `await conn.rollback()`.
- **Result:** The state mutation is aborted, and a 500 `INTERNAL_SERVER_ERROR` is returned to the client. This prevents un-audited state modifications.

### 9.2. Fail-Safe Policy (Downloads and Authentication Events)
- **Principle:** Logging failures must not disrupt critical end-user delivery or break authentication flows.
- **Specific Scenarios:**
  - **Document Downloads (`DOCUMENT_DOWNLOAD`):** Once file accessibility is verified and headers are dispatched, the logging call is wrapped in a defensive `try-catch` block. If logging fails, the error is written to the server console via `console.error('[activity-log] Failed to log download:', err.message)`, but the file transfer to the user proceeds uninterrupted.
  - **Login Success (`LOGIN_SUCCESS`):** If logging fails after credentials and sessions are verified, the error is logged to `console.error`, and the login response succeeds with auth cookies. Banning a user from logging in because an audit row failed would cause a complete denial-of-service for the organization.
  - **Login Failure (`LOGIN_FAILED`):** If logging the security event fails, the error is logged to `console.error`. The controller **must still return HTTP 401 Unauthorized** to the client. Under no circumstances may a logging failure cause an authentication bypass or mask the 401 error.
  - **Logout (`LOGOUT`):** Revocation of the server session takes precedence. If logging fails, cookies are still cleared, and the client is logged out.

---

## 10. EVENT INTEGRATION MATRIX

The following table provides the precise integration specification for every mandatory event in Revision 2:

| Event Code | Existing File Path | Existing Function | Integration Point & Proposed Modification | Actor Availability | Transaction Availability | Logging Strategy |
|---|---|---|---|---|---|---|
| `LOGIN_SUCCESS` | [`backend/src/controllers/auth.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js) | `login` | After `authService.login()` succeeds and before `res.status(200)`. | `user` object from login result (`user_id`, `role_name`, `email`). | None | Asynchronous fail-safe via `pool.query`. |
| `LOGIN_FAILED` | [`backend/src/controllers/auth.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js) | `login` | Inside `catch (err)` block before calling `next(err)`. Only triggers for 401/403 auth errors. | Anonymous (`user_id = NULL`); attempted email captured from `req.body.email`. | None | Asynchronous fail-safe via `pool.query`. |
| `LOGOUT` | [`backend/src/controllers/auth.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js) | `logout` | In `logout()` handler after `authService.logout()` completes. | `req.user` if authenticated; fallback to session resolution. | None | Asynchronous fail-safe via `pool.query`. |
| `PASSWORD_CHANGE` | [`backend/src/services/account.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js) | `changePassword` | Inside transaction block right before `await conn.commit()`. | `actorUser` passed from controller (`user_id`). | `conn` (active transaction). | Fail-closed using `conn`. |
| `DOCUMENT_UPLOAD` | [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js) | `uploadDocument` | Inside transaction block right after `setTags` and before `await conn.commit()`. | `user` passed from controller (`user_id`). | `conn` (active transaction). | Fail-closed using `conn`. |
| `DOCUMENT_UPDATE` | [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js) | `updateDocument` | Inside transaction block right after repository updates and before `await conn.commit()`. | `user` passed from controller (`user_id`). | `conn` (active transaction). | Fail-closed using `conn`. |
| `DOCUMENT_SOFT_DELETE` | [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js) | `deleteDocument` | Inside transaction block right after `softDeleteById` and before `await conn.commit()`. | `user` passed from controller (`user_id`). | `conn` (active transaction). | Fail-closed using `conn`. |
| `DOCUMENT_RESTORE` | [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js) | `restoreDocument` | Inside transaction block right after `restoreById` and before `await conn.commit()`. | `user` passed from controller (`user_id`). | `conn` (active transaction). | Fail-closed using `conn`. |
| `DOCUMENT_DOWNLOAD` | [`backend/src/controllers/document.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js) | `downloadDocument` | Immediately before `res.sendFile(absolutePath)` after file existence verified. | `req.user` verified by `authenticate` middleware. | None | Asynchronous fail-safe via `pool.query`. |
| `CATEGORY_CREATE` | [`backend/src/controllers/category.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js)<br>[`backend/src/services/category.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js) | `createCategory` | Update controller to pass `req.user` to `categoryService.createCategory`; hook in service. | Passed `req.user`. | None | Fail-safe / single atomic statement. |
| `CATEGORY_UPDATE` | [`backend/src/controllers/category.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js)<br>[`backend/src/services/category.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js) | `updateCategory` | Update controller to pass `req.user`; hook in service. | Passed `req.user`. | None | Fail-safe / single atomic statement. |
| `CATEGORY_DELETE` | [`backend/src/controllers/category.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js)<br>[`backend/src/services/category.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js) | `deleteCategory` | Update controller to pass `req.user`; hook in service. | Passed `req.user`. | None | Fail-safe / single atomic statement. |
| `TAG_CREATE` | [`backend/src/controllers/tag.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js)<br>[`backend/src/services/tag.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js) | `createTag` | Update controller to pass `req.user` to `tagService.createTag`; hook in service. | Passed `req.user`. | None | Fail-safe / single atomic statement. |
| `TAG_UPDATE` | [`backend/src/controllers/tag.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js)<br>[`backend/src/services/tag.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js) | `updateTag` | Update controller to pass `req.user`; hook in service. | Passed `req.user`. | None | Fail-safe / single atomic statement. |
| `TAG_DELETE` | [`backend/src/controllers/tag.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js)<br>[`backend/src/services/tag.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js) | `deleteTag` | Update controller to pass `req.user`; hook in service. | Passed `req.user`. | None | Fail-safe / single atomic statement. |
| `USER_CREATE` | [`backend/src/services/user.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js) | `createUser` | Inside transaction block right before `await conn.commit()`. | `actorUser` (`req.user`). | `conn` (active transaction). | Fail-closed using `conn`. |
| `USER_UPDATE` | [`backend/src/services/user.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js) | `updateUser` | Inside transaction block right before `await conn.commit()`. | `actorUser` (`req.user`). | `conn` (active transaction). | Fail-closed using `conn`. |
| `USER_STATUS_CHANGE` | [`backend/src/services/user.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js) | `updateUserStatus` | Inside transaction block right before `await conn.commit()`. | `actorUser` (`req.user`). | `conn` (active transaction). | Fail-closed using `conn`. |
| `USER_PASSWORD_RESET` | [`backend/src/services/user.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js) | `resetUserPassword` | Inside transaction block right before `await conn.commit()`. | `actorUser` (`req.user`). | `conn` (active transaction). | Fail-closed using `conn`. |

### 10.1. Detailed Evaluation of Document Download Logging
In HTTP and Node.js streaming architecture, there is a fundamental technical distinction between:
1. **Download Initiation (Supported & Reliable):** The server has validated user identity, checked read authorization, verified database record validity (`deleted_at IS NULL`), confirmed physical file existence on disk via `fs.promises.access`, set HTTP `Content-Disposition`, and called `res.sendFile()`. This can be reliably logged on the server.
2. **Download Transfer Completion (Client-Dependent):** Determining whether all bytes reached the client's hard drive depends on TCP socket dynamics, network latency, or whether the user cancelled the browser download prompt midway. While `res.on('finish')` indicates the Node.js socket buffer flushed, it does not guarantee client disk write.

**Design Decision:** The system records `DOCUMENT_DOWNLOAD` upon **successful download initiation and file dispatch**. If the file is missing (404) or forbidden (403), no log entry is generated.

---

## 11. FAILED LOGIN SECURITY DESIGN

Failed login attempts provide vital security intelligence for identifying credential-stuffing attacks, brute-force attempts, or compromised accounts, but improper implementation can introduce severe security vulnerabilities.

```mermaid
flowchart TD
    LoginReq["POST /api/auth/login"]
    LoginReq --> ValidateBody["Validate Email & Password Format"]
    ValidateBody -->|"Validation Error (400)"| RetVal["Return 400 (Do NOT Log)"]
    ValidateBody -->|"Valid Format"| AuthAttempt["Execute authService.login()"]
    AuthAttempt -->|"Success (200)"| LogSuccess["Log LOGIN_SUCCESS"]
    AuthAttempt -->|"Failure (401 / 403)"| CatchBlock["Catch AppError in Controller"]
    CatchBlock --> SanitizeEmail["Normalize & Sanitize Attempted Email"]
    SanitizeEmail --> ExtractClient["Extract Safe IP & Truncate User-Agent"]
    ExtractClient --> DiscardSecret["Strictly Discard Password & Tokens"]
    DiscardSecret --> InsertLog["Insert LOGIN_FAILED (Fail-Safe)"]
    InsertLog --> RetErr["Return Generic 401 'Email atau kata sandi salah.'"]
```

### 11.1. Security Safeguards & Redaction Rules
1. **Strict Password Redaction:**
   - Under no circumstances is the value of `req.body.password` passed to the logging service or written to the database.
   - Users occasionally type their password into the email field by accident. To mitigate this risk, `attempted_email` is validated and capped at 255 characters.
2. **Account Enumeration Prevention:**
   - Both non-existent emails and wrong passwords trigger identical error codes (`INVALID_CREDENTIALS`), identical HTTP status (`401`), and identical response messages (`"Email atau kata sandi salah."`).
   - The logging metadata classifies the internal failure reason (`INVALID_CREDENTIALS` vs `ACCOUNT_INACTIVE`), but the external HTTP response remains strictly opaque.
3. **Client IP Extraction:**
   - Client IP is resolved using Express `req.ip`. If the server is deployed behind a trusted reverse proxy, `app.set('trust proxy', ...)` must be configured so `req.ip` reflects the true client IP rather than a spoofed `X-Forwarded-For` header.
   - The IP string is validated to conform to standard IPv4 or IPv6 formats and capped at 45 characters.
4. **User-Agent Sanitization:**
   - The `User-Agent` header is truncated to a maximum of 255 characters, and control characters (`\r`, `\n`, `\0`) are stripped to prevent log injection.
5. **Rate-Limiting Interaction:**
   - If an IP exceeds the rate limit configured in [`backend/src/middleware/rateLimit.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/rateLimit.js), the rate limiter returns HTTP 429 `TOO_MANY_REQUESTS`. This can optionally be recorded as `LOGIN_FAILED` with reason `RATE_LIMITED`.

---

## 12. API SPECIFICATION

The Activity Log API provides a strictly read-only interface accessible exclusively to Super Admin.

### 12.1. Endpoint Definition
`GET /api/activity-logs`

- **Authorization:** `authenticate`, `requireRole(ROLE_ID.SUPER_ADMIN)`.
- **Method:** `GET` (Read-only. No `POST`, `PUT`, `PATCH`, or `DELETE` endpoints exist).
- **Rate Limit:** Protected by standard API rate limits.

### 12.2. Query Parameters

| Parameter | Type | Required | Default | Validation & Constraints | Purpose |
|---|---|:---:|:---:|---|---|
| `page` | Integer | No | `1` | Minimum `1`. | Pagination page index. |
| `limit` | Integer | No | `10` | Minimum `1`, Maximum `50`. | Page size limit. Prevents large query abuse. |
| `search` | String | No | None | Max 100 characters. Trimmed. | Free-text search matching `description`, `actor_name_snapshot`, or `actor_email_snapshot`. |
| `action` | String | No | None | Must match valid Activity Catalog action code. | Filter by specific event type. |
| `entity_type` | String | No | None | Must match valid entity type (`document`, `user`, `category`, `tag`, `auth`, etc.). | Filter by domain category. |
| `user_id` | Integer | No | None | Positive integer. | Filter by specific actor user ID. |
| `start_date` | String | No | None | ISO 8601 Date (`YYYY-MM-DD`). | Filter logs created on or after 00:00:00 UTC of this date. |
| `end_date` | String | No | None | ISO 8601 Date (`YYYY-MM-DD`). | Filter logs created on or before 23:59:59 UTC of this date. |

### 12.3. Success Response Envelope (HTTP 200)

```json
{
  "data": {
    "logs": [
      {
        "activity_log_id": 142,
        "user_id": 3,
        "actor": {
          "user_id": 3,
          "name": "Super Admin Madani",
          "email": "superadmin@madani.org",
          "role": "Super Admin"
        },
        "action": "DOCUMENT_RESTORE",
        "entity_type": "document",
        "entity_id": 15,
        "description": "Memulihkan dokumen 'Renstra 2026' dari Tempat Sampah.",
        "metadata": {
          "title": "Renstra 2026",
          "module": "program",
          "section_name": "Hutan",
          "file_name": "renstra-2026.pdf"
        },
        "client": {
          "ip_address": "127.0.0.1",
          "user_agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0"
        },
        "created_at": "2026-11-01T08:15:30.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total_items": 142,
      "total_pages": 15
    }
  }
}
```

### 12.4. Error Responses

- **HTTP 401 Unauthorized (`UNAUTHENTICATED`, `TOKEN_EXPIRED`, `SESSION_INVALID`):**
  Returned when no valid session token exists.
- **HTTP 403 Forbidden (`FORBIDDEN`):**
  Returned when an authenticated Admin (`role_id = 1`) or Staff (`role_id = 2`) attempts to access the endpoint:
  ```json
  {
    "error": {
      "code": "FORBIDDEN",
      "message": "Akses ditolak. Halaman ini hanya dapat diakses oleh Super Admin."
    }
  }
  ```
- **HTTP 400 Bad Request (`VALIDATION_ERROR`):**
  Returned when query parameters violate schema constraints (e.g., `limit > 50`, invalid date format).

---

## 13. FRONTEND SPECIFICATION

The activity log interface will be added to the administrative dashboard as **Tab 5** on [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx).

### 13.1. Navigation & Tab Architecture
Because `kelola-sistem/page.tsx` is already 2,800 lines long, embedding all activity log UI states directly into the page would harm readability. 

**Component Architecture:** The interface will be encapsulated into a dedicated modular component:
[`frontend/components/kelola-sistem/ActivityLogTab.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/kelola-sistem/ActivityLogTab.tsx).

Tab Navigation in `kelola-sistem/page.tsx`:
```tsx
<div className="flex border-b border-neutral-200 gap-2 mb-6 overflow-x-auto">
  <button onClick={() => setActiveTab("categories")}>Kategori Dokumen</button>
  <button onClick={() => setActiveTab("tags")}>Tag Dokumen</button>
  <button onClick={() => setActiveTab("users")}>Manajemen Akun</button>
  <button onClick={() => setActiveTab("trash")}>Dokumen Terhapus ({trashCount})</button>
  <button 
    onClick={() => setActiveTab("activity_logs")}
    className={activeTab === "activity_logs" ? "border-b-2 border-[#805534] text-[#805534]" : ""}
  >
    Log Aktivitas
  </button>
</div>
```

### 13.2. User Interface Components

```
┌────────────────────────────────────────────────────────────────────────┐
│                   ACTIVITY LOG TAB INTERFACE LAYOUT                    │
├────────────────────────────────────────────────────────────────────────┤
│ Header: Log Aktivitas Sistem (Audit Trail)                             │
│ Deskripsi: Rekam jejak aktivitas operasional dan keamanan sistem.      │
├────────────────────────────────────────────────────────────────────────┤
│ Filter Bar:                                                            │
│ [ Cari Pelaku/Aksi/Objek... ] [ Semua Aksi ▼ ] [ Semua Modul ▼ ]      │
│ [ Tgl Mulai: YYYY-MM-DD ] [ Tgl Akhir: YYYY-MM-DD ] [ Reset Filter ]   │
├────────────────────────────────────────────────────────────────────────┤
│ Data Table:                                                            │
│ ┌──────────────┬──────────────────┬──────────────┬──────────┬────────┐ │
│ │ Waktu (WIB)  │ Pelaku           │ Aksi         │ Objek    │ Detail │ │
│ ├──────────────┼──────────────────┼──────────────┼──────────┼────────┤ │
│ │ 01 Nov 15:15 │ Super Admin      │ RESTORE      │ Dokumen  │ [Buka] │ │
│ │ 01 Nov 14:30 │ Budi (Staff)     │ DOWNLOAD     │ Dokumen  │ [Buka] │ │
│ │ 01 Nov 12:00 │ anonymous        │ LOGIN_FAILED │ Auth     │ [Buka] │ │
│ └──────────────┴──────────────────┴──────────────┴──────────┴────────┘ │
├────────────────────────────────────────────────────────────────────────┤
│ Pagination: Halaman 1 dari 15  (Total 142 Catatan)   [ < ] 1 2 3 [ > ] │
└────────────────────────────────────────────────────────────────────────┘
```

1. **Filter Controls:**
   - **Search Input:** `TextField` debounced at 400ms for keyword filtering.
   - **Action Selector:** `Select` dropdown listing human-readable categories (*Semua Aksi*, *Login*, *Upload*, *Update*, *Delete*, *Restore*, *Download*, *User Admin*).
   - **Entity Selector:** `Select` dropdown (*Semua Modul*, *Dokumen*, *Pengguna*, *Kategori & Tag*, *Autentikasi*).
   - **Date Range Inputs:** Two native date inputs (*Dari Tanggal* and *Sampai Tanggal*).
   - **Reset Filter Button:** Reverts all filters to default state.
2. **Activity Data Table:**
   - **Waktu:** Formatted in Indonesian locale WIB (`DD MMM YYYY, HH:mm`).
   - **Pelaku:** Displays `actor_name_snapshot` with a role badge (Green for Super Admin, Brown for Admin, Blue for Staff, Gray for System/Anonymous).
   - **Aksi:** Color-coded `Badge` (Green for Create/Restore, Blue for Update/Download, Red for Delete/Failed Login).
   - **Objek:** Entity type and target ID.
   - **Deskripsi:** Natural language summary.
   - **Aksi Kolom:** Button to open the Detail Modal.
3. **Detail Modal (`Modal`):**
   - Displays complete event metadata in formatted key-value pairs (avoiding raw JSON string dumps).
   - Shows IP address, User-Agent, and exact timestamp.
   - For document entities, provides a navigation button to view the active document (if not deleted).
4. **UX States:**
   - **Loading State:** 10-row shimmer skeleton table.
   - **Error State:** `InlineAlert variant="error"` with a *"Muat Ulang"* retry button.
   - **Empty State:** `EmptyState` component displaying *"Tidak ada log aktivitas yang sesuai dengan kriteria filter."*

---

## 14. SECURITY AND PRIVACY CONSIDERATIONS

### 14.1. Application-Level Immutability (Append-Only)
- The backend application and API expose no routes, controller methods, or repository functions capable of modifying (`UPDATE`) or deleting (`DELETE`) records from `activity_logs`.
- Database administrators possessing direct root access to MariaDB technically retain the ability to modify tables; therefore, this guarantees **application-level audit immutability**, not cryptographic hardware immutability.

### 14.2. Sensitive Credential Redaction
- Clear-text passwords, password hashes (`hashed_password`), JWT secrets, session tokens, and authentication cookies are systematically barred from being logged.
- The `metadata` serialization logic in `activityService.logActivity` explicitly strips forbidden keys (`password`, `new_password`, `current_password`, `token`, `secret`, `cookie`).

### 14.3. PII Minimization & Protection
- User email addresses are recorded for identity resolution and account forensics. Access to these logs is restricted strictly to Super Admin under role-based access control.
- In client interfaces, string values are escaped to prevent Cross-Site Scripting (XSS) attacks from crafted User-Agent headers.

---

## 15. PERFORMANCE AND RETENTION

### 15.1. Database Storage Growth Modeling
Based on Yayasan Madani Berkelanjutan's operational scale (~20 active accounts):
- Estimated mutative events + downloads: ~50 to 100 events/day.
- Monthly volume: ~1,500 to 3,000 rows.
- Annual volume: ~18,000 to 36,000 rows.
- Average row size (with JSON metadata and indexes): ~600 bytes.
- **Estimated Annual Growth:** $\approx 18,000 \times 600\text{ bytes} \approx 10.8\text{ MB to }21.6\text{ MB / year}$.

Even after 5 years of continuous production usage, total table size will remain below 120 MB. MariaDB handles tables of this size in RAM buffer pool without performance degradation.

### 15.2. Query Pagination Safeguards
- Hard ceiling on page size: Maximum `limit = 50`.
- All paginated queries utilize `LIMIT :limit OFFSET :offset` supported by the `idx_activity_logs_created_at` index, preventing full table scans.

---

## 16. IMPLEMENTATION ROADMAP

Revision 2 will be executed across 8 disciplined, test-verified vertical phases:

```mermaid
gantt
    title Revision 2 Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Phases
    Phase 2.0 (Design & Architecture)       :done, p20, 2026-11-01, 1d
    Phase 2.1 (Database Migration)          :p21, after p20, 1d
    Phase 2.2 (Core Repository & Service)   :p22, after p21, 1d
    Phase 2.3 (Service Instrumentation)     :p23, after p22, 1d
    Phase 2.4 (API Controller & RBAC)       :p24, after p23, 1d
    Phase 2.5 (Frontend Tab 5 UI)           :p25, after p24, 1d
    Phase 2.6 (Runtime & Security Testing)  :p26, after p25, 1d
    Phase 2.7 (Completion Checkpoint)       :p27, after p26, 1d
```

| Phase | Phase Name | Primary Objectives | Files Expected to Change | Test & Verification Strategy | Stop Condition |
|---|---|---|---|---|---|
| **Phase 2.0** | **Technical Design** *(Current)* | Formulate definitive technical specification and obtain owner approval. | `docs/REVISION_2_PHASE_2_0_TECHNICAL_DESIGN.md` | Read-only audit verification against repository files. | Stop and await approval before modifying code. |
| **Phase 2.1** | **Database Migration** | Author migration script and verify on rehearsal test database. | `backend/migrations/20261101_001_create_activity_logs.sql` | Rehearsal migration on test DB, schema inspection, FK test. | Schema verified in test database. |
| **Phase 2.2** | **Core Repository & Service** | Implement `activity.repository.js` and `activity.service.js`. | `backend/src/repositories/activity.repository.js`<br>`backend/src/services/activity.service.js` | Unit tests for insert, snapshot generation, metadata sanitization. | Core logging functions pass isolated tests. |
| **Phase 2.3** | **Service Instrumentation** | Instrument business services with activity logging hooks. | `backend/src/services/auth.service.js`<br>`backend/src/services/document.service.js`<br>`backend/src/services/user.service.js`<br>`backend/src/services/account.service.js`<br>`backend/src/controllers/category.controller.js`<br>`backend/src/controllers/tag.controller.js` | Transactional rollback tests, download logging verification. | All 19 mandatory events generate verified log rows. |
| **Phase 2.4** | **API Controller & RBAC** | Implement `GET /api/activity-logs` with Zod validation and Super Admin guard. | `backend/src/controllers/activity.controller.js`<br>`backend/src/routes/activity.routes.js`<br>`backend/src/app.js` | HTTP client tests for pagination, filters, 401/403 security checks. | API returns expected envelope and rejects non-Super Admin. |
| **Phase 2.5** | **Frontend Foundation & UI** | Implement TypeScript contracts, API client, and Tab 5 on `/kelola-sistem`. | `frontend/types/activity-log.ts`<br>`frontend/lib/api-client.ts`<br>`frontend/components/kelola-sistem/ActivityLogTab.tsx`<br>`frontend/app/kelola-sistem/page.tsx` | Next.js build (`npx tsc --noEmit`, `npm run build`), lint verification. | Tab 5 renders, filters, paginates, and displays modals. |
| **Phase 2.6** | **Runtime Acceptance Testing** | Execute automated end-to-end acceptance suite (AC-LOG-01 to AC-LOG-08). | `scratch/run_phase_2_6_acceptance.js` | Automated multi-role test runner covering all acceptance criteria. | 100% test pass rate across all criteria. |
| **Phase 2.7** | **Final Checkpoint** | Document official completion report and update system documentation. | `docs/REVISION_2_COMPLETION_CHECKPOINT.md` | Formal sign-off and baseline stabilization. | Final checkpoint published. |

---

## 17. ACCEPTANCE CRITERIA

The implementation of Revision 2 will be evaluated against eight strict acceptance criteria:

- **AC-LOG-01 (Authentication Auditing):** Successful login, failed login, logout, and self-service password changes generate verified log records with correct IP addresses, sanitized User-Agent, and zero credential leakage.
- **AC-LOG-02 (Document Lifecycle Auditing):** Document uploads, metadata edits, soft deletions, restorations, and downloads generate verified log records with document ID, title, and module metadata.
- **AC-LOG-03 (Master Data Auditing):** Creation, update, and deletion of categories and tags generate log entries capturing the administrator's identity and changed values.
- **AC-LOG-04 (User Management Auditing):** User creation, role changes, division modifications, status changes (deactivation/activation), and administrative password resets are logged with target user details.
- **AC-LOG-05 (Immutability & Historical Non-Repudiation):** Activity logs cannot be modified or deleted via API. If a user account is deleted, past log entries retain the actor's snapshot name, email, and role while setting `user_id = NULL`.
- **AC-LOG-06 (Strict Access Control):** `GET /api/activity-logs` and Tab 5 on `/kelola-sistem` are accessible only to Super Admin (`role_id = 3`). Requests by Admin, Staff, or unauthenticated clients receive 403 Forbidden or 401 Unauthorized.
- **AC-LOG-07 (Filtering & Pagination Performance):** The activity log query endpoint supports search, action filtering, entity filtering, and date range filtering with valid pagination metadata and sub-second response times.
- **AC-LOG-08 (Decoupling & Regression Safety):** Logging failures in non-transactional flows do not crash the application or prevent file downloads. All Revision 1 features (Soft Delete, Restore, Trash, Search Filtering) continue to pass 100% of regression tests.

---

## 18. RISKS AND OPEN QUESTIONS

| Risk ID | Description | Severity | Likelihood | Mitigation Strategy |
|:---:|---|:---:|:---:|---|
| **RSK-LOG-01** | Logging failure causes business transaction rollback | **HIGH** | **LOW** | Logging within business transactions is fail-closed by design; repository SQL is thoroughly unit tested to prevent syntax errors. |
| **RSK-LOG-02** | Credential leakage in failed login logs | **CRITICAL** | **LOW** | The password parameter is never accessed by the logging service. The metadata builder uses an explicit allowlist. |
| **RSK-LOG-03** | Log injection via malicious User-Agent or email | **MEDIUM** | **MEDIUM** | User-Agent strings are stripped of control characters and capped at 255 chars. React JSX auto-escapes rendered text. |
| **RSK-LOG-04** | Client aborts download after logging | **LOW** | **HIGH** | Server documents download initiation, not client byte consumption. The UI clearly labels this as "Unduh Berkas". |

### Open Technical Decisions:
None. All primary architecture decisions (DECISION-2A through DECISION-2D) have been formally resolved and integrated into this specification.

---

## 19. FINAL ARCHITECTURE RECOMMENDATION

The architecture defined in this document establishes a robust, secure, and performant Activity Log / Audit Trail system tailored to the operational requirements of Yayasan Madani Berkelanjutan.

It provides complete accountability across administrative and staff operations without introducing unnecessary complexity or compromising database scalability.

**Next Step:** Proceed to **Phase 2.1 — Database Migration** upon formal receipt of user approval.

---

*(End of Technical Design Specification — Strictly Read-Only Checkpoint)*

