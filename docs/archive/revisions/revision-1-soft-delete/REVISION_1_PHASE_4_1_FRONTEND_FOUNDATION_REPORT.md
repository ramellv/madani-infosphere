# REVISION 1 — PHASE 4.1: FRONTEND FOUNDATION REPORT
## Types, API Client & Trash UI Shell

**Tanggal Eksekusi:** 31 Oktober 2026  
**Status:** **SUCCESS / ALL GATES PASSED**  
**Cabang Git:** `feat/modul-10-auto-description`  
**Referensi:** `docs/REVISION_1_PHASE_4_0_FRONTEND_READINESS_AUDIT.md`

---

## 1. Ringkasan Eksekutif

Phase 4.1 berhasil mengimplementasikan fondasi frontend untuk fitur **Soft Delete & Restore (Trash)** pada Madani Infosphere sesuai dengan spesifikasi arsitektur Revision 1. 

Fokus utama Phase 4.1 adalah meletakkan fondasi tipe data TypeScript, metode komunikasi REST API client, serta navigasi tab dan antarmuka shell (placeholder) pada halaman manajemen sistem (`/kelola-sistem`) tanpa mengaktifkan pemanggilan data runtime atau mutasi data sebelum Phase 4.2.

Seluruh pengujian tipe (`npx tsc --noEmit`), linting (`npm run lint`), dan kompilasi produksi Next.js (`npm run build`) dinyatakan **100% PASS** dengan nol error.

---

## 2. Perubahan Berkas dan Penambahan Kode

### A. TypeScript Data Contracts (`frontend/types/document.ts`)

Menambahkan kontrak tipe data untuk Trash dan Restore serta mengekspornya secara otomatis melalui `frontend/types/index.ts`:

1. **Atribut Soft Delete pada `DocumentItem`**:
   ```typescript
   export interface DocumentItem {
     // ... properti eksisting ...
     deleted_at?: string | null;
     deleted_by?: number | null;
     // ...
   }
   ```
2. **`DocumentDeleter`**:
   ```typescript
   export interface DocumentDeleter {
     user_id: number;
     full_name: string;
   }
   ```
3. **`TrashDocumentItem`**:
   ```typescript
   export interface TrashDocumentItem extends DocumentItem {
     deleted_at: string;
     deleted_by: number;
     deleter: DocumentDeleter | null;
   }
   ```
4. **`TrashListResponse`**:
   ```typescript
   export interface TrashListResponse {
     items: TrashDocumentItem[];
     pagination: DocumentPagination;
   }
   ```
5. **`TrashFilterParams`**:
   ```typescript
   export interface TrashFilterParams {
     search?: string;
     page?: number;
     limit?: number;
   }
   ```
6. **`DocumentRestoreResponse`**:
   ```typescript
   export interface DocumentRestoreResponse {
     document_id: number;
     title: string;
     restored: boolean;
     message: string;
   }
   ```

---

### B. API Client Methods (`frontend/lib/api-client.ts`)

Menambahkan dua fungsi pada `documentApi` untuk berkomunikasi dengan endpoint backend Revision 1 yang sudah siap:

1. **`getTrashDocuments(params?: TrashFilterParams): Promise<TrashListResponse>`**:
   - Menghubungkan ke `GET /api/documents/trash`.
   - Menerima parameter query opsional `search`, `page`, dan `limit`.
   - Mengembalikan data paginasi dan daftar item dokumen terhapus bersarang (`deleter`, `section`, `category`, `tags`, `uploader`).
2. **`restoreDocument(id: number): Promise<DocumentRestoreResponse>`**:
   - Menghubungkan ke `POST /api/documents/:id/restore`.
   - Mengembalikan payload konfirmasi pemulihan `{ document_id, title, restored: true, message }`.

---

### C. Tab Navigasi & Shell UI (`frontend/app/kelola-sistem/page.tsx`)

Menambahkan tab ke-4 "Dokumen Terhapus" pada halaman `/kelola-sistem`:

1. **Pembaruan Union Type Tab**:
   ```typescript
   type TabKey = "categories" | "tags" | "users" | "trash";
   ```
2. **Tombol Navigasi Tab ke-4**:
   - Label: `"Dokumen Terhapus"`
   - Ikon: SVG Trash/Tempat Sampah
   - Sesuai instruksi Phase 4.1, badge jumlah dokumen tidak ditampilkan pada tahap ini karena data runtime belum di-fetch.
3. **Komponen Konten Tab ke-4**:
   - Terbungkus dalam `Card` dengan `CardHeader` yang menjelaskan kebijakan retensi 90 hari dan hak akses Super Admin.
   - Menampilkan `InlineAlert` varian `info` yang menginformasikan kesiapan fondasi antarmuka.
   - Menampilkan `EmptyState` yang bersih dan informatif untuk fase fondasi tanpa elemen semu (*dummy data*) atau tombol rusak.

---

## 3. Hasil Verifikasi dan Uji Kualitas

| Jenis Pemeriksaan | Perintah Eksekusi | Hasil | Keterangan |
| :--- | :--- | :---: | :--- |
| **TypeScript Type Check** | `cd frontend; npx tsc --noEmit` | **PASS (0 error)** | Seluruh interface dan props valid |
| **ESLint Static Analysis** | `cd frontend; npm run lint` | **PASS (0 error)** | Tidak ada error atau warning baru |
| **Next.js Production Build** | `cd frontend; npm run build` | **PASS (0 error)** | Seluruh 19 rute sukses dioptimasi |
| **Database Integrity** | Verification via MySQL query | **INTACT** | Database produksi & test 100% tidak berubah |

---

## 4. Batasan Ruang Lingkup (Scope Boundaries)

Sesuai aturan ketat Phase 4.1:
1. **Belum ada runtime fetching data Trash** ke backend. Pemuatan data akan diimplementasikan pada Phase 4.2.
2. **Belum ada form pencarian dan pagination aktif** pada tab Trash.
3. **Belum ada modal detail dokumen terhapus** dan konfirmasi eksekusi Restore.
4. **Belum ada perubahan pada dialog hapus dokumen** di modul Program, Knowledge Center, dan SOP (dijadwalkan pada Phase 4.2).
5. **Tidak ada dependency npm baru** yang ditambahkan.
6. **Tidak ada modifikasi backend, database schema, atau search service**.
7. **Tidak ada commit Git** yang dibuat secara otomatis.

---

## 5. Rencana Tahap Selanjutnya (Phase 4.2)

Pada **Phase 4.2 (Frontend Trash Data Integration & Restore UX)**:
1. Mengintegrasikan pemanggilan `documentApi.getTrashDocuments` secara dinamis dengan state loading, error handling, dan pagination.
2. Menyediakan form pencarian dokumen terhapus (search filter).
3. Menyediakan modal detail dokumen terhapus yang membaca metadata langsung dari payload Trash tanpa memanggil `getDocumentById` (karena endpoint aktif mengembalikan 404).
4. Menyediakan tombol dan alur konfirmasi "Pulihkan Dokumen" (`restoreDocument`) dengan penanganan sukses/gagal (termasuk verifikasi file hilang).
5. Memperbarui pesan dialog hapus di halaman Program, Knowledge Center, dan SOP untuk menginformasikan bahwa berkas dipindahkan ke Tempat Sampah dan dapat dipulihkan dalam 90 hari.

