# REVISION 2 — PHASE 2.2B: BACKEND CORE LOGGING IMPLEMENTATION REPORT
## Madani Infosphere — Activity Log / Audit Trail Core Foundation

**Status:** COMPLETED (ALL 20 UNIT & INTEGRATION TESTS PASSED — 100%)  
**Tanggal:** 2026-11-01  
**Target Environment:** Isolated Test Database `madani_infosphere_revision2_test`  
**Production Database Status:** `madani_infosphere` (100% UNTOUCHED & PROTECTED)  
**Revision 1 Baseline Status:** `madani_infosphere_revision1_test` (100% UNTOUCHED & PROTECTED)  

---

## 1. DAFTAR FILE YANG DIBUAT

Dalam Phase 2.2B, dua komponen backend inti untuk Activity Log telah diimplementasikan secara terisolasi tanpa memodifikasi controller, route, middleware, atau service bisnis yang ada:

1. [`backend/src/repositories/activity-log.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/activity-log.repository.js)
   - Ukuran: ~5.3 KB (148 baris)
   - Scope: Akses data murni MariaDB/MySQL menggunakan `mysql2/promise`
   - Fungsi utama: `create`, `findAndCountAll`, `findById`, `toActivityLogObject`
   - Kebijakan keamanan: Tidak ada fungsi `update`, `delete`, atau `truncate` (Append-Only Enforcement).

2. [`backend/src/services/activity-log.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/activity-log.service.js)
   - Ukuran: ~14.2 KB (365 baris)
   - Scope: Validasi domain, normalisasi aktor & klien, pembersihan metadata terotorisasi (allowlist), penegakan otorisasi role (Super Admin guard).
   - Fungsi utama: `logActivity`, `getActivityLogs`, `getActivityLogById`, `sanitizeMetadata`, `sanitizeClientContext`, `normalizeActor`.

---

## 2. REPOSITORY IMPLEMENTATION DETAILS

Activity Log Repository dirancang mengikuti arsitektur pola repository yang konsisten dengan repository lain di Madani Infosphere (`document.repository.js`, `user.repository.js`), dengan kekhususan append-only.

### 2.1. Parameterized Queries & Keamanan Injeksi
Semua query SQL menggunakan placeholder `?` parameterized queries. Filter dinamis disusun menggunakan klausa `WHERE 1=1` dengan penambahan array parameter aman.

### 2.2. Mendukung `connection` Opsional (Dukungan Transaksi Caller)
Setiap method menerima parameter opsional `connection = null`. Jika `connection` disediakan oleh caller (misalnya koneksi transaksi dari `await pool.getConnection()`), repository menggunakan koneksi tersebut. Jika tidak, repository secara otomatis menggunakan `pool` bawaan aplikasi.

```javascript
// Cuplikan backend/src/repositories/activity-log.repository.js
async create(logData, connection = null) {
  const executor = connection || pool;
  const sql = `
    INSERT INTO activity_logs (
      user_id,
      actor_name_snapshot,
      actor_email_snapshot,
      actor_role_snapshot,
      action,
      entity_type,
      entity_id,
      description,
      metadata,
      ip_address,
      user_agent,
      created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())
  `;
  const [result] = await executor.execute(sql, [ ... ]);
  return result.insertId;
}
```

### 2.3. Fungsi `findAndCountAll(params, connection)`
Mendukung pagination aman, filtering multi-kriteria, dan penghitungan total records:
- **Filter yang didukung:** `action`, `entityType`, `userId`, `startDate`, `endDate`, `search`.
- **Search:** Mencari di kolom `description`, `actor_name_snapshot`, dan `actor_email_snapshot` menggunakan format LIKE aman `?` (`%term%`).
- **Sorting:** Aman dan terstandarisasi strictly ke `al.created_at DESC, al.activity_log_id DESC`.
- **Output:** Mengembalikan objek `{ logs: [...], pagination: { total_items, total_pages, current_page, limit } }`.

### 2.4. Mapping Objek `toActivityLogObject(row)`
Mengonversi baris tabel flat menjadi struktur JSON yang bersih, aman, dan konsisten:
- Mengurai `metadata` JSON menjadi objek JavaScript (mengembalikan `null` jika parsing gagal atau data null).
- Mengelompokkan atribut snapshot ke dalam objek `actor`: `{ user_id, name, email, role }`.
- Mengelompokkan konteks klien ke dalam objek `client`: `{ ip_address, user_agent }`.

---

## 3. SERVICE IMPLEMENTATION DETAILS

Activity Log Service menjadi lapisan gerbang validasi bisnis dan sanitasi keamanan.

### 3.1. Penegakan Peran Super Admin (`role_id === 3`)
Sesuai dengan SRS dan Technical Design Phase 2.0, log aktivitas sistem hanya boleh dibaca oleh Super Admin.
Fungsi `getActivityLogs` dan `getActivityLogById` mengecek `currentUser.role_id === ROLE_ID.SUPER_ADMIN` (nilai 3). Jika aktor adalah Staff (`role_id: 1`) atau Admin/Kepala Divisi (`role_id: 2`), service segera melemparkan `AppError('Akses ditolak: Hanya Super Admin yang diizinkan...', 403)`.

### 3.2. Penanganan Eksepsi & Propagasi Transaksi
- `logActivity` **tidak** menelan (swallow) error database. Jika terjadi pelanggaran Foreign Key atau kegagalan koneksi MariaDB, error dipropagasikan langsung ke caller agar caller dapat menjalankan rollback transaksi bisnis secara konsisten.
- `logActivity` tidak secara sepihak memanggil `beginTransaction`, `commit`, atau `rollback`. Caller tetap memegang kendali penuh atas daur hidup transaksi.

---

## 4. CANONICAL 20-EVENT CATALOG & ENTITY TYPES

Service mendefinisikan katalog kanonik berisi 20 aksi sistem terstruktur dan 6 jenis entitas:

### 4.1. Entity Types
- `document`
- `user`
- `auth`
- `category`
- `tag`
- `system`

### 4.2. Action Catalog (20 Kanonik)
| No | Action Name | Entity Type | Kategori Bisnis |
|:---|:---|:---|:---|
| 1 | `DOCUMENT_UPLOADED` | document | Manajemen Dokumen |
| 2 | `DOCUMENT_UPDATED` | document | Manajemen Dokumen |
| 3 | `DOCUMENT_SOFT_DELETED` | document | Manajemen Dokumen (Tempat Sampah) |
| 4 | `DOCUMENT_RESTORED` | document | Manajemen Dokumen (Pemulihan) |
| 5 | `DOCUMENT_PERMANENTLY_DELETED` | document | Manajemen Dokumen (Retensi Permanen) |
| 6 | `DOCUMENT_DOWNLOADED` | document | Audit Akses Dokumen |
| 7 | `USER_CREATED` | user | Manajemen Pengguna |
| 8 | `USER_UPDATED` | user | Manajemen Pengguna |
| 9 | `USER_DEACTIVATED` | user | Manajemen Pengguna |
| 10 | `USER_ACTIVATED` | user | Manajemen Pengguna |
| 11 | `USER_DELETED` | user | Manajemen Pengguna |
| 12 | `LOGIN_SUCCESS` | auth | Keamanan & Akses |
| 13 | `LOGIN_FAILED` | auth | Keamanan & Akses |
| 14 | `LOGOUT` | auth | Keamanan & Akses |
| 15 | `PASSWORD_CHANGED` | user | Keamanan & Akses |
| 16 | `PASSWORD_RESET` | user | Keamanan & Akses |
| 17 | `CATEGORY_CREATED` | category | Metadata Dokumen |
| 18 | `CATEGORY_DELETED` | category | Metadata Dokumen |
| 19 | `TAG_CREATED` | tag | Metadata Dokumen |
| 20 | `TAG_DELETED` | tag | Metadata Dokumen |

Setiap panggilan `logActivity` dengan action di luar daftar ini ditolak dengan `AppError 400` ("Aksi aktivitas '...' tidak valid atau tidak terdaftar.").

---

## 5. METADATA ALLOWLIST & CREDENTIAL ELIMINATION

Untuk mencegah kebocoran informasi kredensial, token sesi, password hash, dan struktur data bersarang yang tidak terduga, service menerapkan mekanisme **Strict Per-Action Allowlist** (Bukan denylist/blacklist).

### 5.1. Spesifikasi Allowlist Kunci per Action
- `DOCUMENT_UPLOADED`: `['title', 'file_name', 'file_size', 'mime_type', 'module', 'category_id', 'category_name']`
- `DOCUMENT_UPDATED`: `['title', 'changed_fields', 'module', 'category_id']`
- `DOCUMENT_SOFT_DELETED`: `['title', 'module', 'delete_reason']`
- `DOCUMENT_RESTORED`: `['title', 'module']`
- `DOCUMENT_PERMANENTLY_DELETED`: `['title', 'module', 'file_name']`
- `DOCUMENT_DOWNLOADED`: `['title', 'file_name', 'module']`
- `USER_CREATED`: `['target_user_id', 'target_name', 'target_email', 'role_name', 'division_name']`
- `USER_UPDATED`: `['target_user_id', 'target_name', 'target_email', 'changed_fields']`
- `USER_DEACTIVATED`: `['target_user_id', 'target_name', 'target_email', 'reason']`
- `USER_ACTIVATED`: `['target_user_id', 'target_name', 'target_email']`
- `USER_DELETED`: `['target_user_id', 'target_name', 'target_email']`
- `LOGIN_SUCCESS`: `['login_method', 'auth_provider']`
- `LOGIN_FAILED`: `['attempted_email', 'reason']`
- `LOGOUT`: `['session_duration_seconds']`
- `PASSWORD_CHANGED`: `['action_type', 'revoked_sessions_count']`
- `PASSWORD_RESET`: `['target_user_id', 'reset_by']`
- `CATEGORY_CREATED`: `['category_name', 'category_id']`
- `CATEGORY_DELETED`: `['category_name', 'category_id']`
- `TAG_CREATED`: `['tag_name', 'tag_id']`
- `TAG_DELETED`: `['tag_name', 'tag_id']`

### 5.2. Pembersihan Kredensial Sensitif
Semua kunci sensitif berikut otomatis tereliminasi tanpa terkecuali:
- `password`, `new_password`, `current_password`, `old_password`
- `password_hash`, `token`, `session_token`, `refresh_token`, `jwt`
- `session_secret`, `secret_key`, `auth_header`, `cookie`
- Nilai non-primitif (objek bersarang, function, symbol) difilter atau diubah menjadi representasi aman.

---

## 6. ACTOR CONTEXT & REQUEST CONTEXT NORMALIZATION

### 6.1. Normalisasi Snapshot Aktor
Data snapshot identitas (`actor_name_snapshot`, `actor_email_snapshot`, `actor_role_snapshot`) diambil secara eksklusif dari data sesi terverifikasi (`req.user` / `req.authSafeUser`), bukan dari parameter request body pengguna:
- **`user_id`**: Integer valid ID pengguna dari token JWT atau `null`.
- **`actor_name_snapshot`**: Maksimal 255 karakter, trimmed.
- **`actor_email_snapshot`**: Maksimal 255 karakter, lowercase, trimmed.
- **`actor_role_snapshot`**: Menggunakan mapping nama role dari `constants/roles.js` (misalnya `Super Admin`, `Admin`, `Staff`).

### 6.2. Penanganan Kasus Khusus: `LOGIN_FAILED`
Saat percobaan login gagal, user belum terautentikasi dan sesi belum ada.
- `user_id` diset ke `null`.
- `actor_name_snapshot` diset ke `null`.
- `actor_email_snapshot` diisi dengan email yang dicoba dimasukkan pengguna dari `metadata.attempted_email` (dibersihkan dan di-lowercase).
- `actor_role_snapshot` diset ke `null` atau `Anonymous`.

### 6.3. Sanitasi Client Context (IP & User-Agent)
- **IP Address:** Di-trim dan dipotong maksimal 45 karakter (mendukung IPv4 dan IPv6).
- **User Agent:** Dihilangkan dari karakter kontrol (`[\x00-\x1F\x7F]`, carriage return `\r`, newline `\n`, null byte `\0`), dan dipotong maksimal 255 karakter sesuai kapasitas kolom database.

---

## 7. HASIL PENGUJIAN LENGKAP (20 TEST CASES)

Suite pengujian dieksekusi menggunakan script `scratch/test_phase_2_2b.js` yang terhubung secara khusus ke isolated test database `madani_infosphere_revision2_test`.

### 7.1. Log Output Eksekusi Pengujian
```text
================================================================
 PHASE 2.2B: BACKEND CORE LOGGING REPOSITORY & SERVICE TEST
================================================================
[safety] Connecting to MariaDB and verifying isolated target database...
[safety] Active Database context: madani_infosphere_revision2_test
[safety] Target database verification PASSED.
[safety] Using fixtures: SuperAdmin(user_id=1), Admin(user_id=11), Staff(user_id=12)

--- PART 1: REPOSITORY TESTS ---

[Test 1] Repository: create() with connection pool...
[Test 1] Inserted log ID: 11
[Test 1] PASS

[Test 2] Repository: create() within transaction connection...
[Test 2] Transaction committed. Inserted log ID: 12
[Test 2] PASS

[Test 3] Repository: findAndCountAll() without filters...
[Test 3] Retrieved 9 logs. Total items: 9
[Test 3] PASS

[Test 4] Repository: findAndCountAll() with combined filters...
[Test 4] Filtered result count: 1
[Test 4] PASS

[Test 5] Repository: findById() for existing ID...
[Test 5] Successfully retrieved log: Mengunggah dokumen laporan tahunan
[Test 5] PASS

[Test 6] Repository: findById() for non-existent ID...
[Test 6] PASS (returned null as expected)

[Test 7] Repository: SQL injection resilience check...
[Test 7] SQLi attempt returned 0 logs (parameterized cleanly).
[Test 7] PASS

--- PART 2: SERVICE TESTS ---

[Test 8] Service: logActivity() with valid canonical action...
[Test 8] Inserted via service: ID 13
[Test 8] PASS

[Test 9] Service: Reject unknown action code...
[Test 9] Expected error caught: Aksi aktivitas 'ARBITRARY_UNKNOWN_ACTION' tidak valid atau tidak terdaftar.
[Test 9] PASS

[Test 10] Service: Reject invalid entity type...
[Test 10] Expected error caught: Tipe entitas 'invalid_entity_type' tidak valid.
[Test 10] PASS

[Test 11] Service: Normalization of verified actor context...
[Test 11] PASS: Actor snapshots correctly recorded in database

[Test 12] Service: LOGIN_FAILED recording without authenticated actor...
[Test 12] Recorded failed login. Email snapshot: hacker_attack@madani.org, user_id: null
[Test 12] PASS

[Test 13 & 14] Service: Metadata allowlist & credential elimination...
[Test 13 & 14] Stored metadata: {"action_type":"SELF_SERVICE","revoked_sessions_count":3}
[Test 13 & 14] PASS: Forbidden credentials completely stripped; allowed keys preserved

[Test 15] Service: Metadata NULL accepted...
[Test 15] PASS

[Test 16] Service: IP & User-Agent sanitization...
[Test 16] Sanitized IP: '2001:0db8:85a3:0000:0000:8a2e:0370:7334'
[Test 16] Sanitized UA: 'Mozilla/5.0 (Windows NT 10.0)EvilHeader: InjectionTest'
[Test 16] PASS: IP trimmed; User-Agent control characters eliminated

[Test 17] Service: Database error propagation...
[Test 17] Expected DB error propagated: ER_NO_REFERENCED_ROW_2 (1452)
[Test 17] PASS: Error propagated to caller without masking

[Test 18] Service: Transaction rollback remains caller responsibility...
[Test 18] Log written within transaction: ID 19
[Test 18] Caller executed conn.rollback()
[Test 18] PASS: Rollback verified; zero phantom logs created

[Test 19] Service: Role authorization guard on getActivityLogs()...
[Test 19] PASS: Staff & Admin rejected (403); Super Admin accepted (10 logs retrieved)

[Test 20] Service: Date range validation (startDate > endDate)...
[Test 20] PASS: Inverted date range rejected with 400

--- CLEANUP FIXTURES ---
Cleaning up 7 test fixture log rows from madani_infosphere_revision2_test...
Test fixtures cleaned up successfully.

================================================================
 ALL 20 UNIT & INTEGRATION TESTS PASSED (100% SUCCESS)
================================================================
```

### 7.2. Matriks Pengujian 20 Test Cases
| No | Deskripsi Pengujian | Lapisan | Status | Bukti / Catatan |
|:---|:---|:---|:---|:---|
| 1 | `create()` dengan connection pool | Repository | **PASS** | Row berhasil masuk dengan ID ter-generate dan timestamp UTC |
| 2 | `create()` dengan connection transaction | Repository | **PASS** | Eksekusi dalam transaction connection berhasil dan di-commit |
| 3 | `findAndCountAll()` tanpa filter | Repository | **PASS** | Pagination total items dan array logs terambil sempurna |
| 4 | `findAndCountAll()` dengan kombinasi filter | Repository | **PASS** | Filter `action`, `entityType`, `userId`, `search` menghasilkan row akurat |
| 5 | `findById()` untuk ID yang ada | Repository | **PASS** | Berhasil mengambil detail log tunggal dengan relasi actor & client |
| 6 | `findById()` untuk ID yang tidak ada | Repository | **PASS** | Mengembalikan `null` tanpa menimbulkan eksepsi unhandled |
| 7 | SQL Injection check pada repository | Repository | **PASS** | Input string `' OR 1=1 -- ` terparameterisasi aman tanpa celah |
| 8 | `logActivity()` dengan action valid | Service | **PASS** | Aksi kanonik `USER_CREATED` berhasil disimpan melalui service |
| 9 | `logActivity()` menolak action di luar catalog | Service | **PASS** | Menolak aksi asing dengan `AppError 400` |
| 10 | `logActivity()` menolak entity_type invalid | Service | **PASS** | Menolak jenis entitas tak terdaftar dengan `AppError 400` |
| 11 | Normalisasi actor context tersimpan benar | Service | **PASS** | Snapshot nama, email, dan role tersimpan konsisten |
| 12 | `LOGIN_FAILED` tanpa authenticated actor | Service | **PASS** | User ID bernilai null, snapshot email terambil dari `metadata.attempted_email` |
| 13 | Metadata allowlist membuang unauthorized keys | Service | **PASS** | Kunci tak terdaftar di allowlist otomatis dibuang |
| 14 | Metadata allowlist membuang credentials | Service | **PASS** | Password, token, hash, dan nested payload dieliminasi total |
| 15 | Metadata NULL diizinkan | Service | **PASS** | Aksi tanpa metadata tersimpan dengan kolom metadata `null` |
| 16 | Sanitasi IP address dan User Agent | Service | **PASS** | IP IPv6 di-trim, karakter kontrol `\r\n\0` pada UA dibersihkan |
| 17 | DB error dipropagasi (tidak di-swallow) | Service | **PASS** | Error foreign key `ER_NO_REFERENCED_ROW_2` dipropagasi ke caller |
| 18 | Rollback transaction tanggung jawab caller | Service | **PASS** | Saat caller rollback, log ikut ter-rollback (0 phantom record) |
| 19 | `getActivityLogs()` hanya untuk Super Admin | Service | **PASS** | Staff (403) & Admin (403) ditolak, Super Admin (200) diizinkan |
| 20 | Validasi query parameter tanggal | Service | **PASS** | Rentang tanggal terbalik (`startDate > endDate`) ditolak `AppError 400` |

---

## 8. TARGET DATABASE SAFETY VERIFICATION

Sebelum dan selama pengujian berlangsung, verifikasi isolasi database ketat dijalankan:
- Query pemeriksaan `SELECT DATABASE()` mengonfirmasi target aktif: `madani_infosphere_revision2_test`.
- Database production `madani_infosphere` tidak tersentuh dan tidak pernah dijadikan koneksi pool dalam pengujian ini.
- Database pengujian terdahulu `madani_infosphere_revision1_test` tetap dalam kondisi murni tanpa perubahan skema maupun data.
- Baris log fixture pengujian yang dibuat selama pengetesan telah dibersihkan secara otomatis (`DELETE FROM activity_logs WHERE activity_log_id IN (...)`).

---

## 9. TEMUAN KEAMANAN (SECURITY FINDINGS)

1. **Strict Allowlist VS Blacklist:**
   Penggunaan pendekatan allowlist per-action terbukti secara signifikan lebih kokoh dibanding pendekatan blacklist/denylist. Field-field baru yang mungkin dikirimkan oleh klien di masa mendatang tidak akan pernah lolos masuk ke tabel database kecuali telah didaftarkan secara eksplisit dalam kode service.
2. **Actor Context Integrity:**
   Karena snapshot identitas aktor diambil dari objek `req.user` / session terverifikasi yang didekode dari JWT oleh middleware autentikasi, tidak ada celah bagi pengguna biasa untuk memalsukan atribut nama atau email aktor log melalui payload POST/PUT.
3. **Database Constraints & Rejection:**
   Pemberlakuan foreign key `ON DELETE SET NULL` pada kolom `user_id` memastikan bahwa jika akun pengguna dihapus secara fisik di kemudian hari, rekaman jejak audit masa lalunya tidak akan terhapus ataupun menimbulkan inkonsistensi foreign key di MariaDB.

---

## 10. KNOWN LIMITATIONS & CATATAN TRANSISI KE PHASE 2.3

1. **Belum Terintegrasi ke Controller & Route Bisnis:**
   Repository dan service saat ini berdiri sendiri sebagai modul backend yang siap pakai. Pemanggilan `activityLogService.logActivity()` dari dalam service/controller dokumen (`document.service.js`), pengguna (`user.service.js`), autentikasi (`auth.service.js`), kategori, dan tag adalah lingkup kerja berikutnya pada **Phase 2.3**.
2. **Endpoint HTTP Belum Terbuka:**
   Route `/api/activity-logs` dan controller pengelolanya belum dibuat. Endpoint ini akan diimplementasikan pada Phase 2.3 bersamaan dengan middleware Super Admin guard.

---

## 11. GIT STATUS VERIFICATION

Pemeriksaan status Git memastikan tidak ada file produksi yang tercemar atau termodifikasi di luar scope:
- **File baru ditambahkan:**
  - `backend/src/repositories/activity-log.repository.js`
  - `backend/src/services/activity-log.service.js`
  - `docs/REVISION_2_PHASE_2_2B_BACKEND_CORE_IMPLEMENTATION_REPORT.md`
- **Zero git mutation executed:** Tidak ada operasi `git add`, `git commit`, `git push`, atau pergantian branch yang dijalankan oleh asisten.

---

## 12. KESIMPULAN & REKOMENDASI

Phase 2.2B — Backend Core Logging Implementation telah **SELESAI** dengan hasil sempurna (20/20 test cases lulus). 
Modul repository dan service telah teruji stabil, aman terhadap SQL injection, bebas kebocoran kredensial, konsisten terhadap isolasi transaksi, dan patuh terhadap kontrol hak akses Super Admin.

Langkah berikutnya yang disarankan:
Lanjut ke **Phase 2.3: Integration Hooks, Controller, & Route Implementation** untuk menghubungkan penulisan aktivitas ke seluruh event bisnis dan membuka endpoint baca untuk UI Super Admin.

