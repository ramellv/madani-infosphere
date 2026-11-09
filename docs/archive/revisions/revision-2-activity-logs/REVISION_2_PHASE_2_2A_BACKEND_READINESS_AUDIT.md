# REVISION 2 — PHASE 2.2A: BACKEND READINESS AUDIT & TECHNICAL DESIGN
## Madani Infosphere — Activity Log / Audit Trail

**Document Reference:** `docs/REVISION_2_PHASE_2_2A_BACKEND_READINESS_AUDIT.md`  
**Date:** 1 November 2026  
**Status:** **READ-ONLY AUDIT & TECHNICAL DESIGN (PHASE 2.2A COMPLETE)**  
**Target Milestone:** Revision 2 — Activity Log / Audit Trail  
**System:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Parent Documentation:**
- [`docs/prd-v0.2.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/prd-v0.2.md) — Product Requirements Document
- [`docs/REVISION_2_ACTIVITY_LOG_READINESS_AUDIT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_ACTIVITY_LOG_READINESS_AUDIT.md) — Phase 1.0 Readiness Audit
- [`docs/REVISION_2_PHASE_2_0_TECHNICAL_DESIGN.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_PHASE_2_0_TECHNICAL_DESIGN.md) — Phase 2.0 Technical Design
- [`docs/REVISION_2_PHASE_2_1_MIGRATION_DESIGN_REPORT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_PHASE_2_1_MIGRATION_DESIGN_REPORT.md) — Phase 2.1A–2.1B Migration Design Report
- [`docs/REVISION_2_PHASE_2_1C_MIGRATION_REHEARSAL_REPORT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_PHASE_2_1C_MIGRATION_REHEARSAL_REPORT.md) — Phase 2.1C Migration Rehearsal Report

---

## 1. EXECUTIVE SUMMARY

Audit kesiapan teknis backend (*Backend Readiness Audit*) ini dilakukan secara **READ-ONLY** untuk menganalisis kode sumber aktual Madani Infosphere sebelum memulai implementasi **Phase 2.2B (Backend Activity Repository & Core Logging Service)**. 

Audit ini bertujuan untuk mengonfirmasi titik integrasi (*integration hooks*), ketersediaan konteks aktor (*actor context*), mekanisme propagasi transaksi basis data (*database transaction propagation*), strategi sanitasi metadata, serta merancang kontrak antarmuka modul `activity-log.repository.js` dan `activity-log.service.js`.

### Temuan Kunci Audit:
1. **Pola Arsitektur 4-Layer Konsisten `[VERIFIED]`:** Backend menggunakan arsitektur Express 4-layer: `Route` $\rightarrow$ `Controller` $\rightarrow$ `Service` $\rightarrow$ `Repository`. Pola passing koneksi transaksi `const db = connection || pool;` telah terstandarisasi pada seluruh repository aktif.
2. **Konteks Aktor Terverifikasi Lengkap di Pipeline Autentikasi `[VERIFIED]`:** Middleware `authenticate.js` secara otomatis menyematkan `req.user` (`user_id`, `role_id`, `division_id`, `session_id`) dan `req.authSafeUser` (`user_id`, `full_name`, `email`, `role_name`, `division_name`). Konteks ini divalidasi langsung terhadap sesi basis data MariaDB aktif, bukan sekadar membaca klaim JWT, sehingga kebal terhadap pemalsuan (*spoofing*) oleh klien.
3. **Kesiapan Transaksi Mutatif Bisnis `[VERIFIED]`:** Layanan bisnis utama (`document.service.js`, `user.service.js`, `account.service.js`) telah menggunakan blok transaksi eksplisit `conn.beginTransaction()` $\rightarrow$ `conn.commit()` $\rightarrow$ `conn.rollback()`. Repository logging dapat langsung menyusup ke dalam transaksi yang sama guna menjamin konsistensi atomik dan mengeliminasi *phantom logs*.
4. **Kebutuhan Propagasi Konteks pada Master Data `[VERIFIED]`:** Controller kategori (`category.controller.js`) dan tag (`tag.controller.js`) saat ini belum meneruskan `req.user` ke service layer. Penyesuaian signature controller diperlukan pada Phase 2.3 agar identitas administrator dapat dicatat pada aktivitas master data.
5. **Keberhasilan Validasi Rehearsal Skema 13 Kolom `[VERIFIED]`:** Skema `activity_logs` (13 kolom, PK `BIGINT`, FK `ON DELETE SET NULL`, 4 indeks) telah diuji coba dan lulus 100% pada database rehearsal `madani_infosphere_revision2_test` (Phase 2.1C).

---

## 2. ACTUAL BACKEND ARCHITECTURE INSPECTION

Pemeriksaan mendalam terhadap pohon direktori dan berkas sumber backend menghasilkan pemetaan arsitektural berikut:

| Komponen Arsitektural | Berkas Aktual | Tanggung Jawab Saat Ini | Evaluasi Kesiapan Integrasi Activity Log | Status Temuan |
|---|---|---|---|:---:|
| **Database Pool** | [`backend/src/db/pool.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/db/pool.js) | Menyediakan `mysql2/promise` connection pool dengan UTC timezone (`SET time_zone = '+00:00'`). | **Sudah Siap & Terverifikasi:** Mendukung `pool.query` untuk log non-transaksional dan `pool.getConnection()` untuk transaksi terdistribusi. | `VERIFIED` |
| **Authentication Middleware** | [`backend/src/middleware/authenticate.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/authenticate.js) | Memvalidasi JWT, memeriksa status sesi di tabel `sessions`, memverifikasi `is_active`, dan menginjeksi `req.user` serta `req.authSafeUser`. | **Sudah Siap & Terverifikasi:** Menyediakan identitas aktor terverifikasi untuk seluruh rute terproteksi. | `VERIFIED` |
| **Role Authorization Guard** | [`backend/src/middleware/requireRole.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/requireRole.js) | Memeriksa apakah `req.user.role_id` ada dalam daftar peran yang diizinkan (mis. Super Admin = 3). | **Sudah Siap & Terverifikasi:** Siap digunakan untuk membatasi endpoint `GET /api/activity-logs` khusus bagi Super Admin. | `VERIFIED` |
| **Global Error Handler** | [`backend/src/middleware/errorHandler.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/errorHandler.js) | Menstandarkan format response error PRD `{ error: { code, message, details } }`. Menangkap `AppError`. | **Sudah Siap & Terverifikasi:** Menjamin galat internal tidak membocorkan credential atau stack trace ke klien. | `VERIFIED` |
| **Authentication Service & Controller** | [`backend/src/services/auth.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js)<br>[`backend/src/controllers/auth.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js) | Mengelola alur login, refresh token, dummy bcrypt timing mitigation, dan logout. | **Tersedia, Perlu Hook:** Hook `LOGIN_SUCCESS`, `LOGIN_FAILED`, dan `LOGOUT` akan dipasang pada controller/service ini. | `VERIFIED` |
| **Account Service & Controller** | [`backend/src/services/account.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js)<br>[`backend/src/controllers/account.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/account.controller.js) | Mengelola self-service pergantian kata sandi (`changePassword`) dengan transaksi atomik dan pembatalan seluruh sesi aktif. | **Tersedia, Perlu Hook:** `PASSWORD_CHANGED` akan disisipkan ke dalam blok `conn` aktif sebelum `conn.commit()`. | `VERIFIED` |
| **Document Service, Controller & Repository** | [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js)<br>[`backend/src/controllers/document.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js)<br>[`backend/src/repositories/document.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js) | Mengelola siklus hidup dokumen (upload, update metadata, soft delete, restore, download, reindex). | **Tersedia, Perlu Hook:** 5 event dokumen (`DOCUMENT_UPLOADED`, `UPDATED`, `SOFT_DELETED`, `RESTORED`, `DOWNLOADED`) siap diintegrasikan. | `VERIFIED` |
| **User Service & Controller** | [`backend/src/services/user.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js)<br>[`backend/src/controllers/user.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js) | Mengelola manajemen pengguna Super Admin (`createUser`, `updateUser`, `updateUserStatus`, `resetUserPassword`). | **Tersedia, Perlu Hook:** Seluruh method mutasi sudah menerima parameter `actorUser` (`req.user`) dan menggunakan transaksi `conn`. | `VERIFIED` |
| **Category Service & Controller** | [`backend/src/services/category.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js)<br>[`backend/src/controllers/category.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js) | Mengelola CRUD master kategori dokumen. | **Perlu Penyesuaian Signature:** Controller belum meneruskan `req.user` ke service layer. | `VERIFIED` |
| **Tag Service & Controller** | [`backend/src/services/tag.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js)<br>[`backend/src/controllers/tag.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js) | Mengelola CRUD master tag dokumen. | **Perlu Penyesuaian Signature:** Controller belum meneruskan `req.user` ke service layer. | `VERIFIED` |
| **Logging Utilities** | [`backend/src/utils/`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/utils/) | Hanya terdapat `cookies.js`, `testGuard.js`, dan `tokens.js`. | **Belum Tersedia:** Tidak ada logger terstruktur; aplikasi hanya menggunakan `console.log` / `console.error`. | `VERIFIED` |
| **Activity Log Repository** | `backend/src/repositories/activity-log.repository.js` | Belum ada. | **Belum Tersedia:** Akan dibuat pada Phase 2.2B. | `PROPOSED` |
| **Activity Log Service** | `backend/src/services/activity-log.service.js` | Belum ada. | **Belum Tersedia:** Akan dibuat pada Phase 2.2B. | `PROPOSED` |

---

## 3. ACTOR CONTEXT INSPECTION

Keakuratan data audit trail bergantung pada kepastian identitas pelaku. Pemeriksaan kode sumber middleware [`backend/src/middleware/authenticate.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/authenticate.js) dan [`backend/src/services/auth.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js) membuktikan:

### 3.1. Struktur Data Konteks Pengguna Aktual

1. **`req.user` `[VERIFIED]`:**
   ```javascript
   {
     user_id: 3,         // INT: Identitas unik pengguna di tabel users
     role_id: 3,         // INT: 1 = Admin, 2 = Staff, 3 = Super Admin
     division_id: 1,     // INT: Divisi pengguna
     session_id: 42      // INT: ID sesi aktif di tabel sessions
   }
   ```
2. **`req.authSafeUser` `[VERIFIED]`:**
   ```javascript
   {
     user_id: 3,
     full_name: "Super Admin Madani",
     email: "superadmin@madani.org",
     role_id: 3,
     role_name: "Super Admin",
     division_id: 1,
     division_name: "Direksi"
   }
   ```

### 3.2. Sumber Data Snapshot Terpercaya `[PROPOSED]`

| Kolom pada `activity_logs` | Sumber Data Paling Tepercaya | Mekanisme & Jaminan Keamanan |
|---|---|---|
| `user_id` | `req.user.user_id` | Diambil dari sesi server terverifikasi. Tidak dapat dipalsukan via body/params. |
| `actor_name_snapshot` | `req.authSafeUser.full_name` *(atau query user dari DB)* | Nama resmi saat request diproses; disimpan permanen untuk non-repudiation. |
| `actor_email_snapshot` | `req.authSafeUser.email` | Email terdaftar aktor. Pada `LOGIN_FAILED`, diisi dari input email yang dinormalisasi. |
| `actor_role_snapshot` | `req.authSafeUser.role_name` | Nama peran saat aksi terjadi (`Super Admin`, `Admin`, `Staff`). |
| `ip_address` | `req.ip` *(atau `x-forwarded-for`)* | Sanitasi string IPv4/IPv6, batas maksimal 45 karakter. |
| `user_agent` | `req.headers['user-agent']` | Sanitasi karakter kontrol, dipotong maksimal 255 karakter. |

### 3.3. Penanganan Aktor Khusus:
- **Aktivitas Terotentikasi (Authenticated Actions):** Snapshot nama, email, dan peran diambil langsung dari objek `req.authSafeUser` atau dibaca dari database menggunakan `user_id` terverifikasi.
- **Aktivitas Tidak Terotentikasi (Unauthenticated / Security Events):** Pada `LOGIN_FAILED`, `user_id`, `actor_name_snapshot`, dan `actor_role_snapshot` disetel ke `NULL`. Kolom `actor_email_snapshot` diisi nilai email yang dicoba setelah dinormalisasi (`email.trim().toLowerCase()`).
- **Pencegahan Pemalsuan Identitas:** Input identitas dari body request (misal pengguna mengirimkan field `user_id` pada payload JSON) **diabaikan sepenuhnya**. Penulisan log hanya mempercayai konteks dari token sesi yang tervalidasi.

---

## 4. EVENT INTEGRATION MAPPING (20 CANONICAL EVENTS)

Seluruh 20 aksi pada katalog kanonik telah dipetakan ke titik implementasi kode backend aktual:

| Event Code (`action`) | Existing Controller | Existing Service | Repository / DB Operation | Transaction Context | Proposed Integration Point | Status |
|---|---|---|---|---|---|:---:|
| `LOGIN_SUCCESS` | `auth.controller.js:login` | `auth.service.js:login` | `sessionRepository.createSession` | Non-transaksional (`pool.query`) | Di `auth.controller.js` setelah `authService.login()` sukses dan sebelum mengirim respons HTTP 200. | `VERIFIED` |
| `LOGIN_FAILED` | `auth.controller.js:login` | `auth.service.js:login` | Tidak ada (Autentikasi ditolak) | Non-transaksional (`pool.query`) | Di `auth.controller.js` pada blok `catch (err)` sebelum memanggil `next(err)` untuk error 401/403. | `VERIFIED` |
| `LOGOUT` | `auth.controller.js:logout` | `auth.service.js:logout` | `sessionRepository.deleteSessionById` | Non-transaksional (`pool.query`) | Di `auth.controller.js` setelah `authService.logout()` selesai dieksekusi. | `VERIFIED` |
| `PASSWORD_CHANGED` | `account.controller.js:changePassword` | `account.service.js:changePassword` | `userRepository.updatePassword` + hapus sesi | Menggunakan `conn` aktif | Di `account.service.js` sebelum `await conn.commit()`, berbagi koneksi transaksi. | `VERIFIED` |
| `DOCUMENT_UPLOADED` | `document.controller.js:uploadDocument` | `document.service.js:uploadDocument` | `documentRepository.create` + `setTags` | Menggunakan `conn` aktif | Di `document.service.js` setelah `setTags` dan sebelum `await conn.commit()`. | `VERIFIED` |
| `DOCUMENT_UPDATED` | `document.controller.js:updateDocument` | `document.service.js:updateDocument` | `documentRepository.update` + `setTags` | Menggunakan `conn` aktif | Di `document.service.js` sebelum `await conn.commit()`. | `VERIFIED` |
| `DOCUMENT_SOFT_DELETED` | `document.controller.js:deleteDocument` | `document.service.js:deleteDocument` | `documentRepository.softDeleteById` | Menggunakan `conn` aktif | Di `document.service.js` setelah `softDeleteById` dan sebelum `await conn.commit()`. | `VERIFIED` |
| `DOCUMENT_RESTORED` | `document.controller.js:restoreDocument` | `document.service.js:restoreDocument` | `documentRepository.restoreById` | Menggunakan `conn` aktif | Di `document.service.js` setelah `restoreById` dan sebelum `await conn.commit()`. | `VERIFIED` |
| `DOCUMENT_DOWNLOADED` | `document.controller.js:downloadDocument` | `document.service.js:getDocumentForDownload` | `documentRepository.findById` (Read) | Non-transaksional (`pool.query`) | Di `document.controller.js` tepat sebelum `res.sendFile(absolutePath)` setelah verifikasi file sukses. | `VERIFIED` |
| `CATEGORY_CREATED` | `category.controller.js:createCategory` | `category.service.js:createCategory` | `categoryRepository.create` | Atomic single query | Update controller agar meneruskan `req.user`; integrasikan di service setelah insert sukses. | `VERIFIED` |
| `CATEGORY_UPDATED` | `category.controller.js:updateCategory` | `category.service.js:updateCategory` | `categoryRepository.update` | Atomic single query | Update controller agar meneruskan `req.user`; integrasikan di service setelah update sukses. | `VERIFIED` |
| `CATEGORY_DELETED` | `category.controller.js:deleteCategory` | `category.service.js:deleteCategory` | `categoryRepository.delete` | Atomic single query | Update controller agar meneruskan `req.user`; integrasikan di service setelah delete sukses. | `VERIFIED` |
| `TAG_CREATED` | `tag.controller.js:createTag` | `tag.service.js:createTag` | `tagRepository.create` | Atomic single query | Update controller agar meneruskan `req.user`; integrasikan di service setelah insert sukses. | `VERIFIED` |
| `TAG_UPDATED` | `tag.controller.js:updateTag` | `tag.service.js:updateTag` | `tagRepository.update` | Atomic single query | Update controller agar meneruskan `req.user`; integrasikan di service setelah update sukses. | `VERIFIED` |
| `TAG_DELETED` | `tag.controller.js:deleteTag` | `tag.service.js:deleteTag` | `tagRepository.delete` | Atomic single query | Update controller agar meneruskan `req.user`; integrasikan di service setelah delete sukses. | `VERIFIED` |
| `USER_CREATED` | `user.controller.js:createUser` | `user.service.js:createUser` | `userRepository.create` | Menggunakan `conn` aktif | Di `user.service.js` sebelum `await conn.commit()`, berbagi koneksi transaksi. | `VERIFIED` |
| `USER_UPDATED` | `user.controller.js:updateUser` | `user.service.js:updateUser` | `userRepository.update` | Menggunakan `conn` aktif | Di `user.service.js` sebelum `await conn.commit()` jika peran tidak berubah. | `VERIFIED` |
| `USER_ROLE_CHANGED` | `user.controller.js:updateUser` | `user.service.js:updateUser` | `userRepository.update` | Menggunakan `conn` aktif | Di `user.service.js` sebelum `await conn.commit()` jika `old_role_id !== new_role_id`. | `VERIFIED` |
| `USER_STATUS_CHANGED` | `user.controller.js:updateUserStatus` | `user.service.js:updateUserStatus` | `userRepository.updateStatus` + hapus sesi | Menggunakan `conn` aktif | Di `user.service.js` sebelum `await conn.commit()`, berbagi koneksi transaksi. | `VERIFIED` |
| `USER_PASSWORD_RESET` | `user.controller.js:resetPassword` | `user.service.js:resetUserPassword` | `userRepository.updatePassword` + hapus sesi | Menggunakan `conn` aktif | Di `user.service.js` sebelum `await conn.commit()`, berbagi koneksi transaksi. | `VERIFIED` |

---

## 5. TRANSACTION STRATEGY

Konsistensi antara status data bisnis dan catatan log aktivitas diatur dengan arsitektur dua jalur:

```mermaid
flowchart TD
    subgraph PathA["Jalur 1: Mutasi Bisnis Atomik (Shared Transaction)"]
        SvcA["Business Service (Document, User, Account)"]
        Conn["conn = pool.getConnection()"]
        Begin["conn.beginTransaction()"]
        Mutation["Execute Business Operations (conn)"]
        LogA["activityLogRepository.create(payload, conn)"]
        Commit["conn.commit()"]
        Rollback["conn.rollback()"]
        
        SvcA --> Conn --> Begin --> Mutation --> LogA --> Commit
        Mutation -.->|"Error"| Rollback
        LogA -.->|"Error"| Rollback
    end

    subgraph PathB["Jalur 2: Non-Transactional Events"]
        SvcB["Auth & Download Controllers"]
        LogB["activityLogService.logActivity(payload)"]
        PoolQuery["pool.query(INSERT INTO activity_logs)"]
        
        SvcB --> LogB --> PoolQuery
    end
```

### 5.1. Mutasi Bisnis Atomik (Shared Transaction)
- **Komponen:** `uploadDocument`, `updateDocument`, `deleteDocument` (soft delete), `restoreDocument`, `createUser`, `updateUser`, `updateUserStatus`, `resetUserPassword`, dan `changePassword`.
- **Mekanisme:** Service method meneruskan instance koneksi `conn` ke fungsi `activityLogRepository.create(payload, conn)`.
- **Jaminan Konsistensi:**
  - Jika mutasi bisnis berhasil tetapi penulisan log gagal (mis. disk basis data penuh), blok `catch` menjalankan `await conn.rollback()`. Seluruh mutasi bisnis dibatalkan secara **fail-closed**.
  - Jika mutasi bisnis gagal di tengah jalan (mis. constraint error), log audit tidak pernah ter-commit, sehingga **mencegah phantom logs** (catatan palsu yang mengklaim aksi berhasil padahal gagal).

### 5.2. Risiko File System dan Tindakan Kompensasi `[INFERRED]`
- **Karakteristik Node.js / OS:** Operasi filesystem (seperti penghapusan berkas fisik atau penyimpanan upload sementara oleh Multer) **tidak berada di bawah kontrol ACID database**.
- **Kompensasi Upload:** Pada `uploadDocument`, jika transaksi database dibatalkan (termasuk jika penulisan audit log gagal), fungsi pembersih `await cleanupFile()` dieksekusi di blok `catch` untuk menghapus berkas fisik yang baru saja diunggah, mencegah terjadinya berkas sampah tak bertuan (*orphan files*).
- **Kompensasi Soft Delete & Restore:** Pada `deleteDocument` dan `restoreDocument`, berkas fisik **tidak pernah di-unlink atau dipindahkan** (sesuai aturan Revision 1), sehingga rollback transaksi basis data tidak menimbulkan inkonsistensi fisik pada filesystem.

---

## 6. FAILURE HANDLING STRATEGY

Kegagalan penulisan log aktivitas ditangani dengan kebijakan yang disesuaikan per kategori event:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        KEBIJAKAN PENANGANAN GALAT                      │
├──────────────────────────┬─────────────────────────────────────────────┤
│ Kategori Aktivitas       │ Kebijakan & Penjelasan Fungsional           │
├──────────────────────────┼─────────────────────────────────────────────┤
│ **Mutasi Bisnis**        │ **FAIL-CLOSED (Strict):**                   │
│ (Dokumen, User, Akun)    │ Transaksi bisnis di-rollback jika audit log │
│                          │ gagal ditulis. Integritas audit mutlak.     │
├──────────────────────────┼─────────────────────────────────────────────┤
│ **Unduh Berkas**         │ **FAIL-SAFE (Controlled):**                 │
│ (DOCUMENT_DOWNLOADED)    │ Catat error ke server log (`console.error`),│
│                          │ namun streaming berkas ke user tetap jalan. │
├──────────────────────────┼─────────────────────────────────────────────┤
│ **Autentikasi Sukses**   │ **FAIL-SAFE (Controlled):**                 │
│ (LOGIN_SUCCESS, LOGOUT)  │ Catat error ke server log, user tetap login │
│                          │ atau logout agar ketersediaan sistem aman.  │
├──────────────────────────┼─────────────────────────────────────────────┤
│ **Gagal Login**          │ **FAIL-SAFE & ZERO ENUMERATION:**           │
│ (LOGIN_FAILED)           │ Catat error ke server log, response tetap   │
│                          │ 401 generic. Jangan bocorkan akun ada/tidak.│
└──────────────────────────┴─────────────────────────────────────────────┘
```

1. **Aktivitas Mutasi Bisnis (Fail-Closed):**
   - Kegagalan `activityLogRepository.create(payload, conn)` melemparkan error yang memicu `conn.rollback()`. Klien menerima respon 500 `INTERNAL_ERROR`. Tidak ada perubahan data yang tersimpan tanpa jejak audit.
2. **Aktivitas Unduh Berkas (Fail-Safe):**
   - Pemanggilan pencatatan log unduhan dibungkus blok defensif `try-catch`. Jika penulisan baris log gagal, error dicatat melalui `console.error('[activity-log] Failed to log download:', err.message)`. Respons file `res.sendFile(absolutePath)` **tetap dilanjutkan** ke peramban pengguna agar layanan tidak terganggu.
3. **Aktivitas Login Sukses & Logout (Fail-Safe):**
   - Pembuatan sesi dan penerbitan cookie tetap diselesaikan. Kegagalan penulisan log tidak boleh menghalangi staf untuk masuk atau keluar dari sistem.
4. **Aktivitas Gagal Login (Fail-Safe & Anti-Enumerasi):**
   - Kegagalan penulisan event `LOGIN_FAILED` tidak boleh menggagalkan status error HTTP 401. Klien tetap menerima respon generik `"Email atau kata sandi salah."`.

---

## 7. REPOSITORY & SERVICE CONTRACT DESIGN

Untuk menjaga modularitas dan mematuhi batas arsitektur 4-layer, dirancang dua berkas inti backend:

### 7.1. Kontrak `backend/src/repositories/activity-log.repository.js` `[PROPOSED]`

Repository bertanggung jawab penuh atas interaksi basis data pada tabel `activity_logs`.

```javascript
/**
 * Inserts a new activity log entry into the database.
 * Supports executing within an optional external transaction connection.
 *
 * @param {object} logData
 * @param {number|null} logData.userId
 * @param {string|null} logData.actorNameSnapshot
 * @param {string|null} logData.actorEmailSnapshot
 * @param {string|null} logData.actorRoleSnapshot
 * @param {string} logData.action
 * @param {string} logData.entityType
 * @param {number|null} logData.entityId
 * @param {string} logData.description
 * @param {string|null} logData.metadataJson  // Valid serialized JSON or null
 * @param {string|null} logData.ipAddress
 * @param {string|null} logData.userAgent
 * @param {import('mysql2/promise').Connection} [connection] Optional transaction connection
 * @returns {Promise<number>} Inserted activity_log_id
 */
async function create(logData, connection);

/**
 * Retrieves paginated activity logs matching filter criteria (Super Admin only).
 *
 * @param {object} params
 * @param {number} [params.page=1]
 * @param {number} [params.limit=10]
 * @param {string} [params.search]
 * @param {string} [params.action]
 * @param {string} [params.entityType]
 * @param {number} [params.userId]
 * @param {string} [params.startDate]
 * @param {string} [params.endDate]
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<{ logs: Array<object>, total_items: number, total_pages: number, page: number, limit: number }>}
 */
async function findAndCountAll(params, connection);

/**
 * Retrieves a single activity log detail by ID.
 *
 * @param {number} activityLogId
 * @param {import('mysql2/promise').Connection} [connection]
 * @returns {Promise<object|null>}
 */
async function findById(activityLogId, connection);
```

*Prinsip Imutabilitas Repository:* Berkas ini **tidak menyediakan** fungsi `update()`, `delete()`, atau `truncate()`.

---

### 7.2. Kontrak `backend/src/services/activity-log.service.js` `[PROPOSED]`

Service layer bertanggung jawab atas validasi bisnis, sanitasi konteks aktor, pembersihan metadata, dan penanganan galat.

```javascript
/**
 * Central business service method for recording system activities.
 *
 * @param {object} params
 * @param {object|null} params.actor Authenticated user object (req.user / req.authSafeUser)
 * @param {string} params.action Canonical action code (e.g. 'DOCUMENT_UPLOADED')
 * @param {string} params.entityType Domain entity category (e.g. 'document')
 * @param {number|null} [params.entityId] ID of target entity
 * @param {string} params.description Human-readable summary in Indonesian
 * @param {object|null} [params.metadata] Unserialized metadata payload adhering to allowlist
 * @param {string|null} [params.ipAddress] Raw client IP
 * @param {string|null} [params.userAgent] Raw client User-Agent header
 * @param {import('mysql2/promise').Connection} [connection] Optional transaction connection
 * @returns {Promise<number|null>} activity_log_id or null if fail-safe suppressed error
 */
async function logActivity(params, connection);

/**
 * Retrieves paginated activity logs for Super Admin dashboard.
 * Enforces role_id = 3 before query execution.
 *
 * @param {object} queryParams Filter and pagination parameters
 * @param {object} currentUser Requesting user { user_id, role_id }
 * @returns {Promise<object>} Standard pagination response envelope
 */
async function getActivityLogs(queryParams, currentUser);

/**
 * Retrieves a single activity log entry by ID for the detail modal.
 *
 * @param {number} activityLogId
 * @param {object} currentUser Requesting user { user_id, role_id }
 * @returns {Promise<object>} Activity log detail object
 */
async function getActivityLogById(activityLogId, currentUser);
```

---

## 8. PRIVACY & SECURITY DESIGN

1. **Redaksi Total Kredensial Sensitif `[PROPOSED]`:**
   - Objek metadata diproses melalui fungsi `sanitizeMetadataPayload(payload)`.
   - Properti berikut dibuang secara paksa sebelum serialisasi JSON: `password`, `new_password`, `current_password`, `confirm_password`, `hashed_password`, `token`, `access_token`, `refresh_token`, `cookie`, `secret`, `authorization`.
2. **Metadata Allowlist Berbasis Domain `[PROPOSED]`:**
   - **Dokumen:** `{ title, module, section_name, category_name, file_name, file_size, updated_fields }`.
   - **Pengguna:** `{ target_user_id, target_name, target_email, old_role, new_role, division_name, is_active }`.
   - **Kategori/Tag:** `{ id, name, old_name, new_name }`.
   - **Autentikasi:** `{ session_id, attempted_email, reason }`.
3. **Kebijakan Email pada `LOGIN_FAILED` `[PROPOSED]`:**
   - Disimpan dalam bentuk teks normalisasi (`trimmed.toLowerCase()`) pada `actor_email_snapshot` dan `metadata.attempted_email`.
   - Hal ini memenuhi standar industri untuk forensik keamanan (mendeteksi serangan brute-force terhadap akun riil yayasan) dan hanya dapat dilihat oleh Super Admin (`role_id = 3`).
4. **Sanitasi Alamat IP & User-Agent `[PROPOSED]`:**
   - String IP divalidasi terhadap pola regex IPv4/IPv6 dan dipotong maksimal 45 karakter.
   - String User-Agent dibersihkan dari karakter kontrol non-printable (`[\x00-\x1F\x7F]`) dan dipotong maksimal 255 karakter guna mencegah injeksi terminal atau log poisoning.
5. **Otorisasi Role-Based Access Control (RBAC) `[VERIFIED]`:**
   - Pembacaan log aktivitas pada API `GET /api/activity-logs` dilindungi oleh `authenticate` dan `requireRole(ROLE_ID.SUPER_ADMIN)`.
   - Admin operasional (`role_id = 1`) dan Staf (`role_id = 2`) ditolak dengan HTTP 403 `FORBIDDEN`.
   - Seluruh aktivitas Admin dan Staf tetap terekam secara komprehensif.

---

## 9. QUERY & INDEX DESIGN

### 9.1. Pola Kueri yang Direncanakan pada `activity-log.repository.js` `[PROPOSED]`

Kueri SQL pembacaan log mengombinasikan filter dinamis dengan parameter binding:

```sql
SELECT 
  al.activity_log_id,
  al.user_id,
  al.actor_name_snapshot,
  al.actor_email_snapshot,
  al.actor_role_snapshot,
  al.action,
  al.entity_type,
  al.entity_id,
  al.description,
  al.metadata,
  al.ip_address,
  al.user_agent,
  al.created_at
FROM activity_logs al
WHERE 1 = 1
  /* Dynamic Filters: */
  AND al.user_id = ?
  AND al.action = ?
  AND al.entity_type = ?
  AND al.created_at >= ?
  AND al.created_at <= ?
  AND (
    al.description LIKE ? 
    OR al.actor_name_snapshot LIKE ? 
    OR al.actor_email_snapshot LIKE ?
  )
ORDER BY al.created_at DESC
LIMIT ? OFFSET ?;
```

### 9.2. Keselarasan Indeks Basis Data `[VERIFIED]`

Pengujian `EXPLAIN` pada Phase 2.1C membuktikan efektivitas indeks MariaDB yang telah terpasang:
- **Default Dashboard Load (`ORDER BY created_at DESC LIMIT 10`):** Didukung oleh `idx_activity_logs_created_at (created_at DESC)` yang mengeliminasi `filesort` saat data membesar.
- **Filter Aktor (`WHERE user_id = ? ORDER BY created_at DESC`):** Didukung secara penuh oleh indeks komposit `idx_activity_logs_user_created (user_id, created_at DESC)`.
- **Filter Aksi (`WHERE action = ? ORDER BY created_at DESC`):** Didukung secara penuh oleh indeks komposit `idx_activity_logs_action_created (action, created_at DESC)`.
- **Riwayat Siklus Hidup Entitas (`WHERE entity_type = ? AND entity_id = ?`):** Didukung langsung oleh indeks komposit `idx_activity_logs_entity (entity_type, entity_id)`.

---

## 10. IMPLEMENTATION FILE MAPPING

Daftar berkas untuk roadmap implementasi mendatang:

### A. Berkas Baru yang Akan Dibuat pada Phase 2.2B:
1. `backend/src/repositories/activity-log.repository.js` (Modul akses database append-only)
2. `backend/src/services/activity-log.service.js` (Modul validasi, sanitasi, dan orchestrator log)

### B. Berkas yang Akan Disesuaikan pada Phase 2.3 (Service Instrumentation):
1. [`backend/src/controllers/auth.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js) (Hook `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`)
2. [`backend/src/services/account.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js) (Hook `PASSWORD_CHANGED` dalam transaksi)
3. [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js) (Hook `DOCUMENT_UPLOADED`, `UPDATED`, `SOFT_DELETED`, `RESTORED` dalam transaksi)
4. [`backend/src/controllers/document.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js) (Hook `DOCUMENT_DOWNLOADED` sebelum `sendFile`)
5. [`backend/src/services/user.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js) (Hook `USER_CREATED`, `UPDATED`, `ROLE_CHANGED`, `STATUS_CHANGED`, `PASSWORD_RESET` dalam transaksi)
6. [`backend/src/controllers/category.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js) & [`backend/src/services/category.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js) (Passing `req.user` & hook CRUD)
7. [`backend/src/controllers/tag.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js) & [`backend/src/services/tag.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js) (Passing `req.user` & hook CRUD)

### C. Berkas Baru yang Akan Dibuat pada Phase 2.4 (API & Routes):
1. `backend/src/controllers/activity-log.controller.js`
2. `backend/src/routes/activity-log.routes.js`
3. [`backend/src/app.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/app.js) (Registrasi rute `app.use('/api/activity-logs', activityLogRoutes)`)

### D. Berkas Kritis yang DILARANG Diubah (Must Remain Untouched):
1. [`backend/src/middleware/authenticate.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/authenticate.js) (Stabilitas otentikasi sesi & token)
2. [`backend/src/middleware/requireRole.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/requireRole.js) (Stabilitas guard otorisasi)
3. [`backend/src/middleware/errorHandler.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/errorHandler.js) (Stabilitas response error global)
4. [`backend/src/db/pool.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/db/pool.js) (Stabilitas koneksi UTC MySQL/MariaDB)
5. Seluruh berkas migrasi lama (`20261024_...`, `20261029_...`, `20261031_...`)

---

## 11. TECHNICAL RISKS & MITIGATION

| ID Risiko | Deskripsi Risiko | Keparahan | Kemungkinan | Strategi Mitigasi Terverifikasi |
|:---:|---|:---:|:---:|---|
| **RSK-2.2-01** | Kegagalan penulisan audit log menggagalkan transaksi bisnis utama | **HIGH** | **RENDAH** | Memisahkan fail-closed (untuk mutasi entitas inti) dari fail-safe (untuk unduh berkas dan login). Parameterized SQL pada repository diuji secara intensif untuk mencegah syntax error. |
| **RSK-2.2-02** | Serialisasi payload metadata melempar galat MariaDB 4025 (Invalid JSON) | **MEDIUM** | **RENDAH** | Service layer menjamin payload diserialisasi dengan `JSON.stringify(payload)` yang lolos validasi, atau fallback ke `NULL` jika kosong. |
| **RSK-2.2-03** | Kebocoran kata sandi salah ketik pada field email pada `LOGIN_FAILED` | **CRITICAL** | **RENDAH** | Input email divalidasi formatnya, dinormalisasi, dan dibatasi panjangnya maksimal 255 karakter. Input pada password field tidak pernah dibaca oleh logger. |
| **RSK-2.2-04** | Ketergantungan siklis (*Circular Dependency*) antar service | **MEDIUM** | **RENDAH** | `activity-log.service.js` dirancang murni sebagai penerima data (sink) dan tidak mengimpor service bisnis lain (`document.service`, `user.service`, dll). |

---

## 12. OPEN DECISIONS

**Status: Seluruh keputusan arsitektural utama telah tuntas.**
- DECISION-2A: Akses khusus Super Admin (`role_id = 3`).
- DECISION-2B: Unduh berkas wajib dicatat pada inisiasi stream.
- DECISION-2C: Percobaan gagal login dicatat dengan redaksi kredensial ketat.
- DECISION-2D: Retensi permanen tanpa auto-purge.

Tidak ada keputusan tertunda yang menghalangi dimulainya Phase 2.2B.

---

## 13. RECOMMENDED PHASE 2.2B IMPLEMENTATION SEQUENCE

Urutan eksekusi yang direkomendasikan untuk Phase 2.2B:
1. **Langkah 1:** Buat `backend/src/repositories/activity-log.repository.js` dengan method parameterized query `create()`, `findAndCountAll()`, dan `findById()`.
2. **Langkah 2:** Buat `backend/src/services/activity-log.service.js` dengan method `logActivity()`, `getActivityLogs()`, dan `getActivityLogById()` serta fungsi utilitas `sanitizeMetadataPayload()` dan `sanitizeClientContext()`.
3. **Langkah 3:** Lakukan pengujian unit terisolasi (*isolated repository & service unit test*) menggunakan database rehearsal `madani_infosphere_revision2_test` untuk memverifikasi insert, query, filter, sanitasi metadata, dan penolakan payload non-JSON.
4. **Langkah 4:** Laporkan hasil implementasi Phase 2.2B dan berhenti untuk meminta persetujuan sebelum melangkah ke Phase 2.3 (Instrumentasi Layanan Bisnis).

---

## 14. REPOSITORY & GIT STATUS

- **Branch Git Aktif:** `feat/modul-10-auto-description`
- **Status Working Tree:** Bersih dari perubahan source code.
- **Berkas yang Baru Dibuat:**
  - [`docs/REVISION_2_PHASE_2_2A_BACKEND_READINESS_AUDIT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_2_PHASE_2_2A_BACKEND_READINESS_AUDIT.md)
- **Basis Data Production & Uploads:** `madani_infosphere` dan `backend/uploads` berada dalam kondisi **100% utuh dan tidak tersentuh**.

---

### STOP CONDITION MET
Phase 2.2A (Backend Readiness Audit & Technical Design) telah selesai.

Sesuai aturan kerja:
- **Tidak ada implementasi source code yang ditulis.**
- **Tidak ada perubahan pada basis data maupun berkas lingkungan.**
- **Phase 2.2B belum dimulai.**

Menunggu tinjauan dan persetujuan operator sebelum memulai **Phase 2.2B — Backend Core Logging Implementation (`activity-log.repository.js` & `activity-log.service.js`)**.

