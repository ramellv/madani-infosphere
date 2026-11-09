# REVISION 1 — PHASE 2.4C: BACKEND RUNTIME TEST REPORT
## VERIFIKASI RUNTIME SOFT DELETE & RESTORE DOKUMEN (TC-SD-01 S.D. TC-SD-15)

**Tanggal Pengujian:** 31 Oktober 2026  
**Waktu Eksekusi:** 18:29:52 — 18:29:56 WIB  
**Repository:** `D:\Kuliah Rama\Skripsi\madani-infosphere`  
**Git Branch Aktual:** `feat/modul-10-auto-description`  
**Pelaksana:** Antigravity AI  
**Status Eksekusi:** COMPLETED (12 PASS, 3 FAIL)  

---

## 1. Environment & Database Aktual

Pengujian runtime Phase 2.4C dijalankan secara ketat pada lingkungan pengujian terisolasi yang telah divalidasi oleh Safety Guard (`assertTestDatabaseIsolated`):

| Parameter Lingkungan | Target Terisolasi (Aktual) | Status Isolasi | Catatan Keamanan |
| :--- | :--- | :--- | :--- |
| **Node Environment** | `process.env.NODE_ENV = 'test'` | TERVERIFIKASI | Konfigurasi termuat dari `backend/.env.test` |
| **Database Aktif** | `madani_infosphere_revision1_test` | TERVERIFIKASI | MariaDB 10.4.32 (localhost:3306) |
| **Upload Directory** | `backend/uploads_test` | TERVERIFIKASI | Jalur absolut: `D:\Kuliah Rama\Skripsi\madani-infosphere\backend\uploads_test` |
| **Database Terlarang** | `madani_infosphere` (Prod/Main)<br>`madani_infosphere_backup_test`<br>`madani_infosphere_test` | TERVERIFIKASI TIDAK DISENTUH | Safety Guard memutus koneksi jika terdeteksi database terlarang |
| **Uploads Terlarang** | `backend/uploads` | TERVERIFIKASI TIDAK DISENTUH | Tidak ada modifikasi file pada folder produksi |
| **HTTP Server Test** | Dynamic port via `http.createServer(app)` (`127.0.0.1:53124`) | TERVERIFIKASI | Express 5 instance aktif terisolasi |

---

## 2. Baseline Sebelum Pengujian

Sebelum mutasi pengujian dijalankan, snapshot status awal database `madani_infosphere_revision1_test` dan fixture uploads dicatat:

```json
{
  "docsTotal": 5,
  "docsActive": 5,
  "docsDeleted": 0,
  "usersTotal": 5,
  "tagRelsTotal": 6,
  "indexRowsTotal": 3444
}
```

### Rincian Dokumen Fixture Awal:
1. **Doc ID 156:** `documents/2026/8ae7e189-6fa6-4b8c-aeeb-c04907a97495.pdf` (Active, Section 1, Cat 3)
2. **Doc ID 238:** `documents/2026/c9243e83-6304-4812-8ebd-34b55c6978a9.docx` (Active, Section 2, Cat 3, Tags: 7, 8)
3. **Doc ID 240:** `documents/2026/dc19c00b-dc3c-4e89-8dcf-33671e621118.pdf` (Active, Section 3, Cat 2, Tags: 7, 8)
4. **Doc ID 297:** `documents/2026/020cae58-f9d9-482f-8703-a9c391307b27.pdf` (Active, Section 8, Cat 1, Tags: 9)
5. **Doc ID 298:** `documents/2026/1b697202-4564-45b3-a0d8-108778904fcf.pdf` (Active, Section 7, Cat 3, Tags: 7)

---

## 3. Metode Pengujian

1. **Safety Guard Preflight:** Menjalankan `assertTestDatabaseIsolated(pool)` untuk memastikan pool mengarah ke `madani_infosphere_revision1_test` dan direktori upload mengarah ke `backend/uploads_test`.
2. **Auth Context Simulation (Tahap 1 Compliant):**
   - Menginsersi record sesi aktif ke tabel `sessions` dengan `user_agent = 'phase-2-4c-test-suite'`.
   - Menandatangani token JWT HS256 dengan claims `sub` (user_id), `rid` (role_id), dan `sid` (session_id) untuk tiga peran:
     - **Super Admin:** User 1 (`role_id: 3`, `division_id: 9`)
     - **Admin:** User 11 (`role_id: 1`, `division_id: 10`)
     - **Staff:** User 12 (`role_id: 2`, `division_id: 1`)
3. **Real HTTP Invocation:** Mengirim HTTP request langsung melalui loopback TCP `http://127.0.0.1:<dynamic_port>` ke endpoint Express.
4. **Database & File Integrity Checks:** Memverifikasi langsung state MariaDB melalui SQL queries dan menghitung hash SHA-256 berkas fisik pada disk setelah setiap aksi.

---

## 4. Hasil Pengujian Rinci (TC-SD-01 s.d. TC-SD-15)

### Ringkasan Status

| Test Case | Judul Uji | Peran / Subjek | Status |
| :--- | :--- | :--- | :---: |
| **TC-SD-01** | Unauthenticated access restriction | Anonymous | **PASS** |
| **TC-SD-02** | Staff access restriction to Trash, Restore, and Delete | Staff (User 12) | **PASS** |
| **TC-SD-03** | Admin access restriction to Trash and Restore | Admin (User 11) | **PASS** |
| **TC-SD-04** | Super Admin access to Trash | Super Admin (User 1) | **PASS** |
| **TC-SD-05** | Authorized soft delete by Admin | Admin (User 11) / Doc 238 | **PASS** |
| **TC-SD-06** | Physical file preservation after soft delete | Fixture File Doc 238 | **PASS** |
| **TC-SD-07** | Document tags relation preservation | Relations Doc 238 | **PASS** |
| **TC-SD-08** | Search index preservation (Rule D-06) | Index Doc 238 | **PASS** |
| **TC-SD-09** | Normal detail access rejection on deleted document | Staff, Admin, SA / Doc 238 | **PASS** |
| **TC-SD-10** | Normal download access rejection on deleted document | Staff, SA / Doc 238 | **PASS** |
| **TC-SD-11** | Trash listing displays soft-deleted document with deleter metadata | Super Admin / Doc 238 | **PASS** |
| **TC-SD-12** | Trash search keyword filter and pagination structure | Super Admin / Trash Query | **PASS** |
| **TC-SD-13** | Restore document by Super Admin | Super Admin / Doc 238 | **FAIL** |
| **TC-SD-14** | Restore rejection when physical file is missing | Super Admin / Doc 298 | **FAIL** |
| **TC-SD-15** | Category reference integrity protection (Rule D-04) | Super Admin / Cat 1 & Doc 297 | **FAIL** |

---

### Detail Eksekusi & Bukti per Test Case

#### [PASS] TC-SD-01 — Unauthenticated access restriction
- **Endpoint:** `GET /api/documents/trash` dan `POST /api/documents/156/restore`
- **Header:** Tanpa `Authorization`
- **Expected:** HTTP 401 UNAUTHENTICATED
- **Actual:** Trash: HTTP 401, Restore: HTTP 401
- **Evidence:**
  ```json
  {
    "trashCode": "UNAUTHENTICATED",
    "trashMsg": "Autentikasi diperlukan.",
    "restoreCode": "UNAUTHENTICATED"
  }
  ```

#### [PASS] TC-SD-02 — Staff access restriction to Trash, Restore, and Delete
- **Endpoint:**
  - `GET /api/documents/trash`
  - `POST /api/documents/156/restore`
  - `DELETE /api/documents/156`
- **Auth:** Staff Token (User 12, `role_id: 2`)
- **Expected:** HTTP 403 FORBIDDEN pada ketiga endpoint
- **Actual:** Trash: HTTP 403, Restore: HTTP 403, Delete: HTTP 403
- **Evidence:**
  ```json
  {
    "trashCode": "FORBIDDEN",
    "restoreCode": "FORBIDDEN",
    "deleteCode": "FORBIDDEN"
  }
  ```

#### [PASS] TC-SD-03 — Admin access restriction to Trash and Restore
- **Endpoint:** `GET /api/documents/trash` dan `POST /api/documents/156/restore`
- **Auth:** Admin Token (User 11, `role_id: 1`)
- **Expected:** HTTP 403 FORBIDDEN (Admin dapat menghapus, namun tidak boleh melihat Trash maupun Restore)
- **Actual:** Trash: HTTP 403, Restore: HTTP 403
- **Evidence:**
  ```json
  {
    "trashCode": "FORBIDDEN",
    "restoreCode": "FORBIDDEN"
  }
  ```

#### [PASS] TC-SD-04 — Super Admin access to Trash
- **Endpoint:** `GET /api/documents/trash`
- **Auth:** Super Admin Token (User 1, `role_id: 3`)
- **Expected:** HTTP 200 OK dengan payload terpaginasi
- **Actual:** HTTP 200 OK, items count: 0 (sebelum ada dokumen yang dihapus)
- **Evidence:**
  ```json
  {
    "pagination": { "page": 1, "limit": 10, "total_items": 0, "total_pages": 0 },
    "itemsCount": 0
  }
  ```

#### [PASS] TC-SD-05 — Authorized soft delete by Admin
- **Endpoint:** `DELETE /api/documents/238`
- **Auth:** Admin Token (User 11, `role_id: 1`)
- **Expected:** HTTP 200 OK; pada DB `deleted_at` terisi timestamp UTC dan `deleted_by = 11`
- **Actual:** HTTP 200 OK; DB terverifikasi: `deleted_at = 2026-10-31T11:29:55.000Z`, `deleted_by = 11`
- **Evidence:**
  ```json
  {
    "responseMessage": "Dokumen berhasil dipindahkan ke tempat sampah.",
    "dbRecord": {
      "document_id": 238,
      "deleted_at": "2026-10-31T11:29:55.000Z",
      "deleted_by": 11
    }
  }
  ```

#### [PASS] TC-SD-06 — Physical file preservation after soft delete
- **Target File:** `backend/uploads_test/documents/2026/c9243e83-6304-4812-8ebd-34b55c6978a9.docx`
- **Expected:** Berkas fisik tetap ada pada disk dan SHA-256 identik dengan sebelum penghapusan
- **Actual:** Berkas fisik tetap ada; Hash awal dan akhir cocok 100%
- **Evidence:**
  ```
  Initial SHA-256: 4A583A805FF7D03423A398ED81457F89DC6B5A18C1D6BD9FBEA33D6ED68FD9F3
  Post-Delete SHA: 4A583A805FF7D03423A398ED81457F89DC6B5A18C1D6BD9FBEA33D6ED68FD9F3
  Match: TRUE
  ```

#### [PASS] TC-SD-07 — Document tags relation preservation
- **Tabel:** `document_tags` untuk `document_id = 238`
- **Expected:** Relasi tags tidak terhapus (2 tag: `tag_id` 7 dan 8)
- **Actual:** Ditemukan 2 asosiasi tag utuh pada database
- **Evidence:**
  ```json
  [
    { "tag_id": 7 },
    { "tag_id": 8 }
  ]
  ```

#### [PASS] TC-SD-08 — Search index preservation (Rule D-06)
- **Tabel:** `document_index` untuk `document_id = 238`
- **Expected:** 424 baris index tetap utuh di database (tidak di-truncate)
- **Actual:** 424 baris index ditemukan utuh
- **Evidence:**
  ```json
  { "indexCount": 424 }
  ```

#### [PASS] TC-SD-09 — Normal detail access rejection on deleted document
- **Endpoint:** `GET /api/documents/238`
- **Auth:** Staff, Admin, Super Admin
- **Expected:** HTTP 404 NOT_FOUND untuk seluruh peran
- **Actual:** Staff: HTTP 404, Admin: HTTP 404, Super Admin: HTTP 404
- **Evidence:**
  ```json
  {
    "code": "NOT_FOUND",
    "message": "Dokumen tidak ditemukan."
  }
  ```

#### [PASS] TC-SD-10 — Normal download access rejection on deleted document
- **Endpoint:** `GET /api/documents/238/download`
- **Auth:** Staff, Super Admin
- **Expected:** HTTP 404 NOT_FOUND pada endpoint download
- **Actual:** Staff: HTTP 404, Super Admin: HTTP 404
- **Evidence:**
  ```json
  {
    "code": "NOT_FOUND",
    "message": "Dokumen tidak ditemukan."
  }
  ```

#### [PASS] TC-SD-11 — Trash listing displays soft-deleted document with deleter metadata
- **Endpoint:** `GET /api/documents/trash`
- **Auth:** Super Admin (User 1)
- **Expected:** Dokumen 238 muncul di Trash dengan detail deleter (`user_id`: 11, `full_name`: "ofiqs"), `deleted_at`, dan tidak mengekspos hash kata sandi
- **Actual:** Dokumen ditemukan di daftar Trash dengan metadata penghapus lengkap dan aman
- **Evidence:**
  ```json
  {
    "document_id": 238,
    "title": "Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur pada Bencana Karhutla",
    "deleter": {
      "user_id": 11,
      "full_name": "ofiqs",
      "division_name": "Direksi"
    },
    "deleted_at": "2026-10-31T11:29:55.000Z",
    "tags": [
      { "tag_id": 7, "tag_name": "emisi" },
      { "tag_id": 8, "tag_name": "gas_rumah_kaca" }
    ]
  }
  ```

#### [PASS] TC-SD-12 — Trash search keyword filter and pagination structure
- **Endpoint:**
  - Search match: `GET /api/documents/trash?search=Komoditas`
  - Search no match: `GET /api/documents/trash?search=KucingTerbang12345`
  - Pagination: `GET /api/documents/trash?page=1&limit=5`
- **Auth:** Super Admin (User 1)
- **Expected:** Keyword pencarian memfilter hasil secara akurat; paginasi mengikuti schema standar
- **Actual:** Search match menghasilkan 1 dokumen (Doc 238); search no match menghasilkan 0 dokumen; paginasi valid (`total_items: 1`, `page: 1`, `limit: 5`)
- **Evidence:**
  ```json
  {
    "matchTitle": "Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur pada Bencana Karhutla",
    "pagination": { "page": 1, "limit": 5, "total_items": 1, "total_pages": 1 }
  }
  ```

#### [FAIL] TC-SD-13 — Restore document by Super Admin
- **Endpoint:** `POST /api/documents/238/restore`
- **Auth:** Super Admin (User 1)
- **Expected:** HTTP 200 OK, `deleted_at` dan `deleted_by` di-reset menjadi `NULL`, akses detail normal kembali pulih (HTTP 200)
- **Actual:** HTTP 409 CONFLICT; DB `deleted_at` tetap terisi; akses detail tetap 404
- **Evidence Error:**
  ```json
  {
    "code": "CONFLICT",
    "status": 409,
    "message": "Seksi atau kategori asal dokumen tidak ditemukan di sistem. Pemulihan dibatalkan."
  }
  ```
- **Analisis Akar Masalah (Root Cause):**
  Pada `backend/src/services/document.service.js` baris 808–814:
  ```javascript
  const [sectionExists, categoryExists] = await Promise.all([
    sectionRepository.findById(doc.section_id),
    categoryRepository.findById(doc.category_id),
  ]);
  if (!sectionExists || !categoryExists) {
    throw new AppError('CONFLICT', 409, 'Seksi atau kategori asal dokumen tidak ditemukan di sistem. Pemulihan dibatalkan.');
  }
  ```
  Objek `doc` yang dikembalikan oleh `documentRepository.findByIdForUpdate(parsedId, conn)` menggunakan mapper `toDocumentObject(row, tagRows)`. Mapper ini menyusun entitas dalam bentuk bersarang (`doc.section.section_id` dan `doc.category.category_id`), bukan flat properti `doc.section_id` atau `doc.category_id`.
  Akibatnya, `doc.section_id` dan `doc.category_id` bernilai `undefined`, menyebabkan `findById(undefined)` mengembalikan `null`, sehingga service secara keliru menolak pemulihan dokumen.

#### [FAIL] TC-SD-14 — Restore rejection when physical file is missing (Integrity Safeguard)
- **Target:** Dokumen 298 (`1b697202-4564-45b3-a0d8-108778904fcf.pdf`)
- **Alur Uji:**
  1. Soft delete Dokumen 298.
  2. Sembunyikan berkas fisik sementara (rename `.pdf` ke `.pdf.temp_hidden`).
  3. Lakukan percobaan restore saat berkas fisik tidak ada.
  4. Pulihkan berkas fisik ke lokasi semula.
  5. Lakukan percobaan restore kembali saat berkas fisik telah tersedia.
- **Expected:**
  - Langkah 3: Menolak restore dengan HTTP 409 CONFLICT (`FILE_NOT_FOUND` / berkas fisik tidak ditemukan), transaksi rollback, dokumen tetap di Trash.
  - Langkah 5: Restore berhasil dengan HTTP 200 OK saat berkas fisik telah dikembalikan.
- **Actual:**
  - Langkah 3: **BERHASIL**. Service menolak restore saat berkas hilang dengan HTTP 409 (`"Berkas fisik dokumen tidak ditemukan di server. Pemulihan dibatalkan demi menjaga integritas sistem."`) dan dokumen tetap berada di Trash.
  - Langkah 5: **GAGAL**. Restore berikutnya saat berkas telah kembali menghasilkan HTTP 409 akibat bug section/category yang sama dengan TC-SD-13.
- **Evidence:**
  ```json
  {
    "missingFileErrorCode": "CONFLICT",
    "missingFileErrorMessage": "Berkas fisik dokumen tidak ditemukan di server. Pemulihan dibatalkan demi menjaga integritas sistem.",
    "stayedInTrashRecord": {
      "document_id": 298,
      "deleted_at": "2026-10-31T11:29:56.000Z",
      "deleted_by": 1
    }
  }
  ```

#### [FAIL] TC-SD-15 — Category reference integrity protection (Rule D-04)
- **Target:** Kategori 1 (Workplan) & Dokumen 297 (satu-satunya dokumen pada Kategori 1)
- **Alur Uji:**
  1. Soft delete Dokumen 297.
  2. Coba hapus Kategori 1 via `DELETE /api/categories/1`.
  3. Verifikasi Kategori 1 tidak terhapus dari database.
  4. Restore Dokumen 297 untuk cleanup.
- **Expected:**
  - Langkah 2: HTTP 400 VALIDATION_ERROR karena kategori masih direferensikan dokumen yang berada di Trash (Rule D-04).
  - Langkah 3: Kategori 1 tetap ada di database.
  - Langkah 4: Restore Dokumen 297 menghasilkan HTTP 200 OK.
- **Actual:**
  - Langkah 2 & 3: **BERHASIL**. Endpoint `DELETE /api/categories/1` menolak penghapusan dengan HTTP 400 (`"Kategori \"Workplan\" tidak dapat dihapus karena masih digunakan oleh 1 dokumen."`) dan Kategori 1 tetap ada di database. Integritas Rule D-04 terverifikasi 100% aktif!
  - Langkah 4: **GAGAL**. Restore Dokumen 297 menghasilkan HTTP 409 akibat bug section/category yang sama dengan TC-SD-13.
- **Evidence:**
  ```json
  {
    "deleteCatError": {
      "code": "VALIDATION_ERROR",
      "message": "Kategori \"Workplan\" tidak dapat dihapus karena masih digunakan oleh 1 dokumen.",
      "details": [{
        "field": "category_id",
        "message": "Kategori masih digunakan oleh 1 dokumen. Pindahkan atau hapus dokumen terlebih dahulu."
      }]
    },
    "categoryRecord": { "category_id": 1, "category_name": "Workplan" }
  }
  ```

---

## 5. Daftar Bug yang Ditemukan

### Bug #1: Properti `section_id` dan `category_id` Undefined pada Service `restoreDocument`
- **Tingkat Keparahan:** High / Blocker untuk fitur Restore
- **Lokasi File:** `backend/src/services/document.service.js` (Baris 808–819) dan `backend/src/repositories/document.repository.js` (Baris 551–555)
- **Dampak:** Seluruh pemanggilan restore dokumen (`POST /api/documents/:id/restore`) gagal dengan HTTP 409 CONFLICT karena service menganggap seksi atau kategori asal tidak ditemukan.
- **Mekanisme Bug:**
  `documentRepository.findByIdForUpdate` memanggil helper `toDocumentObject(row, tagRows)` yang memformat kolom `d.section_id` menjadi `section: { section_id, section_name }` dan `d.category_id` menjadi `category: { category_id, category_name }`. Mapper ini tidak mengekspos properti flat `doc.section_id` dan `doc.category_id` pada level teratas objek dokumen.
  Ketika `document.service.js` mengeksekusi `Promise.all([sectionRepository.findById(doc.section_id), categoryRepository.findById(doc.category_id)])`, kedua parameter bernilai `undefined`, yang menghasilkan `null` dari repository lookup, sehingga memicu throw `CONFLICT` 409.
- **Rekomendasi Perbaikan:**
  Lakukan perbaikan defensif dua sisi:
  1. Pada `backend/src/services/document.service.js`:
     ```javascript
     const sectionId = doc.section?.section_id || doc.section_id;
     const categoryId = doc.category?.category_id || doc.category_id;
     const [sectionExists, categoryExists] = await Promise.all([
       sectionRepository.findById(sectionId),
       categoryRepository.findById(categoryId),
     ]);
     ```
  2. Pada `backend/src/repositories/document.repository.js` (`findByIdForUpdate`):
     ```javascript
     return {
       ...toDocumentObject(row, tagRows),
       section_id: row.section_id,
       category_id: row.category_id,
       file_path: row.file_path,
     };
     ```

---

## 6. Hasil Pembersihan (Cleanup Result)

Karena endpoint restore mengalami kegagalan akibat Bug #1, dokumen uji 238, 297, dan 298 sempat tertinggal dalam kondisi soft delete pada database pengujian.

Runner pengujian mengeksekusi prosedur cleanup otomatis:
1. Mendeteksi 3 dokumen yang belum terpulihkan: `Doc IDs: 238, 297, 298`.
2. Mengeksekusi SQL cleanup terisolasi:
   `UPDATE documents SET deleted_at = NULL, deleted_by = NULL WHERE deleted_at IS NOT NULL`
3. Menghapus sesi uji yang dibuat untuk suite pengujian:
   `DELETE FROM sessions WHERE user_agent = 'phase-2-4c-test-suite'`
4. Memverifikasi seluruh dokumen pengujian kembali ke status aktif.

---

## 7. Verifikasi Integritas Pasca-Pengujian (Post-Test Integrity)

Pemeriksaan integritas menyeluruh dilakukan setelah seluruh pengujian selesai:

| Komponen yang Diverifikasi | Nilai Baseline | Nilai Pasca-Uji | Status Integritas |
| :--- | :---: | :---: | :---: |
| **Dokumen Aktif (Test DB)** | 5 | 5 | **RESTORED & ACTIVE (100%)** |
| **Dokumen Terhapus (Test DB)** | 0 | 0 | **CLEAN** |
| **Relasi `document_tags` (Test DB)** | 6 | 6 | **PRESERVED** |
| **Baris `document_index` (Test DB)** | 3.444 | 3.444 | **PRESERVED** |
| **Total Berkas Fixture Uploads Test** | 5 | 5 | **PRESERVED & HASH-MATCH** |
| **Dokumen Database Produksi (`madani_infosphere`)** | 5 aktif, 0 terhapus | 5 aktif, 0 terhapus | **UNTOUCHED (100%)** |
| **Berkas Uploads Produksi (`backend/uploads`)** | 5 berkas | 5 berkas | **UNTOUCHED (100%)** |
| **Schema DDL Perubahan** | 0 | 0 | **NO UNINTENDED CHANGES** |

---

## 8. Keterbatasan Pengujian

1. **Bug #1 Memblokir Validasi Penuh TC-13 s.d. TC-15:** Logika pemulihan transaksi database pada baris 822 `documentRepository.restoreById` belum tereksekusi pada tingkat end-to-end API karena terblokir oleh pengecekan seksi/kategori sebelumnya pada baris 814.
2. **PySastrawi & Python Search Service:** Pengujian ini memverifikasi bahwa Express backend tidak menghapus baris index dari database (`document_index` preserved 424 baris untuk dokumen terhapus). Pengujian interaksi langsung dengan FastAPI Python search service (TF-IDF search filtering soft-deleted documents) berada pada fase pengujian search service terpisah.

---

## 9. Kesimpulan & Rekomendasi Selanjutnya

- **Hasil Utama:**
  - RBAC Soft Delete & Trash terverifikasi sempurna (Unauthorized 401, Staff 403, Admin 403 pada Trash/Restore, Super Admin 200).
  - Soft Delete terbukti **non-destructive**: berkas fisik tetap utuh pada disk dengan SHA-256 identik, relasi tag tetap utuh di database, dan 424 baris search index tidak terhapus.
  - Endpoint operasional normal (`GET /:id` dan `GET /:id/download`) secara konsisten mengembalikan **404 NOT_FOUND** untuk dokumen yang berada di Trash.
  - Rule D-04 perlindungan integritas relasi referensial kategori (`DELETE /api/categories/:id`) terbukti **aktif dan berhasil menolak penghapusan kategori** yang dokumennya berada di Trash.
  - Perlindungan kegagalan restore saat berkas fisik hilang terbukti **aktif dan menolak pemulihan dengan HTTP 409 CONFLICT**.
  - Ditemukan 1 (satu) implementasi bug pada `document.service.js` terkait referencing `doc.section_id` dan `doc.category_id` yang menyebabkan seluruh alur restore via API mengembalikan HTTP 409.

- **Langkah Berikutnya (Menunggu Persetujuan):**
  Mengacu pada **Stop Condition** Phase 2.4C:
  - Tidak ada kode yang diubah secara otomatis.
  - Tidak ada git commit atau push yang dijalankan.
  - Menunggu persetujuan user untuk menerapkan perbaikan Bug #1 pada `backend/src/services/document.service.js` dan memvalidasi ulang TC-SD-13 s.d. TC-SD-15 hingga mencapai 15/15 PASS (100%).

