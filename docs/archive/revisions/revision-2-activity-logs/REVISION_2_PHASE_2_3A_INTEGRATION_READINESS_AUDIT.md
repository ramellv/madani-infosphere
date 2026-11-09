# REVISION 2 — PHASE 2.3A: ACTIVITY LOG INTEGRATION READINESS AUDIT REPORT
## Audit Kesiapan Integrasi Activity Log / Audit Trail Terhadap Business Services, Controllers, & Auth Flow

**Status:** AUDIT COMPLETED — READ-ONLY  
**Tanggal:** 2026-11-01  
**Target Environment:** Isolated Test Database `madani_infosphere_revision2_test`  
**Production Database Status:** `madani_infosphere` (100% UNTOUCHED & PROTECTED)  
**Revision 1 Baseline Status:** `madani_infosphere_revision1_test` (100% UNTOUCHED & PROTECTED)  
**Aturan Keamanan:** 100% Read-Only. Tidak ada perubahan source code, database DDL/DML, git mutations, atau modifikasi package.

---

## 1. EXECUTIVE SUMMARY

Audit ini dilakukan untuk memetakan secara faktual dan presisi titik integrasi pencatatan 20 event kanonik Activity Log pada seluruh lapisan controller, service, dan repository aplikasi Madani Infosphere.

### Temuan Utama:
1. **Dukungan Transaksi Database yang Kuat pada Operasi Inti:**
   - Seluruh mutasi dokumen (`uploadDocument`, `updateDocument`, `deleteDocument`, `restoreDocument`), mutasi akun (`changePassword`), dan manajemen pengguna (`createUser`, `updateUser`, `updateUserStatus`, `resetUserPassword`) telah memiliki manajemen transaksi database (`conn.beginTransaction()`) di dalam service layer.
   - Hal ini memungkinkan integrasi `activityLogService.logActivity(..., conn)` secara atomik dalam koneksi transaksi yang sama, sehingga kegagalan logging akan memicu rollback operasi bisnis dan mencegah timbulnya *phantom log* (false positive).
2. **Kebutuhan Modifikasi Konteks Aktor (Actor Context Propagation):**
   - Middleware `authenticate.js` menyediakan `req.user` (`{ user_id, role_id, division_id, session_id }`) dan `req.authSafeUser` (`{ full_name, email, role_name, ... }`).
   - Beberapa controller saat ini hanya meneruskan `req.user` atau bahkan tidak meneruskan konteks aktor sama sekali (`category.controller.js` dan `tag.controller.js`).
   - Agar snapshot identitas aktor tersimpan lengkap tanpa query berulang, controller perlu meneruskan `req.authSafeUser || req.user` dan konteks request (`req.ip`, `req.headers['user-agent']`).
3. **Kategori dan Tag Belum Menggunakan Transaksi:**
   - `category.service.js` dan `tag.service.js` saat ini mengeksekusi operasi database langsung tanpa transaksi `conn.beginTransaction()`. Perlu ditambahkan pembungkus transaksi agar konsisten dengan prinsip ACID logging.
4. **Alur Khusus Logout & Login Failed:**
   - `POST /api/auth/logout` saat ini tidak menggunakan middleware `authenticate.js` dan langsung menghapus baris session di database tanpa mengembalikan informasi profil user ke controller. Diperlukan penyesuaian agar identitas aktor yang melakukan logout dapat dicatat.
   - `LOGIN_FAILED` terjadi sebelum autentikasi selesai; service telah siap mencatat dengan `user_id = null` dan snapshot email percobaan dari input `metadata.attempted_email`.
5. **Kesesuaian Allowlist Metadata 100%:**
   - 20 allowlist metadata yang telah didefinisikan pada `activity-log.service.js` (Phase 2.2B) cocok 100% dengan kebutuhan data bisnis aktual di seluruh service, tanpa memerlukan perubahan skema database maupun pembongkaran filter keamanan.

---

## 2. DAFTAR 20 EVENT KANONIK & LOKASI IMPLEMENTASI AKTUAL

| No | Event Action | Entity Type | Controller Lokasi | Service Lokasi | Transaksional? | Status Kesiapan |
|:---|:---|:---|:---|:---|:---:|:---:|
| 1 | `DOCUMENT_UPLOADED` | document | [`document.controller.js#L51-L65`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L51-L65) | [`document.service.js#L224-L454`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L224-L454) | Ya | READY WITH MODIFICATION |
| 2 | `DOCUMENT_UPDATED` | document | [`document.controller.js#L107-L124`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L107-L124) | [`document.service.js#L517-L673`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L517-L673) | Ya | READY WITH MODIFICATION |
| 3 | `DOCUMENT_SOFT_DELETED` | document | [`document.controller.js#L127-L143`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L127-L143) | [`document.service.js#L685-L737`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L685-L737) | Ya | READY WITH MODIFICATION |
| 4 | `DOCUMENT_RESTORED` | document | [`document.controller.js#L146-L163`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L146-L163) | [`document.service.js#L748-L856`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L748-L856) | Ya | READY WITH MODIFICATION |
| 5 | `DOCUMENT_DOWNLOADED` | document | [`document.controller.js#L84-L104`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L84-L104) | [`document.service.js#L479-L506`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L479-L506) | Tidak (Stream) | READY WITH MODIFICATION |
| 6 | `LOGIN_SUCCESS` | auth | [`auth.controller.js#L32-L65`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js#L32-L65) | [`auth.service.js#L48-L107`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js#L48-L107) | Tidak | READY WITH MODIFICATION |
| 7 | `LOGIN_FAILED` | auth | [`auth.controller.js#L32-L65`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js#L32-L65) | [`auth.service.js#L54-L67`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js#L54-L67) | Tidak | READY WITH MODIFICATION |
| 8 | `LOGOUT` | auth | [`auth.controller.js#L96-L120`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js#L96-L120) | [`auth.service.js#L283-L299`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js#L283-L299) | Tidak | NEEDS DESIGN DECISION |
| 9 | `PASSWORD_CHANGED` | user | [`account.controller.js#L49-L85`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/account.controller.js#L49-L85) | [`account.service.js#L171-L299`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js#L171-L299) | Ya | READY WITH MODIFICATION |
| 10 | `USER_CREATED` | user | [`user.controller.js#L98-L119`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L98-L119) | [`user.service.js#L147-L264`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L147-L264) | Ya | READY WITH MODIFICATION |
| 11 | `USER_UPDATED` | user | [`user.controller.js#L122-L148`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L122-L148) | [`user.service.js#L281-L421`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L281-L421) | Ya | READY WITH MODIFICATION |
| 12 | `USER_ROLE_CHANGED` | user | [`user.controller.js#L122-L148`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L122-L148) | [`user.service.js#L371-L411`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L371-L411) | Ya | READY WITH MODIFICATION |
| 13 | `USER_STATUS_CHANGED` | user | [`user.controller.js#L151-L177`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L151-L177) | [`user.service.js#L435-L531`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L435-L531) | Ya | READY WITH MODIFICATION |
| 14 | `USER_PASSWORD_RESET` | user | [`user.controller.js#L180-L214`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L180-L214) | [`user.service.js#L541-L603`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L541-L603) | Ya | READY WITH MODIFICATION |
| 15 | `CATEGORY_CREATED` | category | [`category.controller.js#L57-L78`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js#L57-L78) | [`category.service.js#L48-L80`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js#L48-L80) | Tidak (Perlu Ditambahkan) | READY WITH MODIFICATION |
| 16 | `CATEGORY_UPDATED` | category | [`category.controller.js#L81-L102`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js#L81-L102) | [`category.service.js#L91-L133`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js#L91-L133) | Tidak (Perlu Ditambahkan) | READY WITH MODIFICATION |
| 17 | `CATEGORY_DELETED` | category | [`category.controller.js#L105-L117`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js#L105-L117) | [`category.service.js#L142-L185`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js#L142-L185) | Tidak (Perlu Ditambahkan) | READY WITH MODIFICATION |
| 18 | `TAG_CREATED` | tag | [`tag.controller.js#L61-L82`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js#L61-L82) | [`tag.service.js#L110-L129`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js#L110-L129) | Tidak (Perlu Ditambahkan) | READY WITH MODIFICATION |
| 19 | `TAG_UPDATED` | tag | [`tag.controller.js#L85-L106`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js#L85-L106) | [`tag.service.js#L139-L168`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js#L139-L168) | Tidak (Perlu Ditambahkan) | READY WITH MODIFICATION |
| 20 | `TAG_DELETED` | tag | [`tag.controller.js#L109-L121`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js#L109-L121) | [`tag.service.js#L178-L198`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js#L178-L198) | Tidak (Perlu Ditambahkan) | READY WITH MODIFICATION |

---

## 3. MAPPING DETAIL: EVENT → CONTROLLER → SERVICE → REPOSITORY → TRANSACTION

### 3.1. Document Domain (5 Events)
1. **`DOCUMENT_UPLOADED`**
   - **Controller:** [`document.controller.js#L51-L65`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L51-L65) (`uploadDocument`).
   - **Service:** [`document.service.js#L224-L454`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L224-L454) (`uploadDocument`).
   - **Repository:** [`document.repository.js#L268-L327`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L268-L327) (`create`) dan [`#L368-L389`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L368-L389) (`setTags`).
   - **Transaction Lifecycle:**
     - Dimulai: [`document.service.js#L399`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L399) (`await conn.beginTransaction()`).
     - Di-commit: [`document.service.js#L424`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L424) (`await conn.commit()`).
     - Rollback & Cleanup: [`document.service.js#L426-L428`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L426-L428) (`await conn.rollback()`, `await cleanupFile()`).
   - **Titik Integrasi Aman:** Tepat sebelum `await conn.commit()` di line 423 menggunakan koneksi transaksi `conn`.

2. **`DOCUMENT_UPDATED`**
   - **Controller:** [`document.controller.js#L107-L124`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L107-L124) (`updateDocument`).
   - **Service:** [`document.service.js#L517-L673`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L517-L673) (`updateDocument`).
   - **Repository:** [`document.repository.js#L416-L457`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L416-L457) (`update`) dan `setTags`.
   - **Transaction Lifecycle:**
     - Dimulai: [`document.service.js#L643`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L643) (`await conn.beginTransaction()`).
     - Di-commit: [`document.service.js#L653`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L653) (`await conn.commit()`).
     - Rollback: [`document.service.js#L655`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L655) (`await conn.rollback()`).
   - **Titik Integrasi Aman:** Line 652 sebelum `conn.commit()` menggunakan `conn`.

3. **`DOCUMENT_SOFT_DELETED`**
   - **Controller:** [`document.controller.js#L127-L143`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L127-L143) (`deleteDocument`).
   - **Service:** [`document.service.js#L685-L737`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L685-L737) (`deleteDocument`).
   - **Repository:** [`document.repository.js#L496-L519`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L496-L519) (`findByIdForUpdate`) dan [`#L521-L548`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L521-L548) (`softDeleteById`).
   - **Transaction Lifecycle:**
     - Dimulai: [`document.service.js#L705`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L705) (`await conn.beginTransaction()`).
     - Di-commit: [`document.service.js#L725`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L725) (`await conn.commit()`).
     - Rollback: [`document.service.js#L727`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L727).
   - **Titik Integrasi Aman:** Line 724 sebelum `conn.commit()` menggunakan `conn`.

4. **`DOCUMENT_RESTORED`**
   - **Controller:** [`document.controller.js#L146-L163`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L146-L163) (`restoreDocument`).
   - **Service:** [`document.service.js#L748-L856`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L748-L856) (`restoreDocument`).
   - **Repository:** [`document.repository.js#L496-L519`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L496-L519) (`findByIdForUpdate`) dan [`#L550-L574`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/document.repository.js#L550-L574) (`restoreById`).
   - **Transaction Lifecycle:**
     - Dimulai: [`document.service.js#L772`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L772) (`await conn.beginTransaction()`).
     - Di-commit: [`document.service.js#L842`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L842) (`await conn.commit()`).
     - Rollback: [`document.service.js#L851`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L851).
   - **Titik Integrasi Aman:** Line 841 sebelum `conn.commit()` menggunakan `conn`.

5. **`DOCUMENT_DOWNLOADED`**
   - **Controller:** [`document.controller.js#L84-L104`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L84-L104) (`downloadDocument`).
   - **Service:** [`document.service.js#L479-L506`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L479-L506) (`getDocumentForDownload`).
   - **Transaction Lifecycle:** None (Non-transaksional).
   - **Titik Integrasi Aman:** Di dalam callback `res.sendFile(absolutePath, async (err) => { ... })` pada controller jika `!err` (transmisi berkas selesai 100% tanpa putus jaringan).

---

### 3.2. Authentication & Account Domain (4 Events)
6. **`LOGIN_SUCCESS`**
   - **Controller:** [`auth.controller.js#L34-L65`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js#L34-L65) (`login`).
   - **Service:** [`auth.service.js#L48-L107`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js#L48-L107) (`login`).
   - **Repository:** [`session.repository.js#L141-L162`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/session.repository.js#L141-L162) (`createSession`).
   - **Titik Integrasi Aman:** Pada `auth.controller.js` setelah `authService.login` berhasil mengembalikan objek token dan user, sebelum mengirimkan `res.status(200)`.

7. **`LOGIN_FAILED`**
   - **Controller:** [`auth.controller.js#L34-L65`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js#L34-L65) (`login`).
   - **Titik Integrasi Aman:** Pada blok `catch (err)` di `auth.controller.js` ketika error berasal dari `AppError` dengan status 401 (`INVALID_CREDENTIALS`) atau 403 (`ACCOUNT_INACTIVE`).
   - **Parameter Pencatatan:** `actor: null`, `metadata: { attempted_email: email, reason: err.code }`.

8. **`LOGOUT`**
   - **Controller:** [`auth.controller.js#L96-L120`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/auth.controller.js#L96-L120) (`logout`).
   - **Service:** [`auth.service.js#L283-L299`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js#L283-L299) (`logout`).
   - **Repository:** [`session.repository.js#L182-L218`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/session.repository.js#L182-L218) (`deleteSessionByHash`, `deleteSessionByIdAndUserId`).
   - **Kondisi:** Endpoint `POST /api/auth/logout` sengaja tidak diberi middleware `authenticate` agar logout tetap dapat menghapus sesi meskipun access token telah kedaluwarsa.
   - **Kebutuhan:** `authService.logout` perlu mengembalikan informasi aktor yang sesinya dicabut sebelum dihapus dari database.

9. **`PASSWORD_CHANGED`**
   - **Controller:** [`account.controller.js#L53-L85`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/account.controller.js#L53-L85) (`changePassword`).
   - **Service:** [`account.service.js#L171-L299`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js#L171-L299) (`changePassword`).
   - **Repository:** [`user.repository.js#L137-L149`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/user.repository.js#L137-L149) (`updatePassword`) dan [`session.repository.js#L220-L230`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/session.repository.js#L220-L230) (`deleteAllSessionsByUserId`).
   - **Transaction Lifecycle:**
     - Dimulai: [`account.service.js#L242`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js#L242) (`await conn.beginTransaction()`).
     - Di-commit: [`account.service.js#L283`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js#L283) (`await conn.commit()`).
     - Rollback: [`account.service.js#L286`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/account.service.js#L286).
   - **Titik Integrasi Aman:** Line 282 sebelum `conn.commit()` menggunakan `conn`.

---

### 3.3. User Management Domain (5 Events)
10. **`USER_CREATED`**
    - **Controller:** [`user.controller.js#L101-L119`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L101-L119) (`createUser`).
    - **Service:** [`user.service.js#L147-L264`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L147-L264) (`createUser`).
    - **Transaction Lifecycle:**
      - Dimulai: [`user.service.js#L216`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L216) (`await conn.beginTransaction()`).
      - Di-commit: [`user.service.js#L255`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L255) (`await conn.commit()`).
    - **Titik Integrasi Aman:** Line 254 sebelum `conn.commit()` menggunakan `conn`.

11. **`USER_UPDATED` & 12. `USER_ROLE_CHANGED`**
    - **Controller:** [`user.controller.js#L125-L148`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L125-L148) (`updateUser`).
    - **Service:** [`user.service.js#L281-L421`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L281-L421) (`updateUser`).
    - **Transaction Lifecycle:**
      - Dimulai: [`user.service.js#L335`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L335) (`await conn.beginTransaction()`).
      - Di-commit: [`user.service.js#L412`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L412) (`await conn.commit()`).
    - **Kondisi Cabang:**
      - Jika `previousRoleId !== roleId`: Log `USER_ROLE_CHANGED` (line 408).
      - Jika profil (nama atau divisi) berubah: Log `USER_UPDATED`.
    - **Titik Integrasi Aman:** Line 411 sebelum `conn.commit()` menggunakan `conn`.

13. **`USER_STATUS_CHANGED`**
    - **Controller:** [`user.controller.js#L154-L177`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L154-L177) (`updateUserStatus`).
    - **Service:** [`user.service.js#L435-L531`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L435-L531) (`updateUserStatus`).
    - **Transaction Lifecycle:**
      - Dimulai: [`user.service.js#L456`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L456) (`await conn.beginTransaction()`).
      - Di-commit: [`user.service.js#L522`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L522) (`await conn.commit()`).
    - **Titik Integrasi Aman:** Line 521 sebelum `conn.commit()` menggunakan `conn`.

14. **`USER_PASSWORD_RESET`**
    - **Controller:** [`user.controller.js#L183-L214`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/user.controller.js#L183-L214) (`resetPassword`).
    - **Service:** [`user.service.js#L541-L603`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L541-L603) (`resetUserPassword`).
    - **Transaction Lifecycle:**
      - Dimulai: [`user.service.js#L566`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L566) (`await conn.beginTransaction()`).
      - Di-commit: [`user.service.js#L594`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/user.service.js#L594) (`await conn.commit()`).
    - **Titik Integrasi Aman:** Line 593 sebelum `conn.commit()` menggunakan `conn`.

---

### 3.4. Category & Tag Domain (6 Events)
15. **`CATEGORY_CREATED`**, 16. **`CATEGORY_UPDATED`**, 17. **`CATEGORY_DELETED`**
    - **Controller:** [`category.controller.js#L60-L117`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/category.controller.js#L60-L117).
    - **Service:** [`category.service.js#L48-L185`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/category.service.js#L48-L185).
    - **Status Transaksi:** Saat ini **belum transaksional**.
    - **Kebutuhan Integrasi:**
      - Tambahkan transaksi `conn = await pool.getConnection(); await conn.beginTransaction(); ... await conn.commit()`.
      - Controller wajib meneruskan `actor: req.authSafeUser || req.user` dan requestContext.

18. **`TAG_CREATED`**, 19. **`TAG_UPDATED`**, 20. **`TAG_DELETED`**
    - **Controller:** [`tag.controller.js#L64-L121`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/tag.controller.js#L64-L121).
    - **Service:** [`tag.service.js#L110-L198`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/tag.service.js#L110-L198).
    - **Status Transaksi:** Saat ini **belum transaksional**.
    - **Kebutuhan Integrasi:**
      - Tambahkan transaksi `conn.beginTransaction()`.
      - Controller wajib meneruskan konteks aktor.

---

## 4. RISIKO TRANSAKSI DAN FILESYSTEM

### 4.1. Analisis Filesystem pada Upload Dokumen
- **Fakta:** Multer middleware (`uploadMiddleware`) mengeksekusi penulisan berkas fisik ke disk sebelum handler controller dieksekusi.
- **Mekanisme Proteksi:**
  - `document.service.js` memiliki fungsi `cleanupFile()` ([`document.service.js#L225-L229`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L225-L229)) yang memanggil `safeUnlink(file.path)`.
  - Jika `logActivity` diintegrasikan di dalam transaksi sebelum `conn.commit()`, dan penulisan log gagal (misalnya koneksi DB terputus), blok `catch (dbErr)` otomatis memanggil:
    ```javascript
    await conn.rollback();
    await cleanupFile();
    throw dbErr;
    ```
- **Kesimpulan Risiko:** Nol berkas *orphan*. Jika logging gagal, transaksi dibatalkan dan berkas fisik yang baru diunggah dihapus seketika.

### 4.2. Analisis Filesystem pada Restore Dokumen
- **Fakta:** `restoreDocument` secara eksplisit memeriksa keberadaan dan keterbacaan berkas fisik di disk ([`document.service.js#L799-L806`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L799-L806)) menggunakan `fs.promises.access(absolutePath, fs.constants.R_OK)`.
- **Kesimpulan Risiko:** Berkas fisik dijamin ada sebelum status database diubah dari soft-deleted. Integrasi log `DOCUMENT_RESTORED` di dalam transaksi menjamin audit log hanya tercipta jika pemulihan berkas dan database 100% valid.

### 4.3. Analisis Transaksi Kategori dan Tag
- **Fakta:** Operasi kategori dan tag saat ini menggunakan panggilan langsung ke pool tanpa transaksi.
- **Risiko Jika Tidak Diubah:** Jika operasi database berhasil tetapi penulisan activity log gagal, entitas kategori/tag akan tetap tercipta di database tanpa jejak audit.
- **Solusi:** Bungkus operasi mutasi kategori dan tag dalam transaksi database `pool.getConnection()` yang menyatukan mutasi entitas dan penulisan log aktivitas.

---

## 5. RISIKO AUTHENTICATION DAN DOWNLOAD

### 5.1. Analisis Unduhan Dokumen (`DOCUMENT_DOWNLOADED`)
- **Fakta:** Operasi unduh bersifat streaming data (`res.sendFile(absolutePath)`).
- **Risiko False Positive:** Jika log dicatat sebelum `res.sendFile`, log akan tetap tercipta meskipun pengguna membatalkan unduhan di tengah jalan atau koneksi terputus.
- **Solusi Rekomendasi:** Catat log di dalam callback `res.sendFile(path, callback)`:
  ```javascript
  res.sendFile(absolutePath, async (err) => {
    if (!err) {
      // File berhasil terkirim utuh ke browser klien
      await activityLogService.logActivity({
        action: 'DOCUMENT_DOWNLOADED',
        entityType: 'document',
        entityId: documentId,
        description: `Mengunduh berkas dokumen '${fileName}'`,
        actor: req.authSafeUser || req.user,
        metadata: { document_id: documentId, title: docTitle, file_name: fileName, file_size: fileSize },
        requestContext: { ip: req.ip, userAgent: req.headers['user-agent'] },
      }).catch(logErr => console.error('[ACTIVITY_LOG_WARN]', logErr.message));
    }
  });
  ```

### 5.2. Analisis `LOGIN_SUCCESS` dan `LOGIN_FAILED`
- **Fakta:** Login adalah operasi non-transaksional terkait sesi.
- **Keamanan Kredensial:** Password **tidak pernah** dimasukkan ke dalam payload `logActivity`.
- **Policy Kegagalan Logging:** Jika database log sedang sibuk atau mengalami kendala sesaat ketika pengguna berhasil login, apakah login pengguna harus dibatalkan (fail-closed) atau diizinkan masuk dengan peringatan log (fail-safe)?
  - **Rekomendasi:** Gunakan pendekatan **fail-safe** pada event auth non-transaksional (`.catch(console.error)`) agar kegagalan audit trail sekunder tidak mengunci seluruh pengguna dari akses masuk sistem, ATAU opsi fail-closed jika kebijakan mengharuskan audit mutlak. (Lihat Bagian 11 Keputusan Desain).

---

## 6. KESESUAIAN ACTOR CONTEXT

### 6.1. Perbedaan `req.user` vs `req.authSafeUser`
Berdasarkan audit terhadap [`authenticate.js#L101-L108`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/authenticate.js#L101-L108) dan [`auth.service.js#L254-L270`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/auth.service.js#L254-L270):
- **`req.user`** memuat: `{ user_id, role_id, division_id, session_id }`.
- **`req.authSafeUser`** memuat: `{ user_id, full_name, email, role_id, role_name, division_id, division_name }`.

### 6.2. Evaluasi Fungsi `normalizeActor` pada `activity-log.service.js`
[`activity-log.service.js#L225-L255`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/activity-log.service.js#L225-L255) mengekstrak:
- Nama: `actor.full_name || actor.name`
- Email: `actor.email`
- Peran: `actor.role_name || actor.role || ROLE_NAMES[actor.role_id]`

**Temuan Krusial:** Jika controller hanya meneruskan `req.user`, atribut `full_name` dan `email` bernilai `null` sehingga snapshot nama dan email aktor di tabel `activity_logs` akan kosong!
**Rekomendasi Wajib:** Seluruh controller wajib meneruskan `actor: req.authSafeUser || req.user` atau objek gabungan `{ ...req.user, ...req.authSafeUser }`.

---

## 7. KESESUAIAN METADATA ALLOWLIST

Audit membandingkan allowlist pada `activity-log.service.js` dengan data yang tersedia di setiap domain:

| Event Action | Metadata Allowlist di Service | Ketersediaan Data di Service/Controller | Catatan Kesesuaian |
|:---|:---|:---|:---|
| `DOCUMENT_UPLOADED` | `title, module, section_id, section_name, category_id, category_name, file_name, file_size, tags` | Tersedia lengkap dari entity lookups (`sectionRecord`, `categoryRecord`, `tagIds`) | **100% Cocok** |
| `DOCUMENT_UPDATED` | `document_id, title, module, updated_fields, old_title, new_title, old_category, new_category, old_section, new_section` | Tersedia dari `doc` lama dan `updateData` | **100% Cocok** |
| `DOCUMENT_SOFT_DELETED` | `document_id, title, module, section_name, category_name, file_name` | Tersedia dari `doc` ter-lock | **100% Cocok** |
| `DOCUMENT_RESTORED` | `document_id, title, module, section_name, category_name, file_name` | Tersedia dari `doc` ter-lock | **100% Cocok** |
| `DOCUMENT_DOWNLOADED` | `document_id, title, module, file_name, file_size` | Tersedia dari lookup dokumen | **100% Cocok** |
| `LOGIN_SUCCESS` | `session_id, email, role_name` | Tersedia dari `safeUser` & session creation | **100% Cocok** |
| `LOGIN_FAILED` | `attempted_email, reason` | Tersedia dari body request & catch error code | **100% Cocok** |
| `LOGOUT` | `session_id, reason` | Tersedia dari session lookup | **100% Cocok** |
| `PASSWORD_CHANGED` | `action_type, revoked_sessions_count` | Tersedia di service | **100% Cocok** |
| `USER_CREATED` | `target_user_id, target_name, target_email, role_id, role_name, division_id, division_name` | Tersedia dari hasil insert & lookup role/divisi | **100% Cocok** |
| `USER_UPDATED` | `target_user_id, target_name, target_email, updated_fields, division_id, division_name` | Tersedia dari `lockedTarget` & parameter | **100% Cocok** |
| `USER_ROLE_CHANGED` | `target_user_id, target_name, target_email, old_role_id, old_role_name, new_role_id, new_role_name` | Tersedia dari komparasi `previousRoleId !== roleId` | **100% Cocok** |
| `USER_STATUS_CHANGED` | `target_user_id, target_name, target_email, is_active, status_label` | Tersedia dari komparasi status | **100% Cocok** |
| `USER_PASSWORD_RESET` | `target_user_id, target_name, target_email, reset_by_admin` | Tersedia di service | **100% Cocok** |
| `CATEGORY_CREATED` | `category_id, category_name` | Tersedia dari insertId & nama | **100% Cocok** |
| `CATEGORY_UPDATED` | `category_id, old_name, new_name` | Tersedia dari `existingCategory` & nama baru | **100% Cocok** |
| `CATEGORY_DELETED` | `category_id, category_name` | Tersedia dari `existing` | **100% Cocok** |
| `TAG_CREATED` | `tag_id, tag_name` | Tersedia dari insertId & nama | **100% Cocok** |
| `TAG_UPDATED` | `tag_id, old_name, new_name` | Tersedia dari `existingTag` & nama baru | **100% Cocok** |
| `TAG_DELETED` | `tag_id, tag_name` | Tersedia dari `existing` | **100% Cocok** |

---

## 8. REKOMENDASI URUTAN IMPLEMENTASI BERTAHAP

Untuk menjaga stabilitas sistem dan meminimalkan risiko regresi, implementasi integrasi direkomendasikan dibagi menjadi 3 sub-phase vertikal:

### Phase 2.3B — Document & Download Integration (5 Events)
- Fokus: Modul dokumen yang merupakan *core asset* sistem.
- File target: `document.controller.js`, `document.service.js`.
- Events: `DOCUMENT_UPLOADED`, `DOCUMENT_UPDATED`, `DOCUMENT_SOFT_DELETED`, `DOCUMENT_RESTORED`, `DOCUMENT_DOWNLOADED`.
- Verifikasi: Pengujian integritas transaksi rollback saat upload gagal, integritas file, dan unduhan dokumen.

### Phase 2.3C — Authentication & User Management Integration (9 Events)
- Fokus: Jalur keamanan, login/logout, password change, dan Super Admin user management.
- File target: `auth.controller.js`, `auth.service.js`, `account.controller.js`, `account.service.js`, `user.controller.js`, `user.service.js`.
- Events: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `LOGOUT`, `PASSWORD_CHANGED`, `USER_CREATED`, `USER_UPDATED`, `USER_ROLE_CHANGED`, `USER_STATUS_CHANGED`, `USER_PASSWORD_RESET`.
- Verifikasi: Pengujian kegagalan login tanpa kebocoran kredensial, perubahan password mandiri, dan mutasi role/status pengguna.

### Phase 2.3D — Master Data Integration & Super Admin Activity Log API (6 Events + 2 Endpoints)
- Fokus: Kategori, Tag, dan penyediaan HTTP API untuk tampilan UI Activity Log.
- File target: `category.controller.js`, `category.service.js`, `tag.controller.js`, `tag.service.js`, pembuatan `activity-log.controller.js`, dan registrasi `activity-log.routes.js`.
- Events: `CATEGORY_CREATED`, `CATEGORY_UPDATED`, `CATEGORY_DELETED`, `TAG_CREATED`, `TAG_UPDATED`, `TAG_DELETED`.
- Endpoints: `GET /api/activity-logs` dan `GET /api/activity-logs/:id` (Super Admin only).
- Verifikasi: Pengujian paginasi, filter audit log, dan verifikasi hak akses role guard.

---

## 9. DAFTAR FILE YANG PERLU DIUBAH PADA PHASE BERIKUTNYA

### Pada Phase 2.3B:
1. `backend/src/controllers/document.controller.js`
   - Meneruskan `actor: req.authSafeUser || req.user` dan `requestContext: { ip: req.ip, userAgent: req.headers['user-agent'] }` ke `documentService`.
   - Menambahkan pencatatan `DOCUMENT_DOWNLOADED` pada callback `res.sendFile`.
2. `backend/src/services/document.service.js`
   - Memanggil `activityLogService.logActivity(..., conn)` di dalam transaksi pada `uploadDocument`, `updateDocument`, `deleteDocument`, dan `restoreDocument`.

### Pada Phase 2.3C:
1. `backend/src/controllers/auth.controller.js`
   - Mencatat `LOGIN_SUCCESS` dan `LOGIN_FAILED`.
   - Mengambil identitas user sebelum logout untuk mencatat `LOGOUT`.
2. `backend/src/services/auth.service.js`
   - Menyesuaikan `logout` agar mengembalikan data aktor yang sesinya dihapus.
3. `backend/src/controllers/account.controller.js`
   - Meneruskan `req.authSafeUser` dan request context ke `changePassword`.
4. `backend/src/services/account.service.js`
   - Memanggil `activityLogService.logActivity(..., conn)` di dalam transaksi `changePassword`.
5. `backend/src/controllers/user.controller.js`
   - Meneruskan `req.authSafeUser` dan request context ke seluruh fungsi mutasi user.
6. `backend/src/services/user.service.js`
   - Memanggil `activityLogService.logActivity(..., conn)` di dalam transaksi pada `createUser`, `updateUser`, `updateUserStatus`, dan `resetUserPassword`.

### Pada Phase 2.3D:
1. `backend/src/controllers/category.controller.js` & `backend/src/services/category.service.js`
   - Menambahkan transaksi dan pencatatan log kategori.
2. `backend/src/controllers/tag.controller.js` & `backend/src/services/tag.service.js`
   - Menambahkan transaksi dan pencatatan log tag.
3. `backend/src/controllers/activity-log.controller.js` (FILE BARU)
   - Handler untuk `GET /api/activity-logs` dan `GET /api/activity-logs/:id`.
4. `backend/src/routes/activity-log.routes.js` (FILE BARU)
   - Pendaftaran rute dengan middleware `authenticate` dan `requireRole(ROLE_ID.SUPER_ADMIN)`.
5. `backend/src/app.js`
   - Mounting rute `/api/activity-logs`.

---

## 10. RISIKO DAN LANGKAH MITIGASI

| No | Potensi Risiko | Tingkat Risiko | Mekanisme Mitigasi |
|:---|:---|:---:|:---|
| 1 | Kebocoran kredensial pada metadata log | Kritis | **Allowlist-only sanitization**: Hanya field terdaftar yang disimpan. Field seperti password, token, hash otomatis dibuang. |
| 2 | Pemalsuan identitas aktor audit | Kritis | Aktor diambil **hanya** dari `req.authSafeUser` / `req.user` yang telah didekode dari JWT oleh middleware, bukan dari body request. |
| 3 | False positive log jika transaksi bisnis gagal | Tinggi | Operasi database mutasi bisnis dan penulisan activity log menggunakan **koneksi transaksi yang sama (`conn`)** sebelum `commit`. |
| 4 | File orphan pada upload dokumen jika log gagal | Sedang | Mekanisme `cleanupFile()` otomatis memanggil `safeUnlink` saat rollback transaksi terjadi. |
| 5 | Penebakan email/akun pada `LOGIN_FAILED` | Sedang | Pesan error ke klien tetap generik (`"Email atau kata sandi salah."`), sementara detail kegagalan dicatat secara internal di audit trail. |

---

## 11. KEPUTUSAN YANG MEMBUTUHKAN PERSETUJUAN OPERATOR (USER DECISIONS)

Sebelum melangkah ke implementasi Phase 2.3B, terdapat 3 keputusan teknis yang perlu disepakati:

1. **Kebijakan Fail-Safe vs Fail-Closed pada Auth Events (`LOGIN_SUCCESS` / `LOGOUT`):**
   - *Opsi A (Fail-Safe — Direkomendasikan):* Jika penulisan activity log ke database mengalami timeout atau error sesaat saat login berhasil, pengguna tetap diizinkan login dan error dicatat ke console log (`console.error('[ACTIVITY_LOG_FAILED]', err)`). Ini mencegah sistem terkunci total hanya karena gangguan log sekunder.
   - *Opsi B (Fail-Closed):* Jika log gagal ditulis, proses login dibatalkan dan pengguna menerima error 500.
2. **Penanganan Konteks Aktor pada Logout:**
   - *Opsi A (Direkomendasikan):* Di dalam `authService.logout`, lookup sesi dilakukan terlebih dahulu untuk mendapatkan `user_id` sebelum baris sesi dihapus, sehingga event `LOGOUT` dapat merekam snapshot nama dan email pengguna yang keluar.
   - *Opsi B:* Event `LOGOUT` dicatat secara anonim hanya dengan `session_id`.
3. **Pemberlakuan Transaksi pada Master Data Kategori dan Tag:**
   - *Opsi A (Direkomendasikan):* Menambahkan `conn.beginTransaction()` pada mutasi kategori dan tag agar penulisan log bersifat atomik dengan perubahan data.
   - *Opsi B:* Menulis log secara terpisah setelah mutasi kategori/tag tanpa transaksi.

---

## 12. HASIL VERIFIKASI AKHIR

Audit ini diselesaikan dalam mode **READ-ONLY murni**:
- Tidak ada file source code yang diubah.
- Tidak ada SQL DDL atau DML yang dieksekusi.
- Database production `madani_infosphere` dan baseline `madani_infosphere_revision1_test` 100% aman dan tidak tersentuh.
- Status git tetap dalam kondisi bersih dari mutasi tidak terotorisasi.

Pekerjaan dihentikan di sini sesuai instruksi untuk menunggu peninjauan dan persetujuan dari Operator sebelum melanjutkan ke tahap implementasi.

