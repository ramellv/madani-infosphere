# REVISION 1 — PHASE 2.2: SERVICE LAYER REFACTORING REPORT
## SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

- **Tanggal Pelaksanaan:** 31 Oktober 2026
- **Status:** SELESAI (SUCCESS)
- **Fase Berikutnya:** Phase 2.3 — Controller & Route Wiring (Menunggu Persetujuan Pengguna)
- **Lingkup Perubahan:** `backend/src/services/document.service.js` (Hanya 1 file service)

---

## 1. RINGKASAN EKSEKUTIF

Phase 2.2 merefaktor logika bisnis pada lapisan service (`document.service.js`) untuk mendukung fitur **Soft Delete & Restore Dokumen** secara aman, konsisten, dan transaksional.

Pencapaian utama implementasi Phase 2.2:
1. **Refaktor `deleteDocument` Menjadi Non-Destruktif:**
   Mengganti operasi penghapusan fisik permanen (`safeUnlink`, penghapusan relasi tag, pemanggilan hapus indeks ke microservice FastAPI, dan `DELETE` SQL) dengan operasi *soft delete* berbasis transaksi yang memperbarui `deleted_at = UTC_TIMESTAMP()` dan `deleted_by = user.user_id`. Berkas fisik di disk, relasi tag di `document_tags`, serta indeks pencarian tetap 100% utuh.
2. **Implementasi Metode Baru `restoreDocument`:**
   Menyediakan pemulihan dokumen dari Trash yang dilindungi transaksi atomik dan penguncian baris (`FOR UPDATE`). Memvalidasi keberadaan fisik berkas di server (`fs.promises.access`) serta keberadaan seksi dan kategori sebelum memulihkan dokumen ke database.
3. **Implementasi Metode Baru `getTrashDocuments`:**
   Menyediakan retrieval dokumen terhapus secara terpaginasi untuk antarmuka Trash (khusus Super Admin), dengan normalisasi parameter dan sanitasi metadata pengguna.
4. **Proteksi Menyeluruh Akses Dokumen Normal:**
   Memperketat `getDocumentById`, `getDocumentForDownload`, `updateDocument`, dan `reindexDocument` agar dokumen dengan status `deleted_at IS NOT NULL` ditolak dengan respon standar `404 NOT_FOUND`.

---

## 2. BERKAS YANG DIMODIFIKASI

| File Path | Tipe Perubahan | Deskripsi Perubahan |
|:---|:---|:---|
| `backend/src/services/document.service.js` | Refaktor & Ekstensi | 1. Merefaktor `deleteDocument` ke *soft delete* transaksional.<br>2. Menambahkan metode `restoreDocument`.<br>3. Menambahkan metode `getTrashDocuments`.<br>4. Memperketat `getDocumentById`, `getDocumentForDownload`, `updateDocument`, `reindexDocument` dengan *guard* `deleted_at !== null`.<br>5. Mengekspor fungsi baru di `module.exports`. |

*Catatan: Tidak ada perubahan pada file repositori, controller, route, skema basis data, microservice FastAPI, maupun antarmuka frontend.*

---

## 3. ALUR PENGHAPUSAN (DELETE FLOW): SEBELUM VS SESUDAH REFAKTOR

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        KOMPARASI ALUR EKSEKUSI PENGHAPUSAN DOKUMEN                     │
├───────────────────────────────────────────┬────────────────────────────────────────────┤
│ ALUR LAMA (DESTRUKTIF / HARD DELETE)      │ ALUR BARU (AMAN / SOFT DELETE)             │
├───────────────────────────────────────────┼────────────────────────────────────────────┤
│ 1. Cek hak akses Admin/Super Admin        │ 1. Cek hak akses Admin/Super Admin         │
│ 2. Baca dokumen via `findById`            │ 2. Mulai DB Transaction (`conn`)           │
│ 3. Mulai DB Transaction (`conn`)          │ 3. Kunci baris via `findByIdForUpdate`     │
│ 4. Hapus seluruh tag (`setTags(..., [])`) │ 4. Cek `deleted_at !== null` -> 404        │
│ 5. Hapus baris DB (`deleteById(...)`)     │ 5. Update DB via `softDeleteById` (UTC)    │
│ 6. Commit transaksi DB                    │ 6. Commit transaksi DB                     │
│ 7. Hapus fisik berkas (`safeUnlink`) ❌   │ 7. Berkas fisik TETAP DI DISK ✅           │
│ 8. Hapus indeks di FastAPI ❌             │ 8. Tag & indeks FastAPI TETAP UTUH ✅       │
│ 9. Return 'Dokumen berhasil dihapus.'     │ 9. Return 'Dokumen dipindahkan ke sampah.' │
└───────────────────────────────────────────┴────────────────────────────────────────────┘
```

### Operasi Destruktif yang Telah Dieliminasi dari `deleteDocument`:
- `safeUnlink(absolutePath)`: **DIHAPUS**. Berkas fisik di penyimpanan lokal tetap utuh.
- `fs.promises.unlink(...)`: **TIDAK DIGUNAKAN**.
- `documentRepository.setTags(documentId, [], conn)`: **DIHAPUS**. Entri pada tabel relasi `document_tags` tetap utuh.
- `searchService.deleteDocumentIndex(documentId)`: **DIHAPUS**. Indeks pencarian korpus tetap dipertahankan sesuai **Rule D-06**.
- `documentRepository.deleteById(documentId, conn)`: **DIHAPUS**. Baris data pada tabel `documents` tetap ada dengan metadata penghapusan.

---

## 4. ALUR PEMULIHAN (RESTORE FLOW) & URUTAN TRANSAKSI

Metode `restoreDocument({ documentId, user })` mengimplementasikan langkah-langkah atomik berikut:

```mermaid
sequenceDiagram
    autonumber
    actor SA as Super Admin
    participant Svc as document.service
    participant DB as MariaDB (pool/conn)
    participant FS as Local Filesystem

    SA->>Svc: restoreDocument({ documentId, user })
    Svc->>Svc: Validasi Role (Wajib Super Admin)
    Svc->>DB: conn = pool.getConnection()
    Svc->>DB: conn.beginTransaction()
    Svc->>DB: findByIdForUpdate(documentId, conn) [SELECT ... FOR UPDATE]
    DB-->>Svc: row metadata (termasuk deleted_at, file_path)
    
    alt Dokumen tidak ada
        Svc->>DB: conn.rollback()
        Svc-->>SA: 404 NOT_FOUND
    else Dokumen sudah aktif (deleted_at IS NULL)
        Svc->>DB: conn.rollback()
        Svc-->>SA: 400 VALIDATION_ERROR ("Dokumen sudah aktif")
    end

    Svc->>FS: fs.promises.access(absolutePath, R_OK)
    alt Berkas fisik hilang / unreadable
        FS-->>Svc: Error (ENOENT / EACCES)
        Svc->>DB: conn.rollback()
        Svc-->>SA: 409 CONFLICT ("Berkas fisik tidak ditemukan di server")
    else Berkas fisik valid & readable
        FS-->>Svc: Success (OK)
    end

    Svc->>DB: Validasi keberadaan section & category aktif
    Svc->>DB: restoreById(documentId, conn) [UPDATE deleted_at=NULL, deleted_by=NULL]
    Svc->>DB: conn.commit()
    Svc->>DB: conn.release()
    Svc-->>SA: 200 OK { document_id, title, restored: true, message: "..." }
```

---

## 5. VALIDASI KEBERADAAN BERKAS FISIK (FILE INTEGRITY SAFEGUARD)

Sebelum baris database diubah statusnya menjadi aktif kembali, service layer melakukan verifikasi ganda terhadap berkas fisik:
1. **Path Traversal Guard:**
   Memastikan path absolut yang dihasilkan dari `doc.file_path` berada di bawah direktori aman `env.upload.dir`. Jika melanggar, melempar `403 FORBIDDEN`.
2. **Read Accessibility Check:**
   Menggunakan `fs.promises.access(absolutePath, fs.constants.R_OK)`.
   Jika berkas terhapus secara manual dari disk atau tidak dapat dibaca, transaksi database **seketika dibatalkan (`conn.rollback()`)** dan melempar:
   ```javascript
   throw new AppError(
     'CONFLICT',
     409,
     'Berkas fisik dokumen tidak ditemukan di server. Pemulihan dibatalkan demi menjaga integritas sistem.'
   );
   ```

---

## 6. PROTEKSI ENDPOINT DOKUMEN NORMAL

Untuk menjamin dokumen di Trash tidak dapat diakses atau dimanipulasi melalui alur kerja normal:

1. **`getDocumentById(documentId)`:**
   ```javascript
   if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
     throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
   }
   ```
2. **`getDocumentForDownload(documentId)`:**
   ```javascript
   if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
     throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
   }
   ```
3. **`updateDocument({ documentId, user, body })`:**
   ```javascript
   if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
     throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
   }
   ```
4. **`reindexDocument({ documentId, user })`:**
   ```javascript
   if (!doc || !ALLOWED_MODULES.includes(doc.module) || doc.deleted_at !== null) {
     throw new AppError('NOT_FOUND', 404, 'Dokumen tidak ditemukan.');
   }
   ```

---

## 7. VERIFIKASI PRESERVASI DATA & SEARCH SERVICE (RULE D-01, D-04, D-06)

- **Berkas Fisik:** Berkas pada direktori lokal `uploads/documents/YYYY/...` tidak disentuh saat soft delete.
- **Relasi Tag (`document_tags`):** Tidak ada penghapusan baris relasi tag. Saat dokumen di-restore, tag langsung muncul kembali tanpa perlu asosiasi ulang.
- **Indeks Pencarian (`document_index`):** Tidak ada pemanggilan HTTP ke `searchService.deleteDocumentIndex`. Seluruh vektor dan term indeks di MariaDB dipertahankan. Mesin pencari FastAPI menyaring dokumen menggunakan klausa `WHERE d.deleted_at IS NULL` yang telah dipersiapkan.

---

## 8. HASIL PENGUJIAN STATIK & VERIFIKASI KODE

| No | Komponen Pengujian | Status | Bukti / Catatan |
|:---|:---|:---:|:---|
| 1 | Sintaks JavaScript (`node -c`) | **PASS** | `node -c backend/src/services/document.service.js` menghasilkan Exit Code 0. |
| 2 | Verifikasi Ekspor Modul (`node -e`) | **PASS** | Berhasil mengekspor 14 fungsi, termasuk `deleteDocument`, `restoreDocument`, dan `getTrashDocuments`. |
| 3 | Verifikasi Kompatibilitas Repositori | **PASS** | Seluruh pemanggilan repository (`findById`, `findByIdForUpdate`, `softDeleteById`, `restoreById`, `findTrash`) cocok dengan implementasi Phase 2.1. |
| 4 | Penghapusan Kode Destruktif | **PASS** | Nol pemanggilan `safeUnlink`, `unlink`, atau `deleteDocumentIndex` pada alur `deleteDocument`. |
| 5 | Proteksi Pra-Commit Berkas Fisik | **PASS** | `fs.promises.access` dieksekusi sebelum `restoreById` di dalam blok transaksi. |
| 6 | Pengujian Runtime Database Utama | **NOT TESTED** | **Sengaja tidak dijalankan** untuk melindungi data operasional database utama (`madani_infosphere`) dari mutasi uji coba sebelum skenario uji resmi Phase 2.4. |

---

## 9. RISIKO TERSISA & BATASAN SISTEM (LIMITATIONS)

1. **Non-Atomicity File System & Database:**
   Sistem berkas lokal pada sistem operasi (Windows/NTFS) tidak berada dalam domain transaksi ACID basis data MariaDB. Apabila terjadi kegagalan sistem tepat di antara pemeriksaan `fs.promises.access` dan `conn.commit()`, terdapat risiko kecil inkonsistensi. Namun risiko ini telah diminimalisasi secara maksimal dengan meletakkan pengecekan berkas sebelum update database, serta membatalkan transaksi jika berkas tidak ditemukan.
2. **Kesesuaian Rute Express (URL Shadowing):**
   Pada Phase 2.3 mendatang, rute `/api/documents/trash` **wajib** didaftarkan sebelum rute parameter dinamis `/api/documents/:id` pada `document.routes.js` agar tidak tertukar (*shadowed*).

---

## 10. RINGKASAN GIT DIFF

- **File Termodifikasi:** `backend/src/services/document.service.js`
- **Baris Berubah:** +238 baris, -43 baris
- **Status Staging/Commit:** Tidak ada `git add` atau `git commit` yang dieksekusi (sesuai aturan).

---

## 11. STOP CONDITION & PERSETUJUAN FASE

Seluruh pekerjaan pada **Phase 2.2** telah tuntas. 

Langkah selanjutnya adalah **Phase 2.3: Controller & Route Wiring**:
- Menambahkan controller handler `getTrashDocuments` dan `restoreDocument` pada `backend/src/controllers/document.controller.js`.
- Mendaftarkan endpoint rute `GET /api/documents/trash` dan `POST /api/documents/:id/restore` dengan guard otorisasi `requireRole(ROLE_ID.SUPER_ADMIN)` pada `backend/src/routes/document.routes.js`.

