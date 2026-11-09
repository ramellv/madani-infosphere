# AUDIT KESIAPAN IMPLEMENTASI BACKEND (READ-ONLY)
## REVISI 1 — PHASE 2.0: SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

**Proyek:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Dokumen:** `docs/REVISION_1_PHASE_2_0_BACKEND_READINESS_AUDIT.md`  
**Target Modul:** Backend Express API (`backend/src/`)  
**Tipe Audit:** **STRICTLY READ-ONLY — NO CODE CHANGES — NO DATABASE MUTATION**  
**Tanggal Audit:** 31 Oktober 2026  
**Status Kesiapan:** **READY FOR IMPLEMENTATION (VERIFIED)**

---

## 1. EXECUTIVE SUMMARY

Audit kesiapan implementasi backend (*Backend Readiness Audit*) untuk fitur **Soft Delete & Restore Dokumen** telah selesai dilaksanakan secara **READ-ONLY**. Seluruh temuan pada laporan ini diverifikasi langsung terhadap kode sumber aktual pasca-eksekusi resmi migrasi basis data.

Ringkasan hasil audit:
1. **Status Fondasi Basis Data (VERIFIED):** Database utama `madani_infosphere` telah sukses dimigrasi dengan kolom `deleted_at DATETIME NULL`, `deleted_by INT(11) NULL`, foreign key `fk_documents_deleted_by`, dan indeks B-Tree `idx_documents_deleted_at`.
2. **Titik Kritis Destruktif Teridentifikasi (VERIFIED):** Alur penghapusan saat ini pada [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L701-L726) terbukti melakukan hard-delete database (`deleteById`), penghapusan relasi tag (`setTags(documentId, [])`), pemanggilan destruktif fisik berkas (`safeUnlink(absolutePath)`), serta pemanggilan penghapusan indeks search-service. Seluruh operasi destruktif ini harus digantikan dengan soft-delete murni pada Phase 2.
3. **Inventaris Kueri Aktif Diperluas (VERIFIED):** Ditemukan **13 titik kueri** pada 5 file repository (`document.repository.js`, `dashboard.repository.js`, `category.repository.js`, `tag.repository.js`, `user.repository.js`) yang membaca, menghitung, atau mengagregasi tabel `documents`. Seluruh kueri tersebut saat ini belum memfilter `deleted_at IS NULL` dan harus disesuaikan.
4. **Kesiapan RBAC & Middleware (VERIFIED):** Middleware `authenticate` dan `requireRole` telah siap dan terbukti memverifikasi `req.user.user_id` serta `req.user.role_id` langsung dari basis data. Rute `DELETE /api/documents/:id` sudah dikunci untuk Admin & Super Admin (`ADMIN_EQUIVALENT_ROLE_IDS`). Rute baru `GET /api/documents/trash` dan `POST /api/documents/:id/restore` siap dikunci khusus Super Admin (`ROLE_ID.SUPER_ADMIN`).
5. **Urutan Rute Express Kritis (VERIFIED):** Endpoint baru `GET /api/documents/trash` **wajib dideklarasikan sebelum** `GET /api/documents/:id` pada [`backend/src/routes/document.routes.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/routes/document.routes.js) untuk mencegah konflik parameter URL shadowing.
6. **Kesimpulan Kesiapan:** Backend dinyatakan **READY FOR IMPLEMENTATION (VERIFIED)** tanpa blocker arsitektur.

---

## 2. REPOSITORY STATE

Pemeriksaan repositori Git:
- **Active Branch:** `feat/modul-10-auto-description` (VERIFIED).
- **Latest Commit:** `ddb13cd chore(deploy): sinkronisasi cookie expiry dan konfigurasi CORS` (VERIFIED).
- **Status Git (`git status --short`):**
  - Tracked modifications berasal dari audit Tahap 1 (Security Foundation).
  - Tidak ada perubahan kode Phase 2 yang dibuat sebelumnya (VERIFIED).
  - Seluruh file migrasi dan dokumen laporan Phase 1 tersimpan rapi dan utuh.
- **Batasan Terpenuhi:** Tidak ada perintah `git add`, `commit`, atau `push` yang dijalankan (VERIFIED).

---

## 3. CURRENT DELETION FLOW (ALUR PENGHAPUSAN SAAT INI)

Penelusuran menyeluruh dari HTTP Request hingga Disk I/O:

```
[HTTP DELETE /api/documents/:id]
       │
       ▼
[middleware/authenticate.js:57] ──► Validasi JWT + Session, set req.user (user_id, role_id)
       │
       ▼
[middleware/requireRole.js:14]  ──► Cek req.user.role_id in ADMIN_EQUIVALENT_ROLE_IDS (1, 3)
       │
       ▼
[controllers/document.controller.js:110] ──► deleteDocument(req, res, next)
       │
       ▼
[services/document.service.js:683] ──► deleteDocument({ documentId, user })
       │
       ├─► assert isAdminEquivalentRole(user.role_id) (L688)
       ├─► documentRepository.findById(documentId) (L696)
       ├─► Transaction:
       │     ├─► documentRepository.setTags(documentId, [], conn) (L706) ──► DESTRUKTIF!
       │     └─► documentRepository.deleteById(documentId, conn)  (L708) ──► HARD DELETE!
       │
       ├─► safeUnlink(absolutePath) (L721) ──► DESTRUKTIF! Menghapus file fisik di disk!
       └─► searchService.deleteDocumentIndex(documentId) (L724)
```

### Detail Verifikasi Baris Kode:
1. **Rute & Guard:**
   - File: [`backend/src/routes/document.routes.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/routes/document.routes.js#L122-L128)
   - Handler: `router.delete('/:id', authenticate, requireRole(...ADMIN_EQUIVALENT_ROLE_IDS), documentController.deleteDocument)` (VERIFIED).
   - Staff (`role_id = 2`) ditolak langsung dengan `403 FORBIDDEN` di layer routing.
2. **Controller:**
   - File: [`backend/src/controllers/document.controller.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/controllers/document.controller.js#L110-L124)
   - Mengambil `documentId = parseInt(req.params.id, 10)` dan memanggil `documentService.deleteDocument({ documentId, user: req.user })` (VERIFIED).
3. **Service Logic Destruktif:**
   - File: [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L683-L732)
   - **Baris 706:** `await documentRepository.setTags(documentId, [], conn);` mengosongkan seluruh tag dokumen di tabel `document_tags`. *(Harus dihilangkan agar tag tetap utuh saat restore)*.
   - **Baris 708:** `await documentRepository.deleteById(documentId, conn);` menjalankan `DELETE FROM documents WHERE document_id = ?`. *(Harus diganti dengan UPDATE soft delete)*.
   - **Baris 721:** `await safeUnlink(absolutePath);` menjalankan `fs.promises.unlink` untuk memusnahkan berkas fisik di filesystem. *(Harus dihapus mutlak pada Phase 2)*.
   - **Baris 724-726:** `searchService.deleteDocumentIndex(documentId)` memanggil penghapusan indeks ke FastAPI. Sesuai Aturan D-06, entri indeks dipertahankan dan filter query-time diterapkan, sehingga pemanggilan ini harus dinonaktifkan.
4. **Pengambilan Identitas User:**
   - `req.user` disuplai oleh [`backend/src/middleware/authenticate.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/authenticate.js#L106).
   - `user.user_id` bertipe integer yang valid dari live DB context. Nilai ini siap dicatat ke kolom `deleted_by` (VERIFIED).

---

## 4. COMPLETE ACTIVE-DOCUMENT QUERY INVENTORY (INVENTARIS KUERI AKTIF)

Audit menemukan **13 titik kueri** pada basis kode backend yang mengakses tabel `documents`. Setiap kueri dievaluasi apakah memerlukan filter `deleted_at IS NULL`:

| No | File Path | Fungsi / Method | Deskripsi Kueri | Status Filter Saat Ini | Kebutuhan Filter `deleted_at IS NULL` | Level Penerapan | Status Audit |
|---|---|---|---|:---:|:---:|:---:|:---:|
| 1 | `repositories/document.repository.js` (L108-L114) | `findAll` (Count) | `SELECT COUNT(*) FROM documents d` | Tidak Ada | **WAJIB** | Repository | VERIFIED |
| 2 | `repositories/document.repository.js` (L122-L155) | `findAll` (Data) | `SELECT ... FROM documents d JOIN ...` | Tidak Ada | **WAJIB** | Repository | VERIFIED |
| 3 | `repositories/document.repository.js` (L197-L251) | `findById` | `SELECT ... FROM documents d WHERE d.document_id = ?` | Tidak Ada | **WAJIB (Di Service)** | Service & Repo (Select cols) | VERIFIED |
| 4 | `repositories/document.repository.js` (L395-L428) | `findRecentDocuments` | `SELECT ... FROM documents d ORDER BY created_at DESC LIMIT ?` | Tidak Ada | **WAJIB** | Repository | VERIFIED |
| 5 | `repositories/dashboard.repository.js` (L26) | `getStats` (Program) | `SELECT COUNT(*) FROM documents WHERE module = 'program'` | Tidak Ada | **WAJIB** | Repository | VERIFIED |
| 6 | `repositories/dashboard.repository.js` (L27) | `getStats` (KC) | `SELECT COUNT(*) FROM documents WHERE module = 'knowledge_center'` | Tidak Ada | **WAJIB** | Repository | VERIFIED |
| 7 | `repositories/dashboard.repository.js` (L28) | `getStats` (SOP) | `SELECT COUNT(*) FROM documents WHERE module = 'sop'` | Tidak Ada | **WAJIB** | Repository | VERIFIED |
| 8 | `repositories/category.repository.js` (L15-L31) | `findAll` (Display) | `LEFT JOIN documents d ON c.category_id = d.category_id` | Tidak Ada | **WAJIB** (`AND d.deleted_at IS NULL`) | Repository | VERIFIED |
| 9 | `repositories/category.repository.js` (L39-L56) | `findById` (Display) | `LEFT JOIN documents d ON c.category_id = d.category_id` | Tidak Ada | **WAJIB** (`AND d.deleted_at IS NULL`) | Repository | VERIFIED |
| 10 | `repositories/category.repository.js` (L86-L94) | `countDocumentsByCategoryId` | `SELECT COUNT(*) FROM documents WHERE category_id = ?` | Tidak Ada | **DILARANG FILTER** (Aturan D-04: Cek seluruh dokumen) | Repository | VERIFIED |
| 11 | `repositories/tag.repository.js` (L15-L30) | `findAll` (Display) | `LEFT JOIN document_tags dt ... COUNT(dt.document_id)` | Tidak Ada | **WAJIB** (Join ke `documents` aktif) | Repository | VERIFIED |
| 12 | `repositories/tag.repository.js` (L38-L54) | `findById` (Display) | `LEFT JOIN document_tags dt ... COUNT(dt.document_id)` | Tidak Ada | **WAJIB** (Join ke `documents` aktif) | Repository | VERIFIED |
| 13 | `repositories/tag.repository.js` (L83-L91) | `countDocumentsByTagId` | `SELECT COUNT(*) FROM document_tags WHERE tag_id = ?` | Tidak Ada | **DILARANG FILTER** (Aturan D-04: Cek seluruh relasi tag) | Repository | VERIFIED |
| 14 | `repositories/user.repository.js` (L97-L117) | `findAll` (Display) | `LEFT JOIN documents doc ON u.user_id = doc.user_id` | Tidak Ada | **WAJIB** (`AND doc.deleted_at IS NULL`) | Repository | VERIFIED |
| 15 | `repositories/user.repository.js` (L148-L170) | `findByIdWithDetails` | `LEFT JOIN documents doc ON u.user_id = doc.user_id` | Tidak Ada | **WAJIB** (`AND doc.deleted_at IS NULL`) | Repository | VERIFIED |

> [!IMPORTANT]
> **CATATAN KRITIS ATURAN D-04 (PROTEKSI KATEGORI & TAG):**  
> Kueri no. 10 (`countDocumentsByCategoryId`) dan no. 13 (`countDocumentsByTagId`) **SENGAJA TIDAK DIFILTER `deleted_at IS NULL`**. Kedua fungsi ini digunakan oleh service untuk memvalidasi apakah Kategori atau Tag boleh dihapus. Sesuai keputusan bisnis D-04, Kategori dan Tag tidak boleh dihapus jika masih dirujuk oleh dokumen apa pun (baik aktif maupun terhapus) demi mencegah *Foreign Key Orphan Violation* saat dokumen terhapus di-restore.

---

## 5. TRASH AND RESTORE READINESS

Pemeriksaan kesiapan komponen tempat sampah (*Trash*) dan pemulihan (*Restore*):

### 5.1 Status Endpoints
- `GET /api/documents/trash`: **NOT IMPLEMENTED**.
- `POST /api/documents/:id/restore`: **NOT IMPLEMENTED**.

### 5.2 Kesiapan Repository Layer
- Method pencarian dokumen terhapus (`findTrash`): **NOT IMPLEMENTED**.
- Method pemulihan dokumen (`restoreById`): **NOT IMPLEMENTED**.
- Penambahan kolom `deleted_at` dan `deleted_by` pada method `findById`: **PARTIALLY IMPLEMENTED** (kolom sudah ada di database, tetapi belum dimasukkan ke klausa `SELECT` di `documentRepository.findById`).

### 5.3 Evaluasi Penempatan Rute Express (Kritis)
Pada [`backend/src/routes/document.routes.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/routes/document.routes.js):
```javascript
// Rute saat ini:
router.get('/', authenticate, ...);
router.get('/:id', authenticate, ...); // <-- Route parameter wildcard!
```
Jika `GET /trash` diletakkan di bawah `GET /:id`, Express akan mencocokkan string `"trash"` sebagai `:id` (`req.params.id = 'trash'`), yang kemudian menghasilkan galat validasi ID numerik.  
**Solusi:** `router.get('/trash', authenticate, requireRole(ROLE_ID.SUPER_ADMIN), documentController.getTrashDocuments)` **wajib diletakkan di atas** `router.get('/:id', ...)`.

---

## 6. FILE STORAGE INTEGRITY ASSESSMENT (INTEGRITAS PENYIMPANAN BERKAS)

Pemeriksaan mekanisme penyimpanan dan verifikasi berkas:

1. **Konvensi Direktori:**  
   Berkas fisik disimpan pada `backend/uploads/documents/YYYY/uuid.ext` (VERIFIED via [`backend/src/middleware/upload.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/upload.js#L40-L55)).
2. **Pola Resolusi & Proteksi Path Traversal:**  
   Pada [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L485-L491):
   ```javascript
   const uploadRoot = path.resolve(env.upload.dir);
   const absolutePath = path.resolve(uploadRoot, doc.file_path);
   if (!absolutePath.startsWith(uploadRoot)) {
     throw new AppError('FORBIDDEN', 403, 'Akses berkas tidak valid.');
   }
   ```
   Pola ini terbukti kuat dan aman dari serangan directory traversal.
3. **Pola Verifikasi Fisik Pra-Restore:**  
   Fungsi `getDocumentForDownload` (L494-L498) menggunakan:
   ```javascript
   await fs.promises.access(absolutePath, fs.constants.R_OK);
   ```
   **Rekomendasi untuk Restore:** Pola ini wajib diadopsi dalam method `restoreDocument` sebelum transaksi database di-commit. Jika berkas fisik tidak ditemukan di disk server, transaksi harus di-rollback dan mengembalikan respons `409 CONFLICT` (*fail-closed*), sehingga mencegah timbulnya tautan rusak (*broken link*).

---

## 7. TRANSACTION AND CONCURRENCY ASSESSMENT

Pemeriksaan pengelolaan transaksi dan penanganan konkurensi:

1. **Pola Transaksi Eksisting (VERIFIED):**  
   Service layer menggunakan pola standar `mysql2`:
   ```javascript
   const conn = await pool.getConnection();
   try {
     await conn.beginTransaction();
     // ... operasi repo menerima `conn` ...
     await conn.commit();
   } catch (err) {
     await conn.rollback();
     throw err;
   } finally {
     conn.release();
   }
   ```
2. **Dukungan Parameter Koneksi pada Repository (PARTIALLY IMPLEMENTED):**
   - `documentRepository.create(doc, conn)`: Menerima `conn` (VERIFIED).
   - `documentRepository.setTags(id, tags, conn)`: Menerima `conn` (VERIFIED).
   - `documentRepository.updateById(id, data, conn)`: Menerima `conn` (VERIFIED).
   - `documentRepository.deleteById(id, conn)`: Menerima `conn` (VERIFIED).
   - `documentRepository.findById(id)`: **BELUM menerima `conn` dan belum mendukung `FOR UPDATE`**.
3. **Kebutuhan Row-Level Locking (`SELECT ... FOR UPDATE`):**
   - Untuk mencegah *race condition* (misalnya: dua admin menghapus dokumen yang sama secara bersamaan, atau restore dieksekusi bersamaan dengan soft delete), method `findByIdForUpdate(documentId, conn)` harus ditambahkan pada `document.repository.js`.

---

## 8. AUTHORIZATION ASSESSMENT (EVALUASI RBAC)

Kesesuaian dengan Aturan Bisnis D-01:

| Aksi Sistem | Role yang Diizinkan | Guard Route | Assertion Service | Status Kesiapan |
|---|---|---|---|:---:|
| **Soft Delete Dokumen** | Admin (`1`), Super Admin (`3`) | `requireRole(...ADMIN_EQUIVALENT_ROLE_IDS)` | `isAdminEquivalentRole(user.role_id)` | **VERIFIED (Tersedia)** |
| **Lihat Trash Dokumen** | Super Admin (`3`) | `requireRole(ROLE_ID.SUPER_ADMIN)` | `user.role_id === ROLE_ID.SUPER_ADMIN` | **READY TO WIRE** |
| **Restore Dokumen** | Super Admin (`3`) | `requireRole(ROLE_ID.SUPER_ADMIN)` | `user.role_id === ROLE_ID.SUPER_ADMIN` | **READY TO WIRE** |
| **Akses Dokumen Terhapus** | Ditolak untuk Seluruh Role | Filter `d.deleted_at IS NULL` | Throw `404 NOT_FOUND` jika deleted | **READY TO WIRE** |
| **Aksi Staff (`2`)** | Dilarang keras delete / restore | Ditolak otomatis oleh route guard (403) | `FORBIDDEN` fail-closed | **VERIFIED (Tersedia)** |

---

## 9. DIFFERENCES BETWEEN BLUEPRINT AND CURRENT SOURCE CODE

Perbandingan rancangan pada [`docs/REVISION_1_SOFT_DELETE_RESTORE_IMPLEMENTATION_BLUEPRINT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_1_SOFT_DELETE_RESTORE_IMPLEMENTATION_BLUEPRINT.md) dengan kondisi kode sumber aktual:

1. **Cakupan Kueri Terpengaruh:** Blueprint awal memperkirakan 9 titik kueri. Hasil audit kode aktual menemukan **13 titik kueri** pada 5 repository (`document`, `dashboard`, `category`, `tag`, `user`).
2. **Kueri `findById` Belum Membaca Kolom Baru:** Blueprint mengasumsikan kolom terbaca otomatis. Pada kenyataannya, `documentRepository.findById` mendefinisikan kolom secara eksplisit (`SELECT d.document_id, ...`) sehingga `d.deleted_at` dan `d.deleted_by` harus ditambahkan secara manual ke klausa SELECT.
3. **Pemisahan Logika Proteksi vs Tampilan:** Audit memperjelas bahwa `countDocumentsByCategoryId` dan `countDocumentsByTagId` **tidak boleh difilter `deleted_at IS NULL`** demi menegakkan aturan D-04, sedangkan kueri tampilan (`findAll` & `findById` pada kategori/tag/user) wajib difilter `deleted_at IS NULL`.
4. **Urutan Routing Express:** Blueprint belum merinci risiko URL shadowing pada rute Express `GET /trash` vs `GET /:id`. Audit ini menetapkan urutan rute wajib.

---

## 10. IMPLEMENTATION RISKS & MITIGATIONS

| No | Risiko Implementasi | Tingkat Risiko | Dampak Potensial | Strategi Mitigasi |
|---|---|:---:|---|---|
| 1 | **Eksekusi `safeUnlink` Masih Tertinggal** | **CRITICAL** | Berkas fisik terhapus saat soft delete $\rightarrow$ restore gagal permanent. | Hapus baris 719-721 pada `document.service.js` secara tuntas. |
| 2 | **Pembersihan Tag Masih Berjalan** | **HIGH** | Relasi tag hilang saat soft delete $\rightarrow$ restore tanpa tag. | Hapus pemanggilan `documentRepository.setTags(documentId, [], conn)` pada `deleteDocument`. |
| 3 | **URL Shadowing pada Express Route** | **MEDIUM** | `GET /api/documents/trash` menghasilkan 400/404 karena dianggap `:id = 'trash'`. | Tempatkan rute `GET /trash` sebelum rute `GET /:id` pada `document.routes.js`. |
| 4 | **Race Condition pada Restore/Delete** | **MEDIUM** | Inkonsistensi status dokumen saat request bersamaan. | Gunakan `SELECT ... FOR UPDATE` dalam transaksi MariaDB. |
| 5 | **Broken Link pada Restore** | **MEDIUM** | Dokumen di-restore padahal file fisik di disk sudah hilang. | Verifikasi fisik via `fs.promises.access()` di dalam transaksi sebelum commit restore. |

---

## 11. RECOMMENDED IMPLEMENTATION SEQUENCE (PHASE 2)

Urutan implementasi vertical slice yang direkomendasikan untuk Phase 2:

```
┌────────────────────────────────────────────────────────────────────────┐
│ Langkah 1: Repository Layer Enhancement                                │
│   - Update document.repository.js:                                     │
│       • Tambah d.deleted_at IS NULL pada findAll & findRecentDocuments  │
│       • Tambah kolom d.deleted_at, d.deleted_by pada findById          │
│       • Tambah findByIdForUpdate(documentId, connection)               │
│       • Tambah softDeleteById(documentId, deletedBy, connection)       │
│       • Tambah findTrash({ search, page, limit })                      │
│       • Tambah restoreById(documentId, connection)                     │
│   - Update dashboard.repository.js (filter deleted_at IS NULL)         │
│   - Update category.repository.js (filter display document_count)      │
│   - Update tag.repository.js (filter display document_count)           │
│   - Update user.repository.js (filter display document_count)          │
├────────────────────────────────────────────────────────────────────────┤
│ Langkah 2: Service Layer Refactoring                                   │
│   - Refactor deleteDocument: hapus safeUnlink & setTags, call softDelete│
│   - Implement restoreDocument: lock row, check fs.access, update DB   │
│   - Implement getTrashDocuments: pagination & search trash docs        │
│   - Update getDocumentById & getDocumentForDownload: 404 jika deleted  │
├────────────────────────────────────────────────────────────────────────┤
│ Langkah 3: Controller & Route Wiring                                   │
│   - Wire document.controller.js (getTrashDocuments, restoreDocument)   │
│   - Wire document.routes.js:                                           │
│       • GET /trash (requireRole SUPER_ADMIN) SEBELUM GET /:id          │
│       • POST /:id/restore (requireRole SUPER_ADMIN)                    │
├────────────────────────────────────────────────────────────────────────┤
│ Langkah 4: Automated / Manual Verification & Regression Testing        │
│   - Verifikasi 15 skenario pengujian blueprint (TC-SD-01 s/d 15)       │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 12. FILES EXPECTED TO BE MODIFIED DURING PHASE 2

Daftar file backend yang akan dimodifikasi pada Phase 2:

1. `backend/src/repositories/document.repository.js` (Query katalog, soft delete, trash, restore, findById)
2. `backend/src/repositories/dashboard.repository.js` (Query metrik dashboard)
3. `backend/src/repositories/category.repository.js` (Query display count kategori)
4. `backend/src/repositories/tag.repository.js` (Query display count tag)
5. `backend/src/repositories/user.repository.js` (Query display count user)
6. `backend/src/services/document.service.js` (Logic soft delete, restore, trash, 404 guard)
7. `backend/src/controllers/document.controller.js` (Handler trash & restore)
8. `backend/src/routes/document.routes.js` (Routing trash & restore)

*Total: 8 file backend.*

---

## 13. EXPLICIT LIST OF UNRESOLVED QUESTIONS OR BLOCKERS

- **Blocker:** **NOL (0)**. Tidak ada kendala teknis atau arsitektur yang menghalangi implementasi.
- **Unresolved Design Questions:** **NOL (0)**. Keputusan bisnis D-01 sampai D-06 telah disetujui penuh oleh operator proyek per 31 Oktober 2026.
- **Rekomendasi:** Backend siap untuk mulai diimplementasikan secara bertahap sesuai Langkah 1 (Repository Layer) pada Phase 2.1.

---

> [!IMPORTANT]
> ### 🛑 FINAL STOP CONDITION DIPATUHI
> Audit kesiapan backend telah selesai dilaksanakan secara **STRICTLY READ-ONLY**.
> 
> Sesuai batasan operasional:
> - **TIDAK ADA** kode sumber backend yang diubah.
> - **TIDAK ADA** skema atau data database yang dimodifikasi.
> - **TIDAK ADA** operasi Git mutatif (`add`, `commit`, `push`) yang dijalankan.
> 
> **Sistem berhenti di sini untuk menunggu persetujuan eksplisit Anda sebelum memulai implementasi Phase 2.**

