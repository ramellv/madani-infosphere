# REVISION 1 — PHASE 3.3: BACKEND–SEARCH SERVICE INTEGRATION VERIFICATION REPORT
## LAPORAN VERIFIKASI INTEGRASI RUNTIME BACKEND EXPRESS, FASTAPI SEARCH SERVICE, DAN SQL FALLBACK

**Tanggal:** 31 Oktober 2026  
**Pelaksana:** Antigravity AI  
**Repository:** `D:\Kuliah Rama\Skripsi\madani-infosphere`  
**Git Branch:** `feat/modul-10-auto-description`  
**Target Database Pengujian:** `madani_infosphere_revision1_test`  
**Target Uploads Pengujian:** `backend/uploads_test`  
**Status Keseluruhan:** **ALL PASS (6/6 Integration Test Cases — 100%)**  
**Database Operasional (`madani_infosphere`):** **100% UNTOUCHED (Terverifikasi Aman)**  

---

## 1. Ringkasan Eksekutif

Pada Phase 3.3, telah dilakukan pengujian integrasi runtime (*runtime integration testing*) end-to-end antara **Express.js backend** dan **FastAPI Search Service**, serta verifikasi ketahanan mekanisme *fallback search* berbasis SQL metadata.

Seluruh pengujian dijalankan pada lingkungan terisolasi dengan hasil sebagai berikut:
1. **Integrasi Express ke FastAPI Bekerja Sempurna (TC-INT-01):** Permintaan pencarian dari klien HTTP Express secara transparan diteruskan ke endpoint POST `/api/search` FastAPI dan mengembalikan hasil pencarian yang sesuai kontrak respon API.
2. **Eksklusi Dokumen Terhapus pada Integrasi Express (TC-INT-02):** Dokumen yang di-soft delete melalui endpoint Express (`DELETE /api/documents/:id`) secara seketika tidak muncul pada pencarian Express karena difilter oleh FastAPI. Baris `document_index` (424 baris), relasi tag (2), dan berkas fisik tetap terjaga 100%.
3. **Visibilitas Pemulihan Instan via Express (TC-INT-03):** Dokumen yang dipulihkan melalui endpoint Express (`POST /api/documents/:id/restore`) langsung muncul kembali pada pencarian tanpa re-indexing dengan skor kemiripan yang konsisten (`0.2646`).
4. **Resiliensi & Fallback SQL Aman (TC-INT-04):** Ketika Search Service FastAPI tidak dapat dijangkau (*unreachable*), backend Express menangani kegagalan jaringan secara anggun (*graceful fallback*) beralih ke pencarian SQL `documentRepository.findAll`. Fallback SQL terbukti mutlak mengecualikan dokumen Trash (`deleted_at IS NULL`). Ketika FastAPI pulih, sistem kembali menggunakan layanan pencarian hybrid tanpa restart server.
5. **Penanganan Respon Kosong Terstandarisasi (TC-INT-05):** Kueri tanpa kecocokan mengembalikan status `200 OK` dengan `data.items = []` dan `total_items = 0` tanpa menimbulkan *server error*.
6. **Kompatibilitas Filter & Paginasi (TC-INT-06):** Filter modul (`program`, `knowledge_center`) dan paginasi multi-halaman bekerja dengan *zero overlap*, jumlah item konsisten, dan dokumen Trash tetap tidak pernah masuk dalam paginasi.

---

## 2. Diagram Alur Integrasi & Mekanisme Failover

```
[ Frontend / Klien HTTP ]
            │
            ▼
[ Express Endpoint: GET /api/documents/search ]
            │
            ├─► Middleware authenticate (Verifikasi JWT & Session `sid`)
            ├─► Middleware requireRole (Super Admin, Admin, Staff)
            │
            ▼
[ Controller: documentController.searchDocuments ]
            │
            ▼
[ Service: documentService.searchDocuments ]
            │
            ▼
[ Client: searchService.searchDocuments ]
            │
            ├───────────────────────────────────────────┐
            │ [Primary: FastAPI Aktif]                  │ [Failover: FastAPI Offline/Error]
            ▼                                           ▼
[ HTTP POST: env.searchServiceUrl/api/search ]     [ Fallback: documentRepository.findAll ]
            │                                           │
            ▼                                           ▼
[ FastAPI App: main.py -> searcher.py ]            [ MySQL2 Direct Query ]
 (Candidate Discovery: WHERE d.deleted_at IS NULL)  (WHERE d.deleted_at IS NULL
                                                     AND (d.title LIKE ? OR d.description LIKE ?))
            │                                           │
            ▼                                           ▼
[ FastAPI Response: { data: { items, ... } } ]      [ SQL ResultSet ]
            │                                           │
            └───────────────────────────────────────────┘
            │
            ▼
[ Express Response: 200 OK { data: { items, pagination } } ]
            │
            ▼
[ Frontend / Klien HTTP ]
```

---

## 3. Matriks Hasil Pengujian Runtime (TC-INT-01 s.d. TC-INT-06)

| ID Test Case | Skenario Pengujian | Status | Ekspektasi | Hasil Aktual & Bukti Empiris |
| :---: | :--- | :---: | :--- | :--- |
| **TC-INT-01** | Express Search via FastAPI | **PASS** | Express berhasil memanggil FastAPI; response 200 OK dengan dokumen aktif (Doc 238); skor > 0; struktur API valid. | **Berhasil.** Status HTTP: `200`. Dokumen ditemukan: `true`. Similarity score: `0.2646`. Match type: `both`. Total items: `1`. |
| **TC-INT-02** | Soft Delete Visibility via Express | **PASS** | Dokumen 238 di-soft delete via Express; dikeluarkan dari pencarian Express; indeks (424), tags (2), dan berkas fisik tetap utuh. | **Tereksekusi.** `DELETE /api/documents/238` sukses (`200`). Kueri pencarian mengembalikan `items: []` (`0 item`). Indeks tetap `424`, tag tetap `2`, SHA-256 berkas 100% identik. |
| **TC-INT-03** | Restore Visibility via Express | **PASS** | Dokumen 238 di-restore via Express; langsung muncul kembali di pencarian Express tanpa re-index; skor kemiripan konsisten. | **Pulih.** `POST /api/documents/238/restore` sukses (`200`). Dokumen 238 langsung ditemukan kembali dengan skor `0.2646` (identik dengan skor sebelum delete). |
| **TC-INT-04** | FastAPI Unavailable / Fallback | **PASS** | Saat FastAPI tidak dapat dijangkau, Express beralih ke SQL fallback; dokumen aktif ditemukan; dokumen Trash tetap dieksklusi; FastAPI dapat dipulihkan. | **Tangguh.** Kegagalan koneksi FastAPI ditangani tanpa crash (`200 OK`). SQL fallback menemukan Doc 238 via judul. Saat Doc 238 di-soft delete, fallback mengembalikan 0 hasil. Saat FastAPI pulih, pencarian hybrid kembali aktif. |
| **TC-INT-05** | Empty Search Result | **PASS** | Pencarian kueri tanpa kecocokan mengembalikan 200 OK dengan array kosong dan `total_items = 0` tanpa kesalahan server. | **Sesuai Kontrak.** Status: `200 OK`. `data.items = []`, `data.pagination.total_items = 0`. Tidak ada eksepsi server. |
| **TC-INT-06** | Filter and Pagination Compatibility | **PASS** | Filter modul dipatuhi; paginasi tidak ada tumpang tindih; dokumen Trash dieksklusikan dari paginasi. | **Konsisten.** `module=program` hanya mengembalikan Doc 156; `module=knowledge_center` hanya mengembalikan Doc 298. Halaman 1 & 2 memiliki *zero overlap*. Saat Doc 298 di-soft delete, total_items turun dari 2 menjadi 1. |

---

## 4. Rincian Teknis & Bukti Respon Tiap Test Case

### A. TC-INT-01 — Express Search via FastAPI
- **Endpoint Express:** `GET /api/documents/search?q=komoditas`
- **Autentikasi:** Staff User (`user_id = 12, role_id = 2`) via Bearer Token.
- **Port Komunikasi Internal:** Express -> `http://127.0.0.1:8008/api/search` (FastAPI).
- **Respon Express:**
  ```json
  {
    "data": {
      "items": [
        {
          "document_id": 238,
          "title": "Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur pada Bencana Karhutla",
          "similarity_score": 0.2646,
          "content_score": 0.011,
          "metadata_score": 0.85,
          "match_type": "both",
          "matched_terms": ["komoditas"]
        }
      ],
      "pagination": {
        "page": 1,
        "limit": 10,
        "total": 1,
        "total_items": 1,
        "total_pages": 1
      }
    }
  }
  ```

### B. TC-INT-02 — Soft Delete Visibility via Express
- **Aksi:** `DELETE /api/documents/238` dengan Super Admin Token (`user_id = 1, role_id = 3`).
- **Respon Delete:** Status 200 OK, `{"data": {"document_id": 238, "message": "Dokumen berhasil dipindahkan ke tempat sampah."}}`.
- **Pengujian Pencarian:** `GET /api/documents/search?q=komoditas`
  - Respon: `{"data": {"items": [], "pagination": {"page": 1, "limit": 10, "total": 0, "total_items": 0, "total_pages": 1}}}`.
- **Integritas Database & Berkas Fisik:**
  - `document_index` count untuk Doc 238: **424 baris** (tidak dihapus, sesuai Keputusan D-06).
  - `document_tags` count untuk Doc 238: **2 relasi** (tetap utuh).
  - Berkas fisik `c9243e83-6304-4812-8ebd-34b55c6978a9.docx`: SHA-256 `17792051AD189E26...` (identik 100%).

### C. TC-INT-03 — Restore Visibility via Express
- **Aksi:** `POST /api/documents/238/restore` dengan Super Admin Token.
- **Respon Restore:** Status 200 OK, `{"data": {"document_id": 238, "restored": true, "message": "Dokumen berhasil dipulihkan dari tempat sampah."}}`.
- **Pengujian Pencarian:** `GET /api/documents/search?q=komoditas`
  - Dokumen 238 langsung ditemukan kembali.
  - Skor kemiripan: `0.2646` (100% identik dengan skor awal sebelum dihapus).
  - Waktu tunggu reindex: **0 detik** (tidak diperlukan re-indexing).

### D. TC-INT-04 — FastAPI Unavailable / Fallback
- **Simulasi:** Mengarahkan konfigurasi `env.searchServiceUrl` ke port yang tidak aktif (`http://127.0.0.1:59999`).
- **Perilaku Express:**
  - `fetch` melempar `ECONNREFUSED`.
  - Service mencatat log peringatan: `[SEARCH_SERVICE] Failed to communicate with search service: fetch failed`.
  - Secara otomatis memanggil `documentRepository.findAll(...)`.
- **Hasil Pencarian Fallback (Aktif):**
  - Kueri: `GET /api/documents/search?q=Ringkasan`.
  - Respon: Status 200 OK, Dokumen 238 ditemukan via pencarian judul SQL LIKE.
- **Eksklusi Soft Delete pada Fallback:**
  - Dokumen 238 di-soft delete sementara (`deleted_at IS NOT NULL`).
  - Kueri: `GET /api/documents/search?q=Ringkasan`.
  - Respon: Status 200 OK, `items: []` (Dokumen 238 **TIDAK MUNCUL** karena filter `d.deleted_at IS NULL` aktif pada klausa WHERE).
- **Pemulihan Layanan:**
  - `env.searchServiceUrl` dikembalikan ke URL FastAPI yang aktif.
  - Kueri berikutnya langsung diproses kembali oleh FastAPI tanpa perlu restart server.

### E. TC-INT-05 — Empty Search Result
- **Kueri:** `GET /api/documents/search?q=xyznonexistentterm987654321`.
- **Respon:** Status 200 OK.
  ```json
  {
    "data": {
      "items": [],
      "pagination": {
        "page": 1,
        "limit": 10,
        "total": 0,
        "total_items": 0,
        "total_pages": 1
      }
    }
  }
  ```

### F. TC-INT-06 — Filter and Pagination Compatibility
- **Filter Modul:**
  - `q=gambut&module=program` -> hanya mengembalikan Dokumen 156 (modul program).
  - `q=gambut&module=knowledge_center` -> hanya mengembalikan Dokumen 298 (modul knowledge_center).
- **Paginasi:**
  - Kueri `q=gambut&page=1&limit=1` -> mengembalikan Dokumen 298 (`total_items = 2`).
  - Kueri `q=gambut&page=2&limit=1` -> mengembalikan Dokumen 156 (`total_items = 2`).
  - Irisan id (*overlap*): `[]` (kosong, tidak ada duplikasi).
- **Eksklusi Soft Delete pada Paginasi:**
  - Ketika Dokumen 298 di-soft delete, `total_items` pada respons paginasi turun menjadi 1, dan Dokumen 298 tidak muncul di halaman manapun.

---

## 5. Kondisi Database & Berkas Sebelum dan Sesudah Pengujian

| Komponen Data / Berkas | Kondisi Baseline (Sebelum) | Kondisi Pasca-Pengujian (Sesudah) | Status Integritas |
| :--- | :--- | :--- | :---: |
| **Total Dokumen (Test DB)** | 5 | 5 | **UTUH (100%)** |
| **Dokumen Aktif (Test DB)** | 5 (`deleted_at IS NULL`) | 5 (`deleted_at IS NULL`) | **UTUH (100%)** |
| **Dokumen Trash (Test DB)** | 0 | 0 (tidak ada yang tertinggal) | **BERSIH** |
| **Total `document_index` (Test DB)** | 3.444 baris | 3.444 baris | **PRESERVED (D-06)** |
| **Total `document_tags` (Test DB)** | 6 relasi | 6 relasi | **UTUH (100%)** |
| **Berkas Fixture (`uploads_test`)** | 5 berkas Word/PDF valid | 5 berkas Word/PDF valid | **UTUH (100%)** |
| **Database Prod (`madani_infosphere`)** | 5 aktif, 3.444 indeks | 5 aktif, 3.444 indeks | **UNTOUCHED** |
| **Berkas Prod (`backend/uploads`)** | 5 berkas fisik | 5 berkas fisik | **UNTOUCHED** |

---

## 6. Daftar Temuan, Bug, & Inkonsistensi

### A. Perbedaan Desain (Bukan Bug, Sesuai Spesifikasi)
1. **Cakupan Pencarian Fallback SQL:**
   - Fallback SQL dirancang sebagai *failover* darurat ketika search service offline.
   - Fallback SQL hanya mencocokkan `title` dan `description` melalui operator SQL `LIKE %term%`, dan tidak mencakup *inverted index* isi dokumen maupun kecocokan tag.
   - Hal ini sesuai dengan rancangan arsitektur Module 9 dan tidak mengganggu integritas data.
2. **Ketiadaan Properti Skor pada Fallback:**
   - Objek item pada respon FastAPI menyertakan properti `similarity_score`, `content_score`, `metadata_score`, dan `match_type`.
   - Objek item pada SQL Fallback tidak memiliki properti skor tersebut (bernilai `undefined`), namun struktur data dasar dokumen (`document_id`, `title`, `description`, `file_name`, `tags`, `pagination`, dsb.) tetap 100% kompatibel.

### B. Temuan Teknis Operasional
1. **Timeout Default pada Panggilan HTTP Express (`fetch`):**
   - Saat ini `search.service.js` menggunakan `fetch(url, ...)` tanpa menyertakan `AbortSignal.timeout(...)`.
   - Jika service FastAPI mati sepenuhnya (*connection refused*), penanganan error berlangsung instan (< 10 ms).
   - Namun jika service FastAPI mengalami *deadlock* atau *hang*, Express akan menunggu hingga batas timeout soket TCP sebelum mengaktifkan fallback.
   - *Rekomendasi Perbaikan (Future Refinement):* Menambahkan timeout eksplisit misal 3.000 ms (`AbortSignal.timeout(3000)`) agar transisi ke fallback terjadi lebih cepat saat terjadi *hang*.

---

## 7. Status & Pernyataan Kepatuhan Stop Condition

> [!IMPORTANT]
> **STOP CONDITION DIPATUHI:**
> - Seluruh pengujian Phase 3.3 telah selesai dengan status **ALL PASS (6/6 Integration Tests)**.
> - Tidak ada modifikasi yang dilakukan pada kode frontend Next.js.
> - Tidak ada modifikasi yang dilakukan pada skema basis data operasional.
> - Tidak ada operasi `git add`, `git commit`, atau `git push`.
> - Layanan pengujian telah dibersihkan dan dihentikan dengan aman.
> 
> Seluruh artefak dan laporan telah didokumentasikan pada:
> 1. `docs/REVISION_1_PHASE_3_3A_INTEGRATION_AUDIT.md` (Audit Read-Only Arsitektur)
> 2. `docs/REVISION_1_PHASE_3_3_INTEGRATION_VERIFICATION_REPORT.md` (Laporan Verifikasi Integrasi Runtime)
> 
> Pekerjaan dihentikan untuk menunggu persetujuan pengguna sebelum melangkah ke fase berikutnya.

