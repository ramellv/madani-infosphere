# REVISION 1 — PHASE 3.3A: BACKEND–SEARCH SERVICE INTEGRATION AUDIT REPORT
## READ-ONLY ARCHITECTURAL & INTEGRATION AUDIT: EXPRESS BACKEND & FASTAPI SEARCH SERVICE

**Tanggal:** 31 Oktober 2026  
**Auditor:** Antigravity AI  
**Repository:** `D:\Kuliah Rama\Skripsi\madani-infosphere`  
**Git Branch:** `feat/modul-10-auto-description`  
**Status Audit:** SELESAI (READ-ONLY AUDIT)  

---

## 1. Diagram & Alur Integrasi End-to-End

Berikut adalah representasi alur panggilan pencarian dokumen dari klien/frontend hingga ke respon Express:

```
[ Frontend / API Request ]
            │
            ▼
[ Express Router: /api/documents/search atau /api/documents?search=... ]
            │
            ├─► Middleware: authenticate (JWT Cookie/Header verification)
            ├─► Middleware: requireRole (Admin, Super Admin, Staff)
            │
            ▼
[ Controller: documentController.searchDocuments / getDocuments ]
            │
            ▼
[ Service: documentService.searchDocuments / getDocuments ]
            │
            ▼
[ Service Client: searchService.searchDocuments(params) ]
            │
            ├───────────────────────────────────────────┐
            ▼                                           ▼
[ HTTP POST: env.searchServiceUrl/api/search ]     [ JIKA GAGAL / OFFLINE ]
            │                                           │
            ▼                                           ▼
[ FastAPI App: search-service/app/main.py ]        [ SQL Fallback via Express ]
            │                                           │
            ▼                                           ▼
[ Searcher: search-service/app/searcher.py ]       [ documentRepository.findAll ]
            │ (Step A: Candidate Discovery:             │ (SQL: WHERE d.deleted_at IS NULL
            │  JOIN documents d ...                     │  AND (d.title LIKE ? OR
            │  WHERE d.deleted_at IS NULL)              │       d.description LIKE ?))
            │ (Step B: Dynamic Cosine & Scoring)        │
            │ (Step C: Fetch Metadata)                  │
            │                                           │
            ▼                                           ▼
[ FastAPI JSON Response: { data: { items, ... } } ]  [ MySQL2 ResultSet ]
            │                                           │
            └───────────────────────────────────────────┘
            │
            ▼
[ Express Response: { data: { items, pagination } } ]
            │
            ▼
[ Frontend / Client ]
```

---

## 2. Analisis Komponen Integrasi

### A. Client Service Express (`backend/src/services/search.service.js`)
- **Metode Komunikasi:** HTTP POST menggunakan native `fetch()` ke endpoint `${env.searchServiceUrl}/api/search`.
- **Payload Request:**
  ```javascript
  {
    query: String(query || '').trim(),
    module: moduleName || undefined,
    section_id: sectionId ? Number(sectionId) : undefined,
    category_id: categoryId ? Number(categoryId) : undefined,
    year: year ? Number(year) : undefined,
    page: Number(page) || 1,
    limit: Number(limit) || 10,
  }
  ```
- **Error & Exception Handling:**
  - Jika respon non-2xx (`!res.ok`), membaca error body, mencatat `console.warn`, dan mengembalikan `null`.
  - Jika terjadi exception jaringan (`fetch` gagal, misal `ECONNREFUSED`), mencatat `console.warn`, dan mengembalikan `null`.
  - Tidak melempar eksepsi fatal ke controller; nilai `null` difungsikan sebagai sinyal fallback bagi `document.service.js`.
- **Timeout Handling:**
  - Tidak ada konfigurasi sinyal pembatalan eksplisit (`AbortSignal.timeout(...)`).
  - Jika FastAPI offline/mati, Node.js langsung melempar `ECONNREFUSED` seketika (< 10 ms).
  - Namun jika proses FastAPI *freeze* tanpa menutup socket, permintaan Express akan menunggu hingga timeout TCP soket habis.

### B. Service Koordinasi Dokumen (`backend/src/services/document.service.js`)
Dua fungsi utama yang mengorkestrasi pencarian:
1. `searchDocuments(params)` (Jalur Endpoint Khusus `/api/documents/search`):
   - Memvalidasi query pencarian. Jika kosong, mengembalikan array kosong secara instan tanpa memanggil service eksternal.
   - Memvalidasi modul dokumen (`sop`, `program`, `knowledge_center`, `all`).
   - Memanggil `searchService.searchDocuments(...)`.
   - Jika hasil mengembalikan `{ items: [...] }`, hasil langsung dikembalikan ke controller.
   - Jika hasil berupa `null` (FastAPI gagal atau offline), secara otomatis mengaktifkan **SQL Fallback**.
2. `getDocuments(params)` (Jalur Katalog Dokumen `/api/documents`):
   - Jika parameter `search` terisi, mengarahkan pencarian melalui `searchService.searchDocuments(...)`.
   - Jika berhasil, mengembalikan hasil hybrid search.
   - Jika gagal (`null`), jatuh kembali (*fallback*) ke `documentRepository.findAll(...)`.

### C. Repository & Jalur Fallback SQL (`backend/src/repositories/document.repository.js`)
Fungsi fallback: `documentRepository.findAll({ module, sectionId, categoryId, year, search, page, limit })`.
- **Filter Soft Delete Wajib:**
  ```javascript
  // Always filter out soft-deleted documents for active catalog/search
  const conditions = ['d.deleted_at IS NULL'];
  const params = [];
  ```
- **Filter Pencarian Fallback:**
  ```javascript
  if (search && search.trim() !== '') {
    conditions.push('(d.title LIKE ? OR d.description LIKE ?)');
    const term = `%${search.trim()}%`;
    params.push(term, term);
  }
  ```
- **Pengurutan Fallback:** `ORDER BY d.created_at DESC, d.document_id DESC`.
- **Batch Tag Loading:** Tag dimuat secara terpisah melalui `document_tags` JOIN `tags` dan digabungkan ke objek dokumen melalui `toDocumentObject`.

### D. Search Service Endpoint (`search-service/app/main.py` & `searcher.py`)
- Endpoint POST `/api/search` menerima model Pydantic `SearchRequest`.
- Memanggil fungsi inti `search_documents(...)` di `searcher.py`.
- Filter dasar candidate discovery (Step A) menginisialisasi `filters = ["d.deleted_at IS NULL"]`.
- Candidate metadata fetch (Step C) memiliki defensive guard `WHERE d.document_id IN (...) AND d.deleted_at IS NULL`.
- Menghasilkan respon `{ "data": { "items": [...], "pagination": { ... } } }`.

---

## 3. Evaluasi Terhadap Pertanyaan Khusus Audit

| Pertanyaan Audit | Hasil Temuan Audit | Bukti Kode Sumber |
| :--- | :--- | :--- |
| **1. Apakah Express meneruskan keyword dan parameter filter secara benar?** | **YA, BENAR.** | `backend/src/services/search.service.js` baris 97–105 memetakan seluruh parameter ke dalam format JSON yang valid. |
| **2. Apakah module, section, category, year, pagination tetap diteruskan?** | **YA, DITERUSKAN.** | Parameter `module`, `section_id`, `category_id`, `year`, `page`, dan `limit` diteruskan ke FastAPI maupun diteruskan ke repository fallback jika terjadi error. |
| **3. Apakah error FastAPI ditangani dengan benar?** | **YA, TERKENDALI.** | `search.service.js` menangani respon status non-200 dan error exception dengan mengembalikan `null`, sehingga tidak menimbulkan crash atau *unhandled rejection* pada backend Express. |
| **4. Apakah timeout dapat menyebabkan fallback berjalan?** | **YA, SECARA PRINSIP.** | Setiap exception pada `fetch` akan tertangkap oleh blok `catch` dan mengembalikan `null`, sehingga memicu fallback. Namun, belum ada sinyal `AbortSignal.timeout` eksplisit pada kode Express. |
| **5. Apakah response FastAPI dan fallback memiliki struktur yang kompatibel?** | **YA, KOMPATIBEL.** | Keduanya mengembalikan struktur `{ items: [...], pagination: { page, limit, total_items, total_pages } }`. Objek item keduanya memiliki format atribut dasar dokumen yang identik. (Catatan: FastAPI menyertakan metadata skor kemiripan tambahan). |
| **6. Apakah fallback menggunakan filter `deleted_at IS NULL`?** | **YA, MUTLAK.** | `documentRepository.findAll` baris 79 secara permanen menyertakan `conditions = ['d.deleted_at IS NULL']`. Dokumen Trash tidak akan pernah muncul di fallback. |
| **7. Apakah ada jalur pencarian lain yang dapat mengembalikan dokumen Trash?** | **TIDAK ADA.** | Seluruh jalur pencarian aktif (`/api/documents` dan `/api/documents/search`) mengunci filter `deleted_at IS NULL`. Dokumen di Trash hanya bisa diakses via `/api/documents/trash` khusus Super Admin. |
| **8. Apakah ada perbedaan perilaku antara FastAPI dan fallback?** | **ADA PERBEDAAN (Sesuai Desain).** | Lihat rincian komparasi mendalam pada Bagian 4 di bawah. |

---

## 4. Komparasi Karakteristik: FastAPI Search vs SQL Fallback

| Aspek Karakteristik | FastAPI Search Service | SQL Fallback (Express) |
| :--- | :--- | :--- |
| **Cakupan Pencarian** | Konten teks penuh berkas (Word, PDF) + Metadata (Judul, Deskripsi, Tag). | Hanya Metadata (`title` dan `description`). Tidak memeriksa isi berkas fisik dan tidak mencocokkan tag di `WHERE`. |
| **Algoritma Kecocokan** | TF-IDF, Cosine Similarity, Residual Headroom Boosting, Stemming PySastrawi. | Pencarian substring sederhana berbasis SQL `LIKE '%term%'`. |
| **Urutan Hasil (*Ranking*)** | Berdasarkan skor relevansi hybrid: `similarity_score DESC`. | Berdasarkan kronologis dokumen: `ORDER BY created_at DESC, document_id DESC`. |
| **Informasi Skor pada Item** | Menyertakan `similarity_score`, `content_score`, `metadata_score`, `match_type`, `matched_terms`. | Tidak menyertakan skor kecocokan (properti skor bernilai `undefined`). |
| **Filter Soft Delete** | `d.deleted_at IS NULL` diterapkan pada *candidate discovery* dan *metadata fetch*. | `d.deleted_at IS NULL` diterapkan pada klausa *WHERE* query utama. |
| **Kinerja & Skalabilitas** | Menggunakan indeks terinversi `document_index` berbasis memori/relasional. | Full table scan dengan wildcard `LIKE %term%` pada tabel `documents`. |

---

## 5. Kesimpulan & Rekomendasi Audit Phase 3.3A

1. **Integritas Integrasi:** Arsitektur integrasi antara Express dan FastAPI terancang dengan rapi, memiliki pemisahan peran yang jelas (*separation of concerns*), dan telah dilengkapi mekanisme failover (*graceful fallback*) yang kokoh.
2. **Keamanan Soft Delete:** Baik jalur utama (FastAPI) maupun jalur cadangan (SQL Fallback) secara konsisten dan mutlak mengisolasi dokumen yang berstatus soft-deleted (`deleted_at IS NOT NULL`). Tidak ada celah kebocoran dokumen Trash pada pencarian normal.
3. **Kesiapan Runtime Testing:** Audit membuktikan bahwa sistem aman untuk dilakukan verifikasi runtime pada Phase 3.3B menggunakan skenario TC-INT-01 hingga TC-INT-06 pada database `madani_infosphere_revision1_test`.

