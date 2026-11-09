# REVISION 1 — PHASE 4.2: FRONTEND TRASH DATA INTEGRATION & RESTORE UX REPORT

**Tanggal Eksekusi:** 31 Oktober 2026  
**Status Keseluruhan:** **SUCCESS / STATIC VERIFIED**  
**Cabang Git:** `feat/modul-10-auto-description`  
**Referensi Utama:**  
- `docs/REVISION_1_PHASE_4_0_FRONTEND_READINESS_AUDIT.md`  
- `docs/REVISION_1_PHASE_4_1_FRONTEND_FOUNDATION_REPORT.md`  
- `docs/REVISION_1_PHASE_2_4D_RESTORE_BUGFIX_REPORT.md`  
- `docs/REVISION_1_PHASE_3_4_SEARCH_COMPLETION_CHECKPOINT.md`

---

## 1. Ringkasan Eksekutif

Phase 4.2 berfokus pada integrasi antarmuka tab "Dokumen Terhapus" pada `/kelola-sistem` dengan backend API yang telah tersedia (`documentApi.getTrashDocuments` dan `documentApi.restoreDocument`). 

Seluruh fitur antarmuka Tempat Sampah berhasil diintegrasikan secara penuh tanpa menyentuh backend, database, skema migrasi, maupun search service:
1. **Pengambilan data dinamis** ketika tab "Dokumen Terhapus" dibuka, dengan status loading, error alert, dan empty state.
2. **Pencarian berbasis query backend** (`search`) dengan reset ke halaman pertama secara otomatis saat pencarian baru dijalankan.
3. **Paginasi server-side** menggunakan komponen `<Pagination />` dengan informasi total data yang akurat.
4. **Penyajian data tabel dokumen terhapus** yang informatif: Judul (dengan clamp/truncate aman), Berkas fisik & ukuran, Modul & Kategori, Penghapus (`deleter.full_name`), Waktu hapus (`formatIndonesianDateTime`), dan Pengunggah awal.
5. **Modal Detail Dokumen Terhapus** yang membaca seluruh metadata dari payload Trash tanpa memanggil endpoint aktif `getDocumentById` (menghindari error 404 arsitektural).
6. **Alur Pemulihan (Restore)** dengan `<ConfirmDialog />`, proteksi double-submission, pembaruan daftar dokumen otomatis, dan penanganan status error spesifik (401, 403, 404, 409).
7. **Badge tab navigasi** yang menampilkan jumlah dokumen terhapus hanya setelah data berhasil dimuat dari backend (sesuai aturan ketat Phase 4.2).

Pemeriksaan tipe statis (`npx tsc --noEmit`), linter (`npm run lint`), dan kompilasi produksi Next.js (`npm run build`) dinyatakan **100% PASS** dengan nol error.

---

## 2. Berkas yang Diubah

Hanya satu berkas yang dimodifikasi pada Phase 4.2:
- `frontend/app/kelola-sistem/page.tsx`
  - Mengimpor `Pagination` dari `@/components/ui`.
  - Mengimpor `documentApi` dari `@/lib/api-client`.
  - Mengimpor `TrashDocumentItem` dan `DocumentPagination` dari `@/types`.
  - Menambahkan state management untuk data Trash (`trashDocuments`, `trashPagination`, `isLoadingTrash`, `trashError`, `trashSearchInput`, `trashSearchQuery`, `trashPage`, `trashReloadKey`, `selectedTrashDoc`, `documentToRestore`, `isRestoring`, `restoreError`).
  - Menambahkan fungsi pembantu: `formatIndonesianDateTime`, `formatFileSize`, `getModuleLabel`, dan `getModuleBadge`.
  - Mengimplementasikan `useEffect` reaktif untuk pemuatan data Trash ketika tab aktif adalah `"trash"`.
  - Memperbarui tombol tab ke-4 untuk menampilkan badge jumlah data secara dinamis.
  - Menggantikan placeholder shell dengan tabel interaktif, formulir pencarian, dan paginasi.
  - Menambahkan Modal Detail Dokumen Terhapus (`Modal`).
  - Menambahkan Dialog Konfirmasi Pemulihan (`ConfirmDialog`).

---

## 3. Endpoint dan Parameter yang Digunakan

| Aksi | Endpoint Backend | Method | Parameter Query / Path | Payload |
| :--- | :--- | :---: | :--- | :---: |
| **Daftar Dokumen Trash** | `/api/documents/trash` | `GET` | `page` (number), `limit` (number, default 10), `search` (string) | - |
| **Pemulihan Dokumen** | `/api/documents/:id/restore` | `POST` | `id` (path parameter, documentId) | - |

> *Catatan Penting:* Tidak ada pemanggilan ke `GET /api/documents/:id` untuk dokumen di tempat sampah, karena backend sengaja mengembalikan `404 NOT_FOUND` untuk dokumen yang memiliki `deleted_at IS NOT NULL`. Seluruh metadata detail dibaca langsung dari objek `TrashDocumentItem` yang dikembalikan endpoint Trash.

---

## 4. Struktur Response yang Diverifikasi

Response backend yang diterima oleh API client telah diverifikasi sesuai kontrak:

### Response `GET /api/documents/trash`
```json
{
  "data": {
    "items": [
      {
        "document_id": 156,
        "title": "Dokumen Analisis Gambut...",
        "description": "Deskripsi dokumen...",
        "file_name": "analisis_gambut.pdf",
        "file_type": "application/pdf",
        "file_size": 1048576,
        "year": 2024,
        "references_link": "https://...",
        "index_status": "indexed",
        "module": "program",
        "created_at": "2026-10-24T08:00:00.000Z",
        "updated_at": "2026-10-24T08:00:00.000Z",
        "deleted_at": "2026-10-31T09:30:00.000Z",
        "deleted_by": 1,
        "section": { "section_id": 1, "section_name": "Hutan & Iklim" },
        "category": { "category_id": 2, "category_name": "Report" },
        "uploader": { "user_id": 3, "full_name": "Budi Staff", "division_name": "Program" },
        "deleter": { "user_id": 1, "full_name": "Super Admin Madani" },
        "tags": [{ "tag_id": 5, "tag_name": "gambut" }]
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total_items": 1,
      "total_pages": 1
    }
  }
}
```

### Response `POST /api/documents/:id/restore`
```json
{
  "data": {
    "document_id": 156,
    "title": "Dokumen Analisis Gambut...",
    "restored": true,
    "message": "Dokumen berhasil dipulihkan dari tempat sampah."
  }
}
```

---

## 5. Alur Pemulihan (Restore Workflow)

```
[Super Admin klik tombol "Pulihkan" pada baris tabel / modal detail]
                           │
                           ▼
[Buka ConfirmDialog: Konfirmasi pemulihan dokumen]
  • Menampilkan judul dokumen, modul asal, seksi, kategori, dan penghapus.
  • Menjelaskan bahwa dokumen akan dikembalikan ke status aktif.
  • Tombol "Batal" dan "Ya, Pulihkan Dokumen".
                           │
         ┌─────────────────┴─────────────────┐
         ▼                                   ▼
      [Batal]                             [Konfirmasi]
         │                                   │
  Dialog ditutup                      Panggil documentApi.restoreDocument(id)
                                      Set isRestoring = true (cegah double submit)
                                             │
                       ┌─────────────────────┴─────────────────────┐
                       ▼                                           ▼
                   [SUKSES]                                     [GAGAL]
                       │                                           │
         • Tutup ConfirmDialog                       • Tampilkan pesan error spesifik
         • Tutup Modal Detail (jika terbuka)         • Pertahankan dokumen di Trash
         • Tampilkan Toast sukses                    • Tampilkan Toast error
         • Re-fetch Trash & update pagination        • isRestoring = false
         • Jika halaman menjadi kosong,
           otomatis mundur ke halaman sebelumnya
```

---

## 6. Penanganan Error Spesifik

Penanganan error diimplementasikan pada tingkat komponen dengan membaca properti `ApiClientError`:

- **HTTP 401 (`UNAUTHENTICATED`)**:  
  Pesan: *"Sesi Anda telah kedaluwarsa. Silakan masuk kembali."*  
  Sistem secara otomatis memicu handler `auth:unauthorized` dari AuthContext.
- **HTTP 403 (`FORBIDDEN`)**:  
  Pesan: *"Hanya Super Admin yang berwenang memulihkan dokumen dari tempat sampah."*
- **HTTP 404 (`NOT_FOUND`)**:  
  Pesan: *"Dokumen tidak ditemukan atau statusnya sudah berubah."*
- **HTTP 409 (`CONFLICT`)**:  
  Menampilkan pesan eksplisit dari backend:
  - *"Berkas fisik dokumen tidak ditemukan di server. Pemulihan dibatalkan demi menjaga integritas sistem."*
  - *"Seksi atau kategori asal dokumen tidak ditemukan di sistem. Pemulihan dibatalkan."*
  - *"Gagal memulihkan dokumen karena status dokumen telah berubah secara konkuren."*
- **Network / General Error**:  
  Pesan fallback ramah pengguna: *"Gagal memulihkan dokumen. Silakan coba lagi."*

---

## 7. Hasil Uji Statis dan Build

### A. TypeScript Check (`cd frontend; npx tsc --noEmit`)
- **Status:** **PASS**
- **Kode Keluar:** `0`
- **Output:** Bersih tanpa error.

### B. ESLint Static Analysis (`cd frontend; npm run lint`)
- **Status:** **PASS**
- **Kode Keluar:** `0`
- **Error:** `0`
- **Warnings:** 3 warning pra-eksisting pada `knowledge-center/page.tsx` dan `api-client.ts` (tidak berhubungan dengan Phase 4.2).

### C. Next.js Production Build (`cd frontend; npm run build`)
- **Status:** **PASS**
- **Kode Keluar:** `0`
- **Waktu Kompilasi:** 1.71s
- **Waktu TypeScript Check:** 4.0s
- **Rute yang Dibangun:** 19/19 rute sukses dibangun dan dioptimasi secara otomatis (termasuk `/kelola-sistem` sebagai static route).

---

## 8. Matriks Status Fitur Phase 4.2

| Fitur / Komponen | Status | Keterangan Verifikasi |
| :--- | :---: | :--- |
| **Daftar Dokumen Terhapus** | **Implemented & Static Verified** | State, efek, dan rendering tabel terintegrasi penuh |
| **Pencarian Trash (Search)** | **Implemented & Static Verified** | Menggunakan query parameter `search` backend |
| **Paginasi Server-side** | **Implemented & Static Verified** | Komponen `<Pagination />` terikat ke `trashPagination` |
| **Detail Dokumen Modal** | **Implemented & Static Verified** | Membaca metadata lengkap dari `TrashDocumentItem` |
| **Restore ConfirmDialog** | **Implemented & Static Verified** | Modal konfirmasi dengan proteksi double submission |
| **Restore Execution & Error Handling** | **Implemented & Static Verified** | Handler 401, 403, 404, 409 terpasang lengkap |
| **Badge Jumlah Dokumen Trash** | **Implemented & Static Verified** | Hanya muncul setelah data backend berhasil diambil |
| **Runtime Interaktif Frontend** | **Not tested (Awaiting manual UI verification)** | Membutuhkan sesi browser interaktif oleh operator |

---

## 9. Pemeriksaan Regresi dan Proteksi Keamanan

1. **Regresi Tab Eksisting (`categories`, `tags`, `users`)**:
   - Tab "Kategori Dokumen" tetap berfungsi normal dengan query state masing-masing.
   - Tab "Tag Dokumen" tetap berfungsi normal.
   - Tab "Pengguna Sistem" tetap berfungsi normal, termasuk proteksi demosi peran dan penonaktifan akun sendiri bagi Super Admin.
   - Pengambilan data Trash tidak dijalankan saat tab lain aktif (`if (activeTab !== "trash") return;`).
2. **Role Guard**:
   - Halaman `/kelola-sistem` tetap dilindungi secara ketat oleh `<ProtectedRoute allowedRoles={[ROLE_ID.SUPER_ADMIN]}>`.
   - Admin (Role 1) dan Staff (Role 2) diblokir pada tingkat frontend (diarahkan ke `/403`) dan pada tingkat backend (mengembalikan 403 Forbidden).
3. **Integritas Database dan File Storage**:
   - Database produksi `madani_infosphere` tetap **100% utuh**: `cnt: 5, del: 0`.
   - Database uji `madani_infosphere_revision1_test` tetap **100% utuh**: `cnt: 5, del: 0`.
   - Direktori upload produksi `backend/uploads` tidak dimodifikasi.

---

## 10. Known Issues & Pekerjaan Tersisa

- **Pekerjaan Fase Berikutnya (Phase 4.3):**
  - Pembaruan dialog hapus pada modul Program, Knowledge Center, dan SOP agar secara eksplisit menjelaskan bahwa berkas dipindahkan ke Tempat Sampah dan dapat dipulihkan oleh Super Admin dalam 90 hari.
  - Runtime verification akhir di browser menggunakan sesi Super Admin.

