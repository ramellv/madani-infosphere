# REVISION 1 — PHASE 2.1: REPOSITORY LAYER ENHANCEMENT REPORT
## SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

- **Tanggal Pelaksanaan:** 31 Oktober 2026
- **Status:** SELESAI (SUCCESS)
- **Fase Berikutnya:** Phase 2.2 — Service Layer Refactoring (Menunggu Persetujuan Pengguna)
- **Lingkup Perubahan:** `backend/src/repositories/` (5 file repository)

---

## 1. RINGKASAN EKSEKUTIF

Sebagai bagian dari implementasi **Revisi 1: Soft Delete & Restore Dokumen**, Phase 2.1 berfokus pada penguatan seluruh query di lapisan repository backend. Perubahan ini memastikan:
1. Dokumen yang telah di-soft-delete (`deleted_at IS NOT NULL`) secara otomatis dikecualikan dari katalog dokumen publik, pencarian aktif, dashboard statistik, serta penghitungan dokumen per kategori, tag, dan kontributor pengguna.
2. Tersedianya metode mutasi atomik (`softDeleteById`, `restoreById`) yang memperbarui status soft delete dengan timestamp UTC.
3. Tersedianya query pembacaan khusus Trash (`findTrash`) yang memuat data dokumen terhapus secara terpaginasi lengkap dengan metadata pengunggah, penghapus (*deleter*), dan relasi tag.
4. Tersedianya penguncian baris eksplisit (`findByIdForUpdate`) yang mewajibkan koneksi transaksi (`connection`), mencegah *race condition* pada operasi delete/restore konkuren.
5. Pemenuhan aturan bisnis **D-04** (kategori dan tag tidak dapat dihapus jika masih dirujuk oleh dokumen apa pun, baik aktif maupun soft-deleted) dan **D-06** (indeks pencarian tidak dimutasi pada layer repository).

Seluruh perubahan telah diverifikasi melalui pengujian sintaks (`node -c`) dan pengujian ekspor modul (`node -e`). Tidak ada mutasi pada database maupun file di luar layer repository.

---

## 2. BERKAS YANG DIMODIFIKASI

| No | File Path | Tipe Perubahan | Deskripsi |
|:---|:---|:---|:---|
| 1 | `backend/src/repositories/document.repository.js` | Modifikasi & Penambahan | Penambahan `deleted_at`/`deleted_by` pada mapping, filter `deleted_at IS NULL` pada `findAll` & `findRecentDocuments`, dukungan `connection` pada `findById`, penambahan metode `findByIdForUpdate`, `softDeleteById`, `restoreById`, `findTrash`. |
| 2 | `backend/src/repositories/dashboard.repository.js` | Modifikasi | Filter `AND deleted_at IS NULL` pada 3 query hitung dokumen: `program`, `knowledge_center`, dan `sop`. |
| 3 | `backend/src/repositories/category.repository.js` | Modifikasi | Filter `AND d.deleted_at IS NULL` pada `findAll` dan `findById` untuk `document_count` aktif. Mempertahankan query tanpa filter pada `countDocumentsByCategoryId` (Rule D-04). |
| 4 | `backend/src/repositories/tag.repository.js` | Modifikasi | Filter `AND d.deleted_at IS NULL` pada `findAll` dan `findById` untuk `document_count` aktif. Mempertahankan query tanpa filter pada `countDocumentsByTagId` (Rule D-04). |
| 5 | `backend/src/repositories/user.repository.js` | Modifikasi | Filter `AND doc.deleted_at IS NULL` pada `findAll` dan `findByIdWithDetails` untuk kontribusi `document_count` aktif. |

---

## 3. INVENTARISASI & STATUS FILTERING 13 QUERY

Berdasarkan audit pada Phase 2.0 (`docs/REVISION_1_PHASE_2_0_BACKEND_READINESS_AUDIT.md`), seluruh 13 query dokumen telah ditangani dengan tepat:

| No | File | Fungsi/Query | Status Filter Soft Delete | Justifikasi / Keterangan |
|:---|:---|:---|:---|:---|
| 1 | `document.repository.js` | `findAll` (Count) | `d.deleted_at IS NULL` | Menghitung total pagination hanya untuk dokumen aktif. |
| 2 | `document.repository.js` | `findAll` (Data) | `d.deleted_at IS NULL` | Mengambil data katalog dokumen aktif. Menambahkan kolom `deleted_at`, `deleted_by`. |
| 3 | `document.repository.js` | `findById` | Tidak difilter di SQL (Memilih `deleted_at`, `deleted_by`) | Mengizinkan service layer mendeteksi status dokumen dan mengembalikan HTTP 404 jika `deleted_at !== null`. Mendukung parameter opsional `connection`. |
| 4 | `document.repository.js` | `findRecentDocuments` | `WHERE d.deleted_at IS NULL` | Dokumen terbaru di dashboard hanya menampilkan dokumen aktif. |
| 5 | `dashboard.repository.js` | `getStats` (`program`) | `AND deleted_at IS NULL` | Statistik Program hanya menghitung dokumen aktif. |
| 6 | `dashboard.repository.js` | `getStats` (`knowledge_center`) | `AND deleted_at IS NULL` | Statistik Knowledge Center hanya menghitung dokumen aktif. |
| 7 | `dashboard.repository.js` | `getStats` (`sop`) | `AND deleted_at IS NULL` | Statistik SOP hanya menghitung dokumen aktif. |
| 8 | `category.repository.js` | `findAll` | `LEFT JOIN ... AND d.deleted_at IS NULL` | Counter dokumen per kategori pada daftar hanya menampilkan dokumen aktif. |
| 9 | `category.repository.js` | `findById` | `LEFT JOIN ... AND d.deleted_at IS NULL` | Counter dokumen per kategori pada detail hanya menampilkan dokumen aktif. |
| 10 | `category.repository.js` | `countDocumentsByCategoryId` | **TIDAK DIFILTER** (Sengaja) | **Rule D-04:** Kategori tidak boleh dihapus jika masih dirujuk oleh dokumen (aktif maupun soft-deleted) untuk menjaga integritas FK saat restore. |
| 11 | `tag.repository.js` | `findAll` | `LEFT JOIN ... AND d.deleted_at IS NULL` | Counter dokumen per tag pada daftar hanya menampilkan dokumen aktif. |
| 12 | `tag.repository.js` | `findById` | `LEFT JOIN ... AND d.deleted_at IS NULL` | Counter dokumen per tag pada detail hanya menampilkan dokumen aktif. |
| 13 | `tag.repository.js` | `countDocumentsByTagId` | **TIDAK DIFILTER** (Sengaja) | **Rule D-04:** Tag tidak boleh dihapus jika masih dirujuk oleh dokumen (aktif maupun soft-deleted) untuk menjaga integritas relasi saat restore. |
| 14 | `user.repository.js` | `findAll` | `LEFT JOIN ... AND doc.deleted_at IS NULL` | Counter kontribusi dokumen per user pada daftar hanya menghitung dokumen aktif. |
| 15 | `user.repository.js` | `findByIdWithDetails` | `LEFT JOIN ... AND doc.deleted_at IS NULL` | Counter kontribusi dokumen per user pada detail profil hanya menghitung dokumen aktif. |

---

## 4. DETAIL METODE BARU PADA `document.repository.js`

### 4.1. `findByIdForUpdate(documentId, connection)`
- **Tujuan:** Mengunci baris dokumen (`SELECT ... FOR UPDATE`) dalam sebuah transaksi sebelum melakukan delete atau restore.
- **Karakteristik Keamanan:**
  - Wajib menerima parameter `connection` transaksi yang valid.
  - Jika parameter `connection` tidak valid atau tidak memiliki fungsi `.query()`, langsung melempar error:
    ```javascript
    if (!connection || typeof connection.query !== 'function') {
      throw new Error('Database transaction connection is required for findByIdForUpdate.');
    }
    ```
  - Mencegah *silent fallback* ke `pool` yang dapat menghilangkan semantik locking transaksi.
- **Data yang Dikembalikan:** Metadata dokumen lengkap termasuk `deleted_at`, `deleted_by`, `file_path`, dan uploader.

### 4.2. `softDeleteById(documentId, deletedBy, connection)`
- **Tujuan:** Menandai dokumen sebagai terhapus tanpa memusnahkan baris atau file fisik.
- **Query SQL:**
  ```sql
  UPDATE documents
  SET deleted_at = UTC_TIMESTAMP(),
      deleted_by = ?
  WHERE document_id = ?
    AND deleted_at IS NULL
  ```
- **Karakteristik:**
  - Bersifat idempoten (klausa `AND deleted_at IS NULL` menjamin baris yang sudah dihapus tidak ter-update ulang).
  - Mengembalikan nilai boolean `true` jika `result.affectedRows > 0`.
  - Mendukung eksekusi dalam transaksi menggunakan parameter `connection`.

### 4.3. `restoreById(documentId, connection)`
- **Tujuan:** Mengembalikan dokumen dari Trash menjadi dokumen aktif kembali.
- **Query SQL:**
  ```sql
  UPDATE documents
  SET deleted_at = NULL,
      deleted_by = NULL
  WHERE document_id = ?
    AND deleted_at IS NOT NULL
  ```
- **Karakteristik:**
  - Bersifat idempoten (klausa `AND deleted_at IS NOT NULL` menjamin hanya dokumen di Trash yang dipulihkan).
  - Mengembalikan nilai boolean `true` jika `result.affectedRows > 0`.
  - Mendukung eksekusi dalam transaksi menggunakan parameter `connection`.

### 4.4. `findTrash({ search, page = 1, limit = 10 })`
- **Tujuan:** Mengambil daftar dokumen terhapus untuk tampilan antarmuka Trash (khusus Super Admin).
- **Karakteristik:**
  - Kondisi dasar: `d.deleted_at IS NOT NULL`.
  - Mendukung pencarian kata kunci (`d.title LIKE ? OR d.description LIKE ?`).
  - Mengurutkan secara descending berdasarkan waktu penghapusan (`ORDER BY d.deleted_at DESC, d.document_id DESC`).
  - Menghitung `totalItems` untuk keperluan pagination.
  - Melakukan join ke `users u_up` (pengunggah), `divisions dv` (divisi pengunggah), dan `users u_del` (penghapus/deleter).
  - Melakukan batch loading tag dokumen via `document_tags` dan memetakan objek tag ke masing-masing dokumen.
  - Mengembalikan struktur standar `{ items: [...], totalItems: number }`.

---

## 5. VERIFIKASI ATURAN BISNIS (BUSINESS RULES)

1. **Rule D-01 (Soft Delete Semantics):**
   - Repository `softDeleteById` hanya mengubah `deleted_at` dan `deleted_by`. Tidak ada perintah `DELETE FROM documents`.
2. **Rule D-02 (Active Catalog Isolation):**
   - Seluruh query katalog dokumen (`findAll`, `findRecentDocuments`), counter dashboard, dan counter kategori/tag/user kini memfilter `deleted_at IS NULL`. Dokumen di Trash tersembunyi sepenuhnya dari antarmuka umum.
3. **Rule D-03 (Trash View Accessibility):**
   - Query `findTrash` menyajikan data terpaginasi lengkap dengan metadata `deleter` (`user_id`, `full_name`) dan `deleted_at`.
4. **Rule D-04 (Foreign Key & Reference Protection):**
   - `category.repository.js` (`countDocumentsByCategoryId`) dan `tag.repository.js` (`countDocumentsByTagId`) sengaja TIDAK difilter dengan `deleted_at IS NULL`.
   - Hal ini memastikan kategori atau tag yang diasosiasikan dengan dokumen di Trash tidak dapat dihapus, sehingga ketika dokumen dipulihkan (*restore*), integritas relasinya tetap utuh.
5. **Rule D-06 (Search Index Preservation):**
   - Tidak ada operasi penghapusan atau mutasi tabel `document_index` pada repository dokumen. Indeks pencarian tetap dipertahankan untuk pemulihan instan.

---

## 6. HASIL PENGUJIAN STATIK & INTEGRASI LAYER

### 6.1. Pengujian Sintaksis JavaScript (`node -c`)
```powershell
node -c backend/src/repositories/document.repository.js
node -c backend/src/repositories/dashboard.repository.js
node -c backend/src/repositories/category.repository.js
node -c backend/src/repositories/tag.repository.js
node -c backend/src/repositories/user.repository.js
```
**Hasil:** Seluruh file lulus verifikasi kompilasi sintaks (Exit Code 0).

### 6.2. Pengujian Ekspor & Pemanggilan Modul (`node -e`)
```powershell
node -e "const r = require('./backend/src/repositories/document.repository'); console.log(Object.keys(r));"
```
**Hasil Ekspor Terverifikasi:**
- `findAll`
- `findById`
- `findByIdForUpdate`
- `findRecentDocuments`
- `findTrash`
- `softDeleteById`
- `restoreById`
- `create`
- `update`
- `deleteById`

Seluruh modul lain (`dashboard.repository`, `category.repository`, `tag.repository`, `user.repository`) berhasil di-load tanpa cyclic dependency atau missing export.

---

## 7. BATASAN & STOP CONDITION

Sesuai instruksi kerja:
- **TIDAK ADA PERUBAHAN** pada service layer (`document.service.js`), controller (`document.controller.js`), route (`document.routes.js`), frontend, maupun Search Service pada fase ini.
- **TIDAK ADA MUTASI DATABASE** yang dijalankan selama pengujian Phase 2.1.
- Antigravity berhenti pada tahap ini dan menunggu persetujuan eksplisit pengguna sebelum melangkah ke **Phase 2.2: Service Layer Refactoring**.

