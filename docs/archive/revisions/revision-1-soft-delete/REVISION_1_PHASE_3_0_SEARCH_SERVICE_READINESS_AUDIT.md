# REVISION 1 — PHASE 3.0: SEARCH SERVICE READINESS AUDIT
## AUDIT KESIAPAN LAYANAN PENCARIAN (FASTAPI) UNTUK INTEGRASI SOFT DELETE & RESTORE

**Tanggal:** 31 Oktober 2026  
**Auditor:** Antigravity AI  
**Repository:** `D:\Kuliah Rama\Skripsi\madani-infosphere`  
**Git Branch Aktual:** `feat/modul-10-auto-description`  
**Mode Audit:** READ-ONLY (Tanpa perubahan kode, database, atau konfigurasi)  
**Referensi Utama:**
- `docs/REVISION_1_SOFT_DELETE_RESTORE_AUDIT.md`
- `docs/REVISION_1_SOFT_DELETE_RESTORE_IMPLEMENTATION_BLUEPRINT.md`
- `docs/REVISION_1_PHASE_2_4D_RESTORE_BUGFIX_REPORT.md`

---

## 1. Arsitektur Pencarian Saat Ini

Pencarian dokumen pada Madani Infosphere mengimplementasikan arsitektur *Hybrid Search Engine* yang memisahkan tanggung jawab antara API Gateway/Business Logic (Express.js) dan Information Retrieval Engine (FastAPI):

```
[Browser / Frontend Client]
        │
        ▼ (HTTP GET /api/documents?search=... atau /api/documents/search?q=...)
[Express.js Backend (Port 5000)]
        │
        ├───► [FastAPI Search Service (Port 8000)] (Hybrid Search: Content + Metadata)
        │            │
        │            ├───► Query Preprocessing (PySastrawi: clean, stopword, stem)
        │            ├───► Candidate Discovery via MariaDB (`document_index` + `documents`)
        │            ├───► Vector Dot-Product & Dynamic Norm Cosine Similarity
        │            ├───► Metadata Relevance Scoring (Title, Description, Tags)
        │            └───► Residual Headroom Score Merging & Sorting
        │
        └───► [MariaDB Direct Fallback (Port 3306)]
                     └───► SQL Metadata Search via `documentRepository.findAll`
```

### Karakteristik Desain Pencarian:
1. **Pemisahan Jalur:**
   - **Jalur Utama:** Melalui FastAPI `POST /api/search` (`searcher.py`). Menghitung Cosine Similarity pada vektor bobot TF-IDF konten dokumen dari tabel `document_index`, digabungkan dengan skor relevansi metadata (judul, deskripsi, tag).
   - **Jalur Fallback:** Jika service FastAPI tidak aktif/gagal merespons, Express secara otomatis beralih (*fail-soft*) ke pencarian SQL langsung pada tabel `documents` melalui `documentRepository.findAll`.
2. **Kemandirian Penyimpanan Index (Keputusan D-06):**
   - Vektor kata disimpan secara permanen pada tabel `document_index` (`term`, `tf`, `idf`, `tf_idf_score`).
   - Sesuai Keputusan D-06 yang telah diverifikasi pada Phase 2.4, saat dokumen di-soft-delete, **baris pada `document_index` TIDAK dihapus**.
   - Hal ini memungkinkan pemulihan (*restore*) dokumen mengembalikan keterlihatan dokumen secara instan tanpa perlu re-indexing teks atau pemrosesan komputasi PySastrawi ulang.

---

## 2. Inventaris Seluruh Jalur Pencarian

Audit mengidentifikasi 3 (tiga) jalur pencarian aktif pada sistem:

| No | Jalur Pencarian | Komponen Eksekusi | Tabel Basis Data yang Digunakan | Filter `deleted_at` Saat Ini |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **FastAPI Hybrid Search** (Jalur Utama) | `search-service/app/searcher.py` (`search_documents`) | `document_index`, `documents`, `document_tags`, `tags` | **TIDAK ADA (BUG / GAP)** |
| 2 | **Express SQL Fallback** (Jalur Cadangan) | `backend/src/repositories/document.repository.js` (`findAll`) | `documents`, `sections`, `categories`, `users`, `document_tags`, `tags` | **ADA** (`d.deleted_at IS NULL`) |
| 3 | **Super Admin Trash Search** (Jalur Khusus) | `backend/src/repositories/document.repository.js` (`findTrash`) | `documents`, `sections`, `categories`, `users`, `document_tags`, `tags` | **ADA** (`d.deleted_at IS NOT NULL`) |

---

## 3. Inventaris File & Fungsi Terkait

### A. Search Service (FastAPI / Python)
- **`search-service/app/searcher.py`:**
  - `search_documents(...)` (Baris 65–431): Mesin pencarian hibrida utama. Mengelola penemuan kandidat konten, kandidat metadata, perhitungan norma vektor dokumen, cosine similarity, pembobotan metadata, penggabungan skor, dan paginasi.
  - `calculate_metadata_score(...)` (Baris 9–63): Menghitung skor pencocokan kata kunci pada judul, deskripsi, dan tag dokumen.
- **`search-service/app/main.py`:**
  - `search_documents_post(payload: SearchRequest)` (Baris 150–168): Endpoint `POST /api/search`.
  - `search_documents_get(...)` (Baris 170–202): Endpoint `GET /api/search`.
  - `trigger_reindex_corpus(...)` (Baris 88–98): Endpoint `POST /api/index/reindex-corpus`.
- **`search-service/app/pipeline.py`:**
  - `reindex_corpus(...)` (Baris 243–388): Menghitung ulang bobot global IDF di seluruh dokumen koleksi.
  - `fetch_document_metadata(...)` (Baris 27–57): Mengambil metadata dokumen dari database MariaDB.
- **`search-service/app/indexer.py`:**
  - `compute_tf_idf_for_document(...)` (Baris 7–79): Menghitung skor TF-IDF untuk satu dokumen.
- **`search-service/tests/test_guard.py`:**
  - `assert_test_database_isolated()` (Baris 8–61): Safety guard pengujian search service (masih mengacu pada `madani_infosphere_test`).

### B. Express Backend (Node.js)
- **`backend/src/services/search.service.js`:**
  - `searchDocuments(...)` (Baris 81–120): Mengirimkan HTTP POST ke FastAPI `/api/search` dengan parameter query, module, section_id, category_id, year, page, dan limit.
- **`backend/src/services/document.service.js`:**
  - `getDocuments(...)` (Baris 140–213): Mengarahkan permintaan katalog berparameter `search` ke `searchService.searchDocuments`. Jika gagal atau tanpa search, memanggil `documentRepository.findAll`.
  - `searchDocuments(...)` (Baris 954–1033): Handler endpoint pencarian dedicated. Memanggil `searchService.searchDocuments`, dengan fallback ke `documentRepository.findAll`.
- **`backend/src/routes/document.routes.js`:**
  - `GET /api/documents` (Baris 79): Route katalog publik.
  - `GET /api/documents/search` (Baris 82): Route dedicated search.
  - `GET /api/documents/trash` (Baris 87–91): Route tempat sampah Super Admin.
- **`backend/src/repositories/document.repository.js`:**
  - `findAll(...)` (Baris 56–195): Query katalog database dengan filter `d.deleted_at IS NULL`.
  - `findTrash(...)` (Baris 301–403): Query tempat sampah database dengan filter `d.deleted_at IS NOT NULL`.

---

## 4. Jawaban 8 Pertanyaan Audit (Berdasarkan Bukti Kode Aktual)

### Pertanyaan 1: Apakah seluruh jalur pencarian menggunakan tabel `documents`?
> **Jawaban: YA.**
> 
> **Bukti Kode:**
> Pada `search-service/app/searcher.py`:
> 1. Penemuan kandidat konten (Baris 146–151):
>    ```sql
>    SELECT DISTINCT di.document_id
>    FROM document_index di
>    JOIN documents d ON di.document_id = d.document_id
>    WHERE di.term IN (%s, ...) {filter_sql}
>    ```
> 2. Penemuan kandidat metadata (Baris 171–177):
>    ```sql
>    SELECT DISTINCT d.document_id
>    FROM documents d
>    LEFT JOIN document_tags dt ON d.document_id = dt.document_id
>    LEFT JOIN tags t ON dt.tag_id = t.tag_id
>    WHERE (...) {filter_sql}
>    ```
> 3. Pengambilan metadata kandidat (Baris 200–215):
>    ```sql
>    SELECT d.document_id, d.title, ...
>    FROM documents d
>    JOIN sections s ON d.section_id = s.section_id ...
>    WHERE d.document_id IN (%s, ...)
>    ```
> Seluruh query penemuan dan pengambilan data kandidat pada FastAPI dan Express selalu melibatkan tabel `documents`.

---

### Pertanyaan 2: Apakah seluruh query pencarian memiliki JOIN ke tabel `documents`?
> **Jawaban: TIDAK SEMUA, namun jalur utama berakar dari tabel `documents`.**
> 
> **Bukti Kode:**
> - Query penemuan kandidat (`content_query` dan `meta_sql`) melakukan kueri atau JOIN langsung ke tabel `documents d`.
> - Query pengambilan detail (`docs_fetch_query`) melakukan kueri langsung ke tabel `documents d`.
> - Namun, query kalkulasi skoring perantara (`norm_query` baris 242–246 dan `scores_query` baris 274–279) **tidak melakukan JOIN** ke `documents`:
>   ```sql
>   SELECT document_id, SUM(POW(tf_idf_score, 2)) AS norm_sq
>   FROM document_index
>   WHERE document_id IN ({content_placeholders})
>   GROUP BY document_id
>   ```
>   Query ini mengandalkan daftar ID dokumen kandidat (`content_placeholders`) yang telah disaring pada tahap penemuan sebelumnya. Jika penyaringan tahap penemuan mengecualikan dokumen terhapus, query skoring ini secara otomatis tidak akan pernah memproses dokumen terhapus.

---

### Pertanyaan 3: Apakah dokumen yang memiliki `deleted_at IS NOT NULL` masih dapat muncul?
> **Jawaban: YA, PASTI MUNCUL (DEFECT / GAP AKTUAL).**
> 
> **Bukti Kode:**
> Periksa pembentukan klausa filter pada `search-service/app/searcher.py` baris 121–138:
> ```python
> filters = []
> filter_params = []
> 
> if module:
>     filters.append("d.module = %s")
>     filter_params.append(module)
> if section_id is not None:
>     filters.append("d.section_id = %s")
>     filter_params.append(section_id)
> if category_id is not None:
>     filters.append("d.category_id = %s")
>     filter_params.append(category_id)
> if year is not None:
>     filters.append("d.year = %s")
>     filter_params.append(year)
> 
> filter_sql = ("AND " + " AND ".join(filters)) if filters else ""
> ```
> **Fakta:** Tidak ada klausa `d.deleted_at IS NULL` yang ditambahkan ke dalam `filters`.
> Akibatnya:
> - Dokumen yang berada di Trash (`deleted_at IS NOT NULL`) tetapi memiliki term dalam `document_index` akan lolos seleksi `content_query`.
> - Dokumen yang berada di Trash yang judul/deskripsi/tag-nya cocok akan lolos seleksi `meta_sql`.
> - Dokumen tersebut dimuat metadatanya via `docs_fetch_query`, dihitung Cosine Similarity-nya, dan **dikembalikan ke pengguna dalam payload `items`**.
> Ini merupakan pelanggaran langsung terhadap Target Perilaku 2.

---

### Pertanyaan 4: Apakah terdapat query pencarian alternatif yang tidak menggunakan filter status dokumen?
> **Jawaban: YA.**
> 
> **Bukti Kode:**
> - Seluruh pencarian yang ditangani oleh FastAPI (`/api/search`) saat ini **sama sekali tidak memfilter status dokumen**.
> - Sebaliknya, pencarian fallback Express (`documentRepository.findAll` baris 79) memiliki filter:
>   `const conditions = ['d.deleted_at IS NULL'];`
> **Dampak Inkonsistensi:**
> Ketika layanan FastAPI berjalan normal, pengguna dapat menemukan dokumen yang berada di Trash. Namun jika layanan FastAPI mati dan Express beralih ke fallback SQL, dokumen di Trash mendadak hilang dari hasil pencarian. Inkonsistensi ini membingungkan pengguna dan melanggar integritas otorisasi.

---

### Pertanyaan 5: Apakah filter perlu diterapkan pada query utama, subquery, atau seluruh jalur pencarian?
> **Jawaban: Filter wajib diterapkan pada tahap Candidate Discovery (Query Utama) dan dipertahankan defensif pada Candidate Metadata Fetch.**
> 
> **Rekomendasi Penempatan:**
> 1. **Candidate Discovery (Root Filter):** Pada `searcher.py` baris 121, inisialisasi daftar `filters` dengan menyertakan `"d.deleted_at IS NULL"` secara permanen:
>    ```python
>    filters = ["d.deleted_at IS NULL"]
>    ```
>    Hal ini secara otomatis mengamankan:
>    - `content_query` -> `WHERE di.term IN (...) AND d.deleted_at IS NULL ...`
>    - `meta_sql` -> `WHERE (...) AND d.deleted_at IS NULL ...`
> 2. **Candidate Metadata Fetch (Defensive Guard):** Pada `docs_fetch_query` (baris 214):
>    ```sql
>    WHERE d.document_id IN ({doc_placeholders}) AND d.deleted_at IS NULL
>    ```
> 3. **Efisiensi:** Menerapkan filter pada tahap penemuan kandidat menjamin bahwa dokumen di Trash langsung dieliminasi sebelum komputasi berat (kalkulasi norma Euclidean dan Cosine Similarity) dijalankan, menghemat beban CPU dan I/O memori database.

---

### Pertanyaan 6: Apakah restore dapat membuat dokumen muncul kembali tanpa indexing ulang?
> **Jawaban: YA, 100% DAPAT MUNCUL KEMBALI TANPA RE-INDEXING.**
> 
> **Bukti Kode & Desain (Keputusan D-06):**
> 1. Pada Phase 2.2, operasi penghapusan index (`deleteDocumentIndex`) telah dihilangkan dari `deleteDocument`.
> 2. Pada Phase 2.4C/D, pengujian runtime `TC-SD-08` membuktikan bahwa 424 baris index milik Dokumen 238 **tetap utuh 100% di tabel `document_index`** saat dokumen berstatus soft-deleted.
> 3. Operasi `restoreDocument` hanya melakukan:
>    ```sql
>    UPDATE documents SET deleted_at = NULL, deleted_by = NULL WHERE document_id = ?
>    ```
> 4. Begitu `deleted_at` kembali bernilai `NULL`, kueri penemuan kandidat di FastAPI (`WHERE d.deleted_at IS NULL`) akan langsung mengikutsertakan dokumen tersebut pada pencarian berikutnya.
> 5. **Kesimpulan:** Tidak diperlukan background job, ekstraksi file ulang, tokenisasi PySastrawi ulang, maupun komputasi TF-IDF ulang. Dokumen pulih secara instan (*zero-downtime recovery*).

---

### Pertanyaan 7: Apakah ada risiko duplikasi hasil atau perubahan ranking setelah filter ditambahkan?
> **Jawaban: TIDAK ADA RISIKO.**
> 
> **Analisis Matematis & Algoritmik:**
> 1. **Bebas Duplikasi:**
>    Himpunan kandidat dibentuk menggunakan operasi `set()`:
>    `all_candidate_ids = list(content_candidate_ids.union(metadata_candidate_ids))`
>    Penambahan kondisi `AND d.deleted_at IS NULL` hanya menyempitkan himpunan kandidat dan tidak menciptakan relasi Cartesian baru.
> 2. **Stabilitas Ranking Dokumen Aktif:**
>    - Norma vektor dokumen ($d_{norm}$) dihitung secara independen per dokumen berdasarkan baris miliknya di `document_index`.
>    - Skor Cosine Similarity antara dokumen aktif $A$ dan query $Q$ adalah:
>      $$\text{Cosine}(Q, A) = \frac{\vec{w}_Q \cdot \vec{w}_A}{\|\vec{w}_Q\| \cdot \|\vec{w}_A\|}$$
>    - Nilai ini sama sekali tidak bergantung pada ada atau tidaknya dokumen terhapus $C$ di dalam daftar kandidat.
>    - Skor relevansi metadata dokumen $A$ hanya bergantung pada judul, deskripsi, dan tag dokumen $A$.
>    - Oleh karena itu, urutan relatif antara dokumen-dokumen aktif bersifat **invarian** (tidak berubah). Dokumen-dokumen aktif hanya akan bergeser naik untuk menempati posisi yang sebelumnya ditempati oleh dokumen terhapus.

---

### Pertanyaan 8: Apakah terdapat endpoint atau fungsi pencarian yang tidak tercakup?
> **Jawaban: TIDAK ADA. Seluruh endpoint pencarian telah terpetakan secara tuntas.**
> 
> **Daftar Lengkap Cakupan:**
> - Dedicated Search API Express: `GET /api/documents/search` -> Tercakup (`searchService.searchDocuments`).
> - Catalog Filter API Express: `GET /api/documents?search=...` -> Tercakup (`searchService.searchDocuments` & fallback `findAll`).
> - Super Admin Trash API Express: `GET /api/documents/trash?search=...` -> Tercakup (`documentRepository.findTrash`).
> - FastAPI Endpoints: `POST /api/search` dan `GET /api/search` -> Tercakup (`searcher.search_documents`).
> - Dashboard Metrics API Express: `GET /api/dashboard` -> Tercakup (`dashboard.repository.js` baris 25–27 telah memiliki `AND deleted_at IS NULL`).
> - Recent Documents API Express: `findRecentDocuments` -> Tercakup (`document.repository.js` baris 437 telah memiliki `WHERE d.deleted_at IS NULL`).

---

## 5. Analisis Integrasi Express dan FastAPI

### Parameter Passing Contract
Express mengirimkan payload JSON berikut ke FastAPI `POST /api/search`:
```json
{
  "query": "karhutla",
  "module": "program",
  "section_id": 2,
  "category_id": 3,
  "year": 2026,
  "page": 1,
  "limit": 10
}
```
FastAPI menerima payload ini melalui model Pydantic `SearchRequest`.

### Temuan Lingkungan Uji Search Service:
- File `search-service/tests/test_guard.py` baris 5 dan 20 masih menetapkan:
  `REQUIRED_TEST_DB = "madani_infosphere_test"`
- File `search-service/.env.test` masih mengonfigurasi:
  `DB_NAME=madani_infosphere_test`
- File `search-service/app/config.py` baris 12 masih memiliki pengondisian:
  `if env_target == "test" or os.getenv("DB_NAME") == "madani_infosphere_test":`
- **Catatan Kritis:** Database `madani_infosphere_test` adalah database lama yang belum memiliki kolom migrasi `deleted_at` dan `deleted_by`. Agar pengujian integrasi Phase 3 dapat berjalan di lingkungan terisolasi yang valid, konfigurasi test search-service perlu diselaraskan ke `madani_infosphere_revision1_test` (sama seperti yang telah dilakukan pada Express di Phase 2.4B.1).

---

## 6. Risiko dan Dampak Perubahan

| Aspek | Tingkat Risiko | Penjelasan & Mitigasi |
| :--- | :---: | :--- |
| **Kinerja Kueri Database** | **Sangat Rendah (Positif)** | Penambahan `d.deleted_at IS NULL` memanfaatkan index komposit/independen `idx_documents_deleted_at` yang telah dibuat pada migrasi database Phase 1. Kueri akan mengabaikan baris terhapus lebih awal, menghemat I/O memori. |
| **Konsistensi Data** | **Sangat Rendah (Positif)** | Menghilangkan anomali perbedaan hasil antara FastAPI hybrid search dengan Express fallback database search. Keduanya akan kompak mengecualikan dokumen di Trash. |
| **Stabilitas Ranking** | **Nol (Aman)** | Tidak ada perubahan formula pembobotan TF-IDF maupun normalisasi Cosine. Skor dokumen aktif tetap deterministik dan identik. |
| **Kompatibilitas Backward** | **Nol (Aman)** | Format response JSON FastAPI `{"data": {"items": [...], "pagination": {...}}}` tidak berubah sama sekali. Express dan frontend tidak memerlukan perubahan kontrak payload. |
| **Lingkungan Uji Search Service** | **Sedang** | Test suite search service memerlukan adaptasi database uji ke `madani_infosphere_revision1_test` agar tidak menabrak Safety Guard PyMySQL saat pengujian mutasi dijalankan. |

---

## 7. Rekomendasi Implementasi (Rencana Phase 3.1)

Perubahan yang direkomendasikan pada Phase 3.1 adalah **perubahan terisolasi, non-invasif, dan berisiko sangat rendah**:

### Perubahan Kode Inti: `search-service/app/searcher.py`
1. **Langkah 1 (Baris 121):**
   Ubah inisialisasi klausa filter dasar:
   ```python
   # Sebelum:
   filters = []
   filter_params = []

   # Sesudah (Menjamin dokumen di Trash tidak pernah menjadi kandidat):
   filters = ["d.deleted_at IS NULL"]
   filter_params = []
   ```
2. **Langkah 2 (Baris 214):**
   Tambahkan safeguard defensif pada `docs_fetch_query`:
   ```sql
   WHERE d.document_id IN ({doc_placeholders}) AND d.deleted_at IS NULL
   ```

### Perubahan Konfigurasi Pengujian Search Service:
1. Perbarui `search-service/tests/test_guard.py` agar mengizinkan `madani_infosphere_revision1_test` dan melarang database produksi `madani_infosphere`.
2. Perbarui `search-service/.env.test` agar mengarah ke `madani_infosphere_revision1_test`.
3. Perbarui `search-service/app/config.py` baris 12 agar mengenali `madani_infosphere_revision1_test`.

---

## 8. Skenario Uji yang Perlu Dijalankan pada Phase 3.1 & 3.2

Untuk memverifikasi kesiapan penuh Search Service, rangkaian pengujian runtime terarah berikut wajib dijalankan:

| Kode Test | Skenario Pengujian | Hasil yang Diharapkan |
| :--- | :--- | :--- |
| **TC-SRCH-01** | Pencarian teks dokumen aktif via FastAPI (`/api/search`) | Dokumen aktif ditemukan dengan skor similarity valid |
| **TC-SRCH-02** | Pencarian dokumen yang berstatus soft-deleted via FastAPI | **Dokumen di Trash TIDAK muncul dalam hasil pencarian** |
| **TC-SRCH-03** | Pencarian metadata (judul/deskripsi/tag) dokumen di Trash | **Dokumen di Trash TIDAK muncul dalam metadata candidate** |
| **TC-SRCH-04** | Pencarian setelah dokumen dipulihkan (*restore*) | **Dokumen langsung muncul kembali tanpa indexing ulang** |
| **TC-SRCH-05** | Pencarian dengan kombinasi filter modul, seksi, kategori, dan tahun | Filter dokumen terhapus tetap bekerja bersama filter metadata lain |
| **TC-SRCH-06** | Verifikasi integritas urutan ranking dokumen aktif | Urutan skor relevansi antar dokumen aktif tidak mengalami perubahan |
| **TC-SRCH-07** | Verifikasi Express fallback search saat FastAPI dimatikan | Fallback Express tetap mengecualikan dokumen di Trash |
| **TC-SRCH-08** | Verifikasi bahwa baris `document_index` dokumen di Trash tidak terhapus | Baris index tetap utuh di database (Keputusan D-06) |

---

## 9. Kesimpulan Kesiapan (Readiness Conclusion)

1. **Status Kesiapan:** **READY FOR PHASE 3.1 IMPLEMENTATION.**
2. **Arsitektur:** Sangat bersih, modular, dan terstruktur. Penyaringan soft delete dapat diselesaikan hanya dengan penambahan filter `d.deleted_at IS NULL` pada modul `searcher.py`.
3. **Keputusan D-06 Terbukti Unggul:** Pemeliharaan baris `document_index` pada Phase 2 memungkinkan integrasi pencarian ini bersifat *zero-overhead* saat restore—dokumen yang dipulihkan dapat langsung ditemukan kembali oleh pengguna seketika itu juga.

---

## 10. Status Kondisi Berhenti (Stop Condition)

Sesuai instruksi dan batasan tugas:
- Audit ini bersifat **READ-ONLY**.
- Tidak ada modifikasi kode pada `search-service/` maupun `backend/`.
- Tidak ada perubahan skema database maupun data pada `madani_infosphere`.
- Tidak ada operasi `git add`, `commit`, atau `push`.
- Pekerjaan dihentikan pada fase pelaporan audit untuk menunggu persetujuan user sebelum melangkah ke **Phase 3.1 (Search Service Filter Implementation)**.

