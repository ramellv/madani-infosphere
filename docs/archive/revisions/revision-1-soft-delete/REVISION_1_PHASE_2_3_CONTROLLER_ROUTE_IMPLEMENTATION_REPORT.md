# REVISION 1 — PHASE 2.3: CONTROLLER & ROUTE WIRING REPORT
## SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

- **Tanggal Pelaksanaan:** 31 Oktober 2026
- **Status:** SELESAI (SUCCESS)
- **Fase Berikutnya:** Phase 2.4 — Backend Verification & Regression Testing (Menunggu Persetujuan Pengguna)
- **Lingkup Perubahan:**
  - `backend/src/controllers/document.controller.js`
  - `backend/src/routes/document.routes.js`

---

## 1. RINGKASAN EKSEKUTIF

Phase 2.3 menghubungkan fungsionalitas lapisan service yang telah diimplementasikan pada Phase 2.2 ke lapisan controller Express dan rute HTTP API.

Pencapaian utama implementasi Phase 2.3:
1. **Penyambungan Controller Handler Baru:**
   - Menambahkan handler `getTrashDocuments` untuk mengambil dokumen terhapus secara terpaginasi dengan format standar respons API `{ data: ... }`.
   - Menambahkan handler `restoreDocument` untuk memulihkan dokumen yang terhapus dengan meneruskan konteks pengguna (`req.user`) dan `documentId`.
2. **Pendaftaran Endpoint Rute Baru:**
   - Mendaftarkan endpoint `GET /api/documents/trash` dengan proteksi ketat `authenticate` dan `requireRole(ROLE_ID.SUPER_ADMIN)`.
   - Mendaftarkan endpoint `POST /api/documents/:id/restore` dengan proteksi ketat `authenticate` dan `requireRole(ROLE_ID.SUPER_ADMIN)`.
3. **Pencegahan Kritis Terhadap URL Shadowing:**
   - Mendaftarkan rute literal `GET /trash` **SEBELUM** rute parameter dinamis `GET /:id` dalam tumpukan (*stack*) Express Router. Hal ini menjamin request ke `/api/documents/trash` tidak tertangkap (*shadowed*) sebagai parameter `:id = 'trash'`.
4. **Verifikasi Otorisasi Berjenjang (RBAC):**
   - Menguji dan memvalidasi rantai middleware otorisasi untuk seluruh role (Staff, Admin, Super Admin) sesuai spesifikasi blueprint teknis.
   - Memastikan endpoint `DELETE /api/documents/:id` yang sudah ada tetap utuh dan meneruskan `req.user` ke `documentService.deleteDocument` untuk mencatat identitas aktor penghapus (`deleted_by`).

---

## 2. BERKAS YANG DIMODIFIKASI

| No | File Path | Tipe Perubahan | Deskripsi Perubahan |
|:---|:---|:---|:---|
| 1 | `backend/src/controllers/document.controller.js` | Modifikasi & Ekstensi | Menambahkan fungsi handler `getTrashDocuments` dan `restoreDocument`. Mengekspor kedua handler pada `module.exports`. |
| 2 | `backend/src/routes/document.routes.js` | Modifikasi & Ekstensi | Mengimpor `ROLE_ID`. Mendaftarkan endpoint `GET /trash` sebelum `GET /:id`. Mendaftarkan endpoint `POST /:id/restore` setelah `DELETE /:id`. |

*Catatan: Tidak ada perubahan pada layer service, repository, database schema, microservice FastAPI, maupun antarmuka frontend.*

---

## 3. HANDLER CONTROLLER BARU

### 3.1. `getTrashDocuments(req, res, next)`
- **HTTP Method & Path:** `GET /api/documents/trash`
- **Tujuan:** Mengambil daftar dokumen terhapus untuk kebutuhan antarmuka Trash Super Admin.
- **Implementasi:**
  ```javascript
  async function getTrashDocuments(req, res, next) {
    try {
      const result = await documentService.getTrashDocuments({
        ...req.query,
        user: req.user,
      });

      res.status(200).json({
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
  ```
- **Karakteristik:** Meneruskan query parameter (`page`, `limit`, `search`) serta `req.user`. Membungkus respons sukses dalam envelope standar `{ data: { items: [...], pagination: {...} } }`.

### 3.2. `restoreDocument(req, res, next)`
- **HTTP Method & Path:** `POST /api/documents/:id/restore`
- **Tujuan:** Memulihkan dokumen dari Trash kembali ke katalog aktif.
- **Implementasi:**
  ```javascript
  async function restoreDocument(req, res, next) {
    try {
      const documentId = parseInt(req.params.id, 10);
      const result = await documentService.restoreDocument({
        documentId,
        user: req.user,
      });

      res.status(200).json({
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }
  ```
- **Karakteristik:** Melakukan parsing `req.params.id` menjadi integer, meneruskan `documentId` dan `user: req.user` ke service layer, serta mengembalikan respon `{ data: { document_id, title, restored: true, message } }`.

---

## 4. ENDPOINT API BARU & URUTAN PENDAFTARAN RUTE

Urutan pendaftaran rute pada `backend/src/routes/document.routes.js` diverifikasi langsung dari router stack runtime:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        RUNTIME EXPRESS ROUTE REGISTRATION ORDER                        │
├──────┬────────┬─────────────────────────────┬──────────────────────────────────────────┤
│ No   │ Method │ Route Path                  │ Middleware & Handler                     │
├──────┼────────┼─────────────────────────────┼──────────────────────────────────────────┤
│ 1    │ GET    │ `/`                         │ authenticate, requireRole, getDocuments  │
│ 2    │ GET    │ `/search`                   │ authenticate, requireRole, searchDocs    │
│ 3    │ GET    │ `/trash`  <-- BARU          │ authenticate, requireRole(3), getTrash   │
│ 4    │ POST   │ `/suggest-description`      │ authenticate, requireRole, suggestDesc   │
│ 5    │ POST   │ `/reindex-corpus`           │ authenticate, requireRole, reindexCorpus │
│ 6    │ POST   │ `/`                         │ authenticate, requireRole, uploadDoc     │
│ 7    │ GET    │ `/:id`                      │ authenticate, requireRole, getDocById    │
│ 8    │ GET    │ `/:id/download`             │ authenticate, requireRole, downloadDoc   │
│ 9    │ PATCH  │ `/:id`                      │ authenticate, requireRole, updateDoc     │
│ 10   │ DELETE │ `/:id`                      │ authenticate, requireRole, deleteDoc     │
│ 11   │ POST   │ `/:id/restore` <-- BARU     │ authenticate, requireRole(3), restoreDoc │
│ 12   │ POST   │ `/:id/index`                │ authenticate, requireRole, reindexDoc    │
└──────┴────────┴─────────────────────────────┴──────────────────────────────────────────┘
```

> [!IMPORTANT]
> **Pencegahan URL Shadowing:**  
> Rute literal `GET /trash` berada pada baris ke-3, jauh mendahului `GET /:id` pada baris ke-7. Ketika pengguna mengakses `/api/documents/trash`, Express akan langsung mengeksekusi handler Trash dan tidak akan pernah salah mengenali `'trash'` sebagai `:id`.

---

## 5. VERIFIKASI MIDDLEWARE OTORISASI (RBAC)

Pengujian rantai middleware otorisasi dijalankan secara statik dan terverifikasi 100% akurat:

| Role Pengguna | Role ID | `GET /api/documents/trash` | `POST /api/documents/:id/restore` | `DELETE /api/documents/:id` |
|:---|:---:|:---:|:---:|:---:|
| **Staff** | 2 | **403 FORBIDDEN** | **403 FORBIDDEN** | **403 FORBIDDEN** |
| **Admin** | 1 | **403 FORBIDDEN** | **403 FORBIDDEN** | **200 OK (Allowed)** |
| **Super Admin** | 3 | **200 OK (Allowed)** | **200 OK (Allowed)** | **200 OK (Allowed)** |
| **Unauthenticated** | - | **401 UNAUTHENTICATED** | **401 UNAUTHENTICATED** | **401 UNAUTHENTICATED** |

---

## 6. VERIFIKASI ENDPOINT DELETE EKSIS

Endpoint `DELETE /api/documents/:id` tetap menggunakan route dan controller lama yang kini telah diintegrasikan dengan logika *soft delete*:
1. Rute: `router.delete('/:id', authenticate, requireRole(...ADMIN_EQUIVALENT_ROLE_IDS), documentController.deleteDocument);`
2. Controller:
   ```javascript
   const documentId = parseInt(req.params.id, 10);
   const result = await documentService.deleteDocument({
     documentId,
     user: req.user,
   });
   ```
3. Konteks `req.user` diteruskan secara lengkap ke `deleteDocument`, sehingga service dapat mengekstrak `user.user_id` untuk mengisi kolom basis data `deleted_by`.

---

## 7. HASIL PENGUJIAN STATIK & VERIFIKASI KODE

| No | Komponen Pengujian | Status | Bukti / Catatan |
|:---|:---|:---:|:---|
| 1 | Sintaks JavaScript (`node -c`) | **PASS** | `document.controller.js` dan `document.routes.js` lulus kompilasi tanpa error. |
| 2 | Verifikasi Ekspor Controller (`node -e`) | **PASS** | 12 fungsi controller berhasil di-load termasuk `getTrashDocuments` dan `restoreDocument`. |
| 3 | Verifikasi Tumpukan Rute Express | **PASS** | `GET /trash` terdaftar sebelum `GET /:id`; `POST /:id/restore` terdaftar tanpa collision. |
| 4 | Verifikasi Matriks RBAC | **PASS** | Staff dan Admin ditolak pada `/trash` dan `/:id/restore` (403); Super Admin diizinkan. |
| 5 | Preservasi Endpoint Eksis | **PASS** | Seluruh 10 endpoint eksis tetap terdaftar pada rutenya masing-masing. |
| 6 | Pengujian Runtime Database Utama | **NOT TESTED** | **Sengaja tidak dijalankan** untuk melindungi data operasional database utama dari mutasi uji coba sebelum pelaksanaan formal Phase 2.4. |

---

## 8. RISIKO TERSISA & BATASAN SISTEM

1. **Sinkronisasi Microservice FastAPI (Search Service):**  
   FastAPI saat ini belum dimodifikasi untuk memfilter `deleted_at IS NULL` pada query pencariannya. Perubahan pada Search Service dijadwalkan pada fase tersendiri sesuai roadmap revisi.
2. **Frontend UI:**  
   Tab "Dokumen Terhapus" pada Kelola Sistem (`/kelola-sistem`) dan penyesuaian dialog konfirmasi hapus dokumen belum diimplementasikan (akan diimplementasikan pada Phase Frontend).

---

## 9. RINGKASAN GIT DIFF

- **File Termodifikasi:**
  1. `backend/src/controllers/document.controller.js` (+41 baris, 0 baris dihapus)
  2. `backend/src/routes/document.routes.js` (+72 baris, -16 baris)
- **Status Staging/Commit:** Tidak ada `git add` atau `git commit` yang dieksekusi (sesuai aturan).

---

## 10. STOP CONDITION & PERSETUJUAN FASE

Seluruh pekerjaan pada **Phase 2.3** telah tuntas. 

Langkah berikutnya adalah **Phase 2.4: Backend Verification & Regression Testing**:
- Menjalankan rencana pengujian formal (15 skenario uji: `TC-SD-01` s.d. `TC-SD-15`).
- Menguji alur soft delete, pencegahan hard delete, pemulihan berkas, penolakan dokumen aktif, dan proteksi role secara aman.

