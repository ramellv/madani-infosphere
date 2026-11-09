# REVISION 1 — PHASE 2.4D: RESTORE BUGFIX & RETESTING REPORT
## PERBAIKAN BUG RESTORE DOCUMENT & VERIFIKASI RUNTIME PENUH (15/15 PASS)

**Tanggal:** 31 Oktober 2026  
**Waktu Eksekusi:** 18:36:53 — 18:37:13 WIB  
**Repository:** `D:\Kuliah Rama\Skripsi\madani-infosphere`  
**Git Branch:** `feat/modul-10-auto-description`  
**Status Eksekusi:** 15/15 PASS (100% SUKSES)  
**Database Pengujian:** `madani_infosphere_revision1_test`  
**Direktori Upload Pengujian:** `backend/uploads_test`  

---

## 1. Root Cause Berdasarkan Kode Aktual

Pada audit runtime Phase 2.4C, pengujian pemulihan dokumen (**TC-SD-13**, **TC-SD-14**, dan **TC-SD-15**) menghasilkan `HTTP 409 CONFLICT` dengan pesan kesalahan:
> *"Seksi atau kategori asal dokumen tidak ditemukan di sistem. Pemulihan dibatalkan."*

### Bukti Kode Penyebab:
1. **Repository Layer:**
   Pada `backend/src/repositories/document.repository.js`, fungsi `findByIdForUpdate` memanggil mapper `toDocumentObject(row, tagRows)`:
   ```javascript
   function toDocumentObject(row, tags = []) {
     return {
       ...
       section: { section_id: row.section_id, section_name: row.section_name },
       category: { category_id: row.category_id, category_name: row.category_name },
       ...
     };
   }
   ```
   Fungsi `findByIdForUpdate` hanya menambahkan `file_path: row.file_path` ke objek yang dikembalikan, dan **tidak menyertakan** properti flat `section_id` atau `category_id` pada level teratas objek dokumen.

2. **Service Layer:**
   Pada `backend/src/services/document.service.js` (sebelum perbaikan baris 808–812):
   ```javascript
   const [sectionExists, categoryExists] = await Promise.all([
     sectionRepository.findById(doc.section_id),
     categoryRepository.findById(doc.category_id),
   ]);
   ```
   Karena `doc.section_id` bernilai `undefined` dan `doc.category_id` bernilai `undefined`, pemanggilan `sectionRepository.findById(undefined)` dan `categoryRepository.findById(undefined)` menghasilkan `null`. Akibatnya, blok guard `if (!sectionExists || !categoryExists)` selalu bernilai `true` dan menolak seluruh proses restore dokumen aktif.

---

## 2. File yang Diubah & Alasan Perubahan

Dua file diubah dengan cakupan minimal, presisi, dan terisolasi tanpa mengubah schema, controller, routing, maupun aturan otorisasi:

| No | File Path | Baris Diubah | Alasan & Deskripsi Perubahan |
| :---: | :--- | :---: | :--- |
| 1 | `backend/src/repositories/document.repository.js` | 551–555 | Menambahkan `section_id: row.section_id` dan `category_id: row.category_id` pada objek return internal `findByIdForUpdate`, konsisten dengan penambahan properti internal `file_path: row.file_path`. |
| 2 | `backend/src/services/document.service.js` | 808–824 | Menerapkan resolusi defensif ID seksi dan kategori (`Number(doc.section_id \|\| doc.section?.section_id)`), serta memvalidasi bahwa nilai ID berupa bilangan bulat positif sebelum melakukan kueri ke repository. |

---

## 3. Penjelasan Solusi Implementasi

### A. Repository Layer (`backend/src/repositories/document.repository.js`)
Pada fungsi `findByIdForUpdate`:
```javascript
  return {
    ...toDocumentObject(row, tagRows),
    file_path: row.file_path,
    section_id: row.section_id,
    category_id: row.category_id,
  };
```
*Catatan:* Mapper publik `toDocumentObject` sengaja tidak diubah agar kontrak API publik dokumen (`GET /:id`, `GET /`, dsb.) tetap konsisten dan tidak mengalami breaking changes.

### B. Service Layer (`backend/src/services/document.service.js`)
Pada fungsi `restoreDocument`:
```javascript
    // 5. Verify related section and category still exist in database
    const sectionId = Number(doc.section_id || doc.section?.section_id);
    const categoryId = Number(doc.category_id || doc.category?.category_id);

    if (!Number.isInteger(sectionId) || sectionId <= 0 || !Number.isInteger(categoryId) || categoryId <= 0) {
      throw new AppError(
        'CONFLICT',
        409,
        'Seksi atau kategori asal dokumen tidak ditemukan di sistem. Pemulihan dibatalkan.'
      );
    }

    const [sectionExists, categoryExists] = await Promise.all([
      sectionRepository.findById(sectionId),
      categoryRepository.findById(categoryId),
    ]);
    if (!sectionExists || !categoryExists) {
      throw new AppError(
        'CONFLICT',
        409,
        'Seksi atau kategori asal dokumen tidak ditemukan di sistem. Pemulihan dibatalkan.'
      );
    }
```
*Keunggulan Solusi:*
- **Defensive Chaining:** Menggunakan `doc.section?.section_id` sehingga bila objek `section` bernilai null atau undefined, kode tidak melempar `TypeError: Cannot read properties of undefined`.
- **Dual Fallback:** Mendukung baik format objek bersarang (`doc.section.section_id`) maupun format flat (`doc.section_id`).
- **Validation Guard:** Memastikan parameter yang diteruskan ke repository adalah bilangan bulat positif valid (`id > 0`), mencegah kueri SQL dengan nilai tidak terdefinisi.

---

## 4. Static Verification

Pemeriksaan statis dilakukan sebelum eksekusi runtime:
1. **Syntax Check (`node -c`):**
   - `node -c backend/src/repositories/document.repository.js` -> Exit code 0 (Valid).
   - `node -c backend/src/services/document.service.js` -> Exit code 0 (Valid).
2. **Pemeriksaan Export/Import:**
   - Seluruh 11 method pada `document.repository.js` terekspor dengan benar.
   - Seluruh 14 method pada `document.service.js` terekspor dengan benar.
3. **Pemeriksaan Pemanggil `findByIdForUpdate`:**
   - Ditemukan hanya 2 pemanggil internal di seluruh codebase:
     - `deleteDocument` (baris 708): Mengakses `doc.module` dan `doc.deleted_at` -> Tidak terpengaruh penambahan properti baru.
     - `restoreDocument` (baris 775): Mengakses `doc.file_path`, `section_id`, dan `category_id` -> Berfungsi sempurna.
4. **Verifikasi Keamanan Restore:**
   - Pengecekan izin otorisasi Super Admin (`ROLE_ID.SUPER_ADMIN`) dieksekusi di awal.
   - Pengecekan row lock pesimis (`FOR UPDATE`) berjalan dalam transaksi MariaDB (`conn.beginTransaction()`).
   - Pengecekan berkas fisik (`fs.promises.access`) dieksekusi **sebelum** status dokumen di database diubah.
   - Transaksi di-commit hanya jika seluruh validasi (berkas fisik, seksi, kategori, dan atomic DB update) berhasil.

---

## 5. Hasil Targeted Runtime Retesting (TC-SD-13, TC-SD-14, TC-SD-15)

### [PASS] TC-SD-13 — Restore document by Super Admin
- **Target:** Dokumen 238 (`c9243e83-6304-4812-8ebd-34b55c6978a9.docx`)
- **Prosedur:**
  1. Dokumen 238 di-soft-delete oleh Admin (`user_id: 11`).
  2. Super Admin (`user_id: 1`) memanggil `POST /api/documents/238/restore`.
- **Hasil Verifikasi:**
  - **HTTP Status:** `200 OK`
  - **Payload:** `{"data": {"document_id": 238, "title": "...", "restored": true, "message": "Dokumen berhasil dipulihkan dari tempat sampah."}}`
  - **Database MariaDB:** `deleted_at = NULL`, `deleted_by = NULL`
  - **Akses Normal:** `GET /api/documents/238` kembali mengembalikan `200 OK` untuk seluruh peran.
- **Status:** **PASS**

### [PASS] TC-SD-14 — Restore rejection when physical file is missing (Integrity Safeguard)
- **Target:** Dokumen 298 (`1b697202-4564-45b3-a0d8-108778904fcf.pdf`)
- **Prosedur:**
  1. Dokumen 298 di-soft-delete.
  2. Berkas fisik disembunyikan sementara (`.pdf` di-rename ke `.pdf.temp_hidden`).
  3. Super Admin memanggil `POST /api/documents/298/restore` saat berkas tidak ada.
  4. Berkas fisik dikembalikan ke lokasi semula.
  5. Super Admin memanggil `POST /api/documents/298/restore` saat berkas telah tersedia.
- **Hasil Verifikasi:**
  - **Tahap Berkas Hilang:** Menolak pemulihan dengan `HTTP 409 CONFLICT` (`"Berkas fisik dokumen tidak ditemukan di server. Pemulihan dibatalkan demi menjaga integritas sistem."`). Dokumen tetap berstatus soft-deleted (`deleted_at` tetap terisi, transaksi rollback).
  - **Tahap Berkas Pulih:** Berhasil memulihkan dokumen dengan `HTTP 200 OK`. Database mencatat `deleted_at = NULL` dan `deleted_by = NULL`.
- **Status:** **PASS**

### [PASS] TC-SD-15 — Category reference integrity protection (Rule D-04)
- **Target:** Kategori 1 (Workplan) & Dokumen 297 (satu-satunya dokumen pada Kategori 1)
- **Prosedur:**
  1. Dokumen 297 di-soft-delete.
  2. Super Admin memanggil `DELETE /api/categories/1` saat dokumennya berada di Trash.
  3. Verifikasi Kategori 1 tidak terhapus.
  4. Super Admin memanggil `POST /api/documents/297/restore` untuk mengembalikan dokumen.
- **Hasil Verifikasi:**
  - **Perlindungan Kategori (Rule D-04):** `DELETE /api/categories/1` ditolak dengan `HTTP 400 VALIDATION_ERROR` (`"Kategori Workplan tidak dapat dihapus karena masih digunakan oleh 1 dokumen."`). Kategori 1 tetap ada pada database.
  - **Tahap Pemulihan Dokumen:** `POST /api/documents/297/restore` menghasilkan `HTTP 200 OK`. Dokumen 297 berhasil kembali aktif (`deleted_at = NULL`).
- **Status:** **PASS**

---

## 6. Hasil Regression Testing (TC-SD-01 s.d. TC-SD-12)

Pengujian regresi penuh dijalankan terhadap 12 test case yang sebelumnya berstatus PASS:

| Test Case | Deskripsi Pengujian | Hasil Aktual | Status |
| :--- | :--- | :--- | :---: |
| **TC-SD-01** | Unauthenticated access restriction | Trash: HTTP 401, Restore: HTTP 401 | **PASS** |
| **TC-SD-02** | Staff access restriction to Trash, Restore, and Delete | Trash: HTTP 403, Restore: HTTP 403, Delete: HTTP 403 | **PASS** |
| **TC-SD-03** | Admin access restriction to Trash and Restore | Trash: HTTP 403, Restore: HTTP 403 | **PASS** |
| **TC-SD-04** | Super Admin access to Trash | HTTP 200 OK, paginated items list | **PASS** |
| **TC-SD-05** | Authorized soft delete by Admin (Doc 238) | HTTP 200 OK, `deleted_at` set, `deleted_by = 11` | **PASS** |
| **TC-SD-06** | Physical file preservation after soft delete | Berkas utuh pada disk, SHA-256 identik 100% | **PASS** |
| **TC-SD-07** | Document tags relation preservation | 2 relasi tag (`tag_id`: 7, 8) utuh di database | **PASS** |
| **TC-SD-08** | Search index preservation (Rule D-06) | 424 baris index di `document_index` utuh tanpa truncate | **PASS** |
| **TC-SD-09** | Normal detail access rejection on deleted document | `GET /:id` mengembalikan HTTP 404 pada seluruh peran | **PASS** |
| **TC-SD-10** | Normal download access rejection on deleted document | `GET /:id/download` mengembalikan HTTP 404 | **PASS** |
| **TC-SD-11** | Trash listing displays deleter metadata & tags | Tampil di Trash dengan nama deleter aman, tanpa bocor secret | **PASS** |
| **TC-SD-12** | Trash search filter and pagination structure | Search keyword akurat, schema pagination valid | **PASS** |

**Kesimpulan Regresi:** 0 (nol) regresi. Seluruh fitur eksisting tetap stabil dan berfungsi sesuai spesifikasi PRD.

---

## 7. Cleanup & Post-Test Integrity Verification

Pemeriksaan integritas komprehensif dilakukan pasca seluruh suite pengujian selesai:

| Indikator Integritas | Target Baseline | Kondisi Pasca-Uji | Evaluasi |
| :--- | :---: | :---: | :---: |
| **Dokumen Aktif (Test DB)** | 5 | 5 | **100% UTUH & AKTIF** |
| **Dokumen Terhapus (Test DB)** | 0 | 0 | **BERSIH (0 sisa sampah)** |
| **Relasi `document_tags` (Test DB)** | 6 | 6 | **PRESERVED** |
| **Baris `document_index` (Test DB)** | 3.444 | 3.444 | **PRESERVED** |
| **Sesi Uji Tertinggal (`sessions`)** | 0 | 0 | **BERSIH (0 residual sessions)** |
| **Fixture Berkas Uji (`backend/uploads_test`)** | 5 berkas | 5 berkas | **HASH-MATCH 100%** |
| **Database Produksi (`madani_infosphere`)** | 5 aktif | 5 aktif | **100% UNTOUCHED** |
| **Uploads Produksi (`backend/uploads`)** | 5 berkas | 5 berkas | **100% UNTOUCHED** |
| **Perubahan Schema DDL** | 0 | 0 | **TIDAK ADA PERUBAHAN** |

---

## 8. Daftar Keterbatasan & Status Akhir

- **Test yang Belum Berhasil:** **0 (Nol)**. Seluruh 15 test case (TC-SD-01 s.d. TC-SD-15) berstatus **PASS (100%)**.
- **Keterbatasan Operasional:**
  - Pengujian ini memverifikasi integrasi HTTP backend Express, database MariaDB, dan filesystem uploads.
  - Pengujian terisolasi ini tidak mengevaluasi UI React frontend Next.js maupun Python FastAPI search service (keduanya dijadwalkan pada modul terpisah).

---

## 9. Rekomendasi & Status Stop Condition

Dengan tercapainya **15/15 PASS (100%)** pada Phase 2.4D:
- Repository layer (`document.repository.js`) dan service layer (`document.service.js`) telah terbukti tangguh, aman, dan siap produksi untuk fitur Soft Delete & Restore.
- Sesuai **Stop Condition**:
  - Tidak ada perubahan kode pada Search Service maupun Frontend.
  - Tidak ada operasi `git add`, `commit`, atau `push`.
  - Pekerjaan Phase 2.4 resmi **SELESAI DENGAN SUKSES PENUH**. Menunggu persetujuan user sebelum melanjutkan ke fase berikutnya.

