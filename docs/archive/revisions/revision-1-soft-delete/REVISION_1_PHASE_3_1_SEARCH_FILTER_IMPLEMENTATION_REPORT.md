# REVISION 1 — PHASE 3.1: SEARCH SERVICE SOFT DELETE FILTER IMPLEMENTATION REPORT
## IMPLEMENTASI FILTER SOFT DELETE & PENYELARASAN LINGKUNGAN PENGUJIAN SEARCH SERVICE

**Tanggal:** 31 Oktober 2026  
**Pelaksana:** Antigravity AI  
**Repository:** `D:\Kuliah Rama\Skripsi\madani-infosphere`  
**Git Branch:** `feat/modul-10-auto-description`  
**Status Implementasi:** SELESAI & TERVERIFIKASI SECARA STATIS  
**Target Database Pengujian:** `madani_infosphere_revision1_test`  
**Target Uploads Pengujian:** `backend/uploads_test`  

---

## 1. File yang Diubah

Perubahan diterapkan secara terukur, minimal, dan terisolasi pada Search Service (FastAPI) dan konfigurasi pengujian:

| No | File Path | Tipe Perubahan | Deskripsi Perubahan |
| :---: | :--- | :---: | :--- |
| 1 | `search-service/app/searcher.py` | Logika Bisnis | Menginisialisasi filter dasar dengan `d.deleted_at IS NULL` dan menambahkan defensive guard pada `docs_fetch_query`. |
| 2 | `search-service/app/config.py` | Konfigurasi | Menambahkan pengenalan database uji `madani_infosphere_revision1_test` dan helper `get_upload_dir()`. |
| 3 | `search-service/.env.test` | Konfigurasi Uji | Mengubah target database uji menjadi `DB_NAME=madani_infosphere_revision1_test`. |
| 4 | `search-service/tests/test_guard.py` | Safety Guard | Memperketat safety guard: melarang `madani_infosphere`, `madani_infosphere_backup_test`, dan `madani_infosphere_test`, mewajibkan `madani_infosphere_revision1_test`, serta memvalidasi isolasi direktori upload. |
| 5 | `search-service/tests/test_safety_guard.py` | Unit Test Guard | Menambahkan unit test untuk seluruh penolakan database terlarang dan validasi database uji baru. |
| 6 | `search-service/run_tests.py` | Runner Uji | Mengarahkan `DB_NAME` runner ke `madani_infosphere_revision1_test`. |

---

## 2. Perubahan Filter yang Diterapkan

### A. Root Filter pada Candidate Discovery (`search-service/app/searcher.py`)
Pada fungsi `search_documents(...)` di Step A (baris 121–123):
```python
# SEBELUM:
filters = []
filter_params = []

# SESUDAH:
# CRITICAL (Soft Delete): Active documents only. Soft-deleted documents (deleted_at IS NOT NULL)
# must never be discovered as candidate documents in normal search.
filters = ["d.deleted_at IS NULL"]
filter_params = []
```

### B. Defensive Guard pada Candidate Metadata Fetch (`search-service/app/searcher.py`)
Pada fungsi `search_documents(...)` di Step C (baris 214–215):
```python
# SEBELUM:
WHERE d.document_id IN ({doc_placeholders})

# SESUDAH:
WHERE d.document_id IN ({doc_placeholders}) AND d.deleted_at IS NULL
```

---

## 3. Jalur Pencarian yang Terlindungi

Dengan perubahan di atas, seluruh kueri SQL penemuan kandidat dan pemuatan metadata terlindungi secara otomatis:

1. **Jalur Pencarian Konten (`content_query`):**
   ```sql
   SELECT DISTINCT di.document_id
   FROM document_index di
   JOIN documents d ON di.document_id = d.document_id
   WHERE di.term IN (%s, ...) AND d.deleted_at IS NULL [AND filter_lain...]
   ```
   *Dampak:* Dokumen yang berada di Trash (`deleted_at IS NOT NULL`) **tidak akan pernah terpilih** sebagai kandidat kecocokan konten, meskipun term query ada di `document_index`.

2. **Jalur Pencarian Metadata (`meta_sql`):**
   ```sql
   SELECT DISTINCT d.document_id
   FROM documents d
   LEFT JOIN document_tags dt ON d.document_id = dt.document_id
   LEFT JOIN tags t ON dt.tag_id = t.tag_id
   WHERE ((d.title LIKE %s OR d.description LIKE %s OR t.tag_name LIKE %s) OR ...)
     AND d.deleted_at IS NULL [AND filter_lain...]
   ```
   *Dampak:* Dokumen yang berada di Trash **tidak akan pernah terpilih** sebagai kandidat kecocokan judul, deskripsi, maupun tag.

3. **Jalur Pemuatan Metadata Kandidat (`docs_fetch_query`):**
   ```sql
   SELECT d.document_id, ...
   FROM documents d ...
   WHERE d.document_id IN (%s, ...) AND d.deleted_at IS NULL
   ```
   *Dampak:* Berfungsi sebagai baris pertahanan sekunder terhadap kondisi balapan (*race condition*) jika status dokumen berubah menjadi soft-deleted secara konkuren selama kueri berlangsung.

4. **Kombinasi Filter Multi-Dimensi Tetap Valid:**
   Filter `d.deleted_at IS NULL` bertindak sebagai predikat dasar. Ketika pengguna memfilter berdasarkan:
   - Tanpa filter tambahan: `AND d.deleted_at IS NULL`
   - Modul: `AND d.deleted_at IS NULL AND d.module = %s`
   - Seksi: `AND d.deleted_at IS NULL AND d.section_id = %s`
   - Kategori: `AND d.deleted_at IS NULL AND d.category_id = %s`
   - Tahun: `AND d.deleted_at IS NULL AND d.year = %s`
   - Kombinasi: seluruh kondisi dihubungkan dengan klausa `AND` yang sah secara sintaksis SQL.

---

## 4. Penyesuaian Test Environment & Safety Guard

Sesuai instruksi Bagian D, konfigurasi pengujian Search Service telah diselaraskan ke database pengujian Revision 1:

### A. Kebijakan Isolasi Database (`test_guard.py`):
- `REQUIRED_TEST_DB = "madani_infosphere_revision1_test"`
- `PROHIBITED_DBS = {"madani_infosphere", "madani_infosphere_backup_test", "madani_infosphere_test"}`
- **Fail-Closed Validation:**
  1. Validasi `os.getenv("DB_NAME")`: Menolak database yang masuk dalam daftar terlarang atau tidak sesuai `REQUIRED_TEST_DB`.
  2. Validasi `os.getenv("ENVIRONMENT")`: Menolak selain `"test"`.
  3. Validasi Direktori Upload: Memastikan path tidak mengarah ke `backend/uploads` produksi.
  4. Validasi Handshake Koneksi Nyata (`SELECT DATABASE() AS active_db`): Jika koneksi terhubung ke database terlarang atau bukan `madani_infosphere_revision1_test`, operasi langsung dibatalkan seketika (`RuntimeError`).

### B. Konfigurasi File Pengujian:
- `search-service/.env.test`:
  ```ini
  DB_HOST=localhost
  DB_PORT=3306
  DB_USER=root
  DB_PASSWORD=
  DB_NAME=madani_infosphere_revision1_test
  ENVIRONMENT=test
  PORT=8001
  UPLOAD_DIR=../backend/uploads_test
  ```
- `search-service/app/config.py`:
  Mengenali `madani_infosphere_revision1_test` untuk memuat `.env.test`.
- `search-service/run_tests.py`:
  Menerapkan `os.environ["DB_NAME"] = "madani_infosphere_revision1_test"`.

---

## 5. Static Verification

Pemeriksaan statis menyeluruh telah dilakukan sebelum eksekusi pengujian runtime:

1. **Kompilasi Sintaks Python (`py_compile`):**
   - `search-service/app/searcher.py` -> **LULUS (Exit code 0)**
   - `search-service/app/config.py` -> **LULUS (Exit code 0)**
   - `search-service/app/main.py` -> **LULUS (Exit code 0)**
   - `search-service/tests/test_guard.py` -> **LULUS (Exit code 0)**
   - `search-service/tests/test_safety_guard.py` -> **LULUS (Exit code 0)**
   - `search-service/run_tests.py` -> **LULUS (Exit code 0)**

2. **Pemeriksaan Import & Inisialisasi Modul:**
   - Import `search_documents`, `app`, `config`, dan `assert_test_database_isolated` berhasil tanpa kegagalan dependensi.

3. **Verifikasi Unit Test Safety Guard:**
   - Menjalankan 6 pengujian isolasi pada `tests.test_safety_guard`:
     - Penolakan database produksi `madani_infosphere`: **PASS**
     - Penolakan database backup `madani_infosphere_backup_test`: **PASS**
     - Penolakan database lama `madani_infosphere_test`: **PASS**
     - Penolakan non-test environment (`development`): **PASS**
     - Penolakan arbitrary database (`other_database`): **PASS**
     - Penerimaan database uji terisolasi `madani_infosphere_revision1_test`: **PASS**
   - Status: **6 / 6 PASS (0.135 detik)**.

4. **Verifikasi Unit Test Suite Aman (run_tests.py unit):**
   - Menjalankan 24 test unit (preprocessor, extractor, safety guard) dalam mode isolasi:
   - Status: **24 / 24 PASS (0.608 detik)**.

5. **Pemeriksaan Git Status & Diff:**
   - Hanya 5 file dalam `search-service/` dan file `.env.test` yang dimodifikasi.
   - Tidak ada perubahan pada direktori backend Express, frontend Next.js, database utama, maupun schema database.

---

## 6. Dampak terhadap Algoritma dan Ranking

1. **Algoritma TF-IDF & Cosine Similarity:**
   - **TIDAK MENGALAMI PERUBAHAN.**
   - Perhitungan bobot kueri ($w_{q} = tf_{q} \times idf_{q}$), norma kueri, dot product, dan pembagian norma Euclidean ($\frac{\vec{q} \cdot \vec{d}}{\|\vec{q}\| \times \|\vec{d}\|}$) tetap berjalan persis seperti sebelum perubahan.
2. **Formula Pembobotan Relevansi Metadata (Residual Headroom Formula):**
   - **TIDAK MENGALAMI PERUBAHAN.**
   - Formula `similarity_score = content_score + 0.30 * meta_score * (1.0 - content_score)` tetap dipertahankan.
3. **Stabilitas Ranking Dokumen Aktif:**
   - Skor Cosine Similarity dan skor metadata dokumen aktif dihitung secara mandiri terhadap isi dokumen dan kueri. Skor dokumen aktif tidak terdistorsi oleh ketiadaan dokumen terhapus di dalam kandidat.
   - Relasi peringkat (rank order) antar dokumen aktif tetap stabil dan deterministik.
4. **Format Payload Response API:**
   - Format response `{"data": {"items": [...], "pagination": {...}}}` tetap konsisten 100% dengan kontrak API yang dikonsumsi oleh Express backend dan frontend.

---

## 7. Risiko yang Masih Tersisa

| Risiko | Dampak Potensial | Mitigasi |
| :--- | :---: | :--- |
| **In-Memory Cache (jika ada worker berulang)** | Rendah | FastAPI berjalan stateless; koneksi database diperoleh secara per-request melalui context manager `get_db_cursor()`. Perubahan status di database langsung terbaca pada kueri berikutnya. |
| **Pencarian Kata Kunci Sangat Umum** | Rendah | Filter `d.deleted_at IS NULL` memanfaatkan index `idx_documents_deleted_at` pada MariaDB sehingga tidak menambah overhead pencarian. |
| **Verifikasi Runtime Terhadap Dokumen Nyata di DB** | Belum Teruji | Sesuai batas Phase 3.1, verifikasi runtime mutatif (melakukan soft delete dokumen nyata di DB lalu mencari via Search Service) ditangguhkan ke Phase 3.2. |

---

## 8. Rencana Test Cases untuk Phase 3.2 (Search Service Runtime Retesting)

Berikut adalah 8 (delapan) test case runtime yang dirancang untuk dieksekusi pada Phase 3.2:

| Kode Test | Skenario Pengujian | Target Uji | Ekspektasi Hasil |
| :--- | :--- | :--- | :--- |
| **TC-SRCH-01** | Pencarian teks konten dokumen aktif | Dokumen 238 (kata kunci "komoditas") | Dokumen 238 muncul di hasil pencarian dengan `similarity_score > 0` |
| **TC-SRCH-02** | Pencarian dokumen setelah di-soft-delete | Dokumen 238 di-soft-delete | Dokumen 238 **TIDAK MUNCUL** dalam hasil pencarian konten |
| **TC-SRCH-03** | Pencarian metadata dokumen setelah di-soft-delete | Dokumen 238 di-soft-delete (kata kunci tag "emisi") | Dokumen 238 **TIDAK MUNCUL** dalam hasil pencarian metadata |
| **TC-SRCH-04** | Pencarian setelah dokumen dipulihkan (*restore*) | Dokumen 238 dipulihkan | Dokumen 238 **LANGSUNG MUNCUL KEMBALI** tanpa reindexing |
| **TC-SRCH-05** | Pencarian dengan filter metadata kombinasi | Filter module="program", section_id=2 | Dokumen aktif sesuai kriteria muncul; dokumen di Trash tetap diabaikan |
| **TC-SRCH-06** | Konsistensi ranking antar dokumen aktif | Bandingkan ranking 2 dokumen aktif sebelum & sesudah dokumen lain dihapus | Urutan relatif dokumen aktif yang tersisa tidak berubah |
| **TC-SRCH-07** | Fallback Express saat Search Service tidak aktif | Simulasi fallback `documentRepository.findAll` | Fallback Express tetap mengecualikan dokumen di Trash |
| **TC-SRCH-08** | Verifikasi baris `document_index` di MariaDB | Pemeriksaan tabel `document_index` | 424 baris index Dokumen 238 tetap utuh selama proses (Keputusan D-06) |

---

## 9. Status Kondisi Berhenti (Stop Condition)

Sesuai instruksi Bagian H:
- Implementasi filter pada `searcher.py` telah selesai dan terverifikasi secara statis.
- Konfigurasi pengujian dan safety guard telah diselaraskan ke `madani_infosphere_revision1_test`.
- Seluruh unit test preprocessor, extractor, dan safety guard berjalan sukses (24/24 PASS).
- **Tidak ada pengujian runtime mutatif yang dijalankan pada tahap ini.**
- **Tidak ada kode frontend atau Express backend yang diubah.**
- **Tidak ada operasi `git add`, `commit`, atau `push`.**

Pekerjaan Phase 3.1 telah **SELESAI DENGAN SUKSES**. Menunggu persetujuan Anda sebelum melangkah ke **Phase 3.2 (Search Service Runtime Retesting)**.

