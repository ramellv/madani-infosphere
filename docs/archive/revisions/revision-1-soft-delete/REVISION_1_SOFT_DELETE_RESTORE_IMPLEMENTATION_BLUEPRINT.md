# TECHNICAL BLUEPRINT & IMPLEMENTATION DESIGN
## REVISI 1: SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

**Proyek:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Dokumen:** `docs/REVISION_1_SOFT_DELETE_RESTORE_IMPLEMENTATION_BLUEPRINT.md`  
**Waktu Penyusunan:** 31 Oktober 2026, 13:50 WIB  
**Status Desain:** USULAN TEKNIS (PROPOSED BLUEPRINT) — Menunggu Persetujuan Operator  
**Mode Repositori:** READ-ONLY (Tanpa mutasi kode, database, filesystem, dependensi, atau state Git)  

---

## 1. EXECUTIVE SUMMARY

Dokumen ini merupakan cetak biru implementasi teknis (*technical blueprint*) untuk merealisasikan fitur **Soft Delete & Restore Dokumen** pada Madani Infosphere. Berdasarkan hasil temuan audit mendalam pada [`docs/REVISION_1_SOFT_DELETE_RESTORE_AUDIT.md`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/REVISION_1_SOFT_DELETE_RESTORE_AUDIT.md), arsitektur penghapusan dokumen saat ini bersifat destruktif (*hard delete*), di mana penghapusan record database memicu pemusnahan fisik berkas di disk via `safeUnlink(absolutePath)` (`fs.promises.unlink`).

### Prinsip Inti Perancangan:
1. **Preservasi Fisik Berkas (Non-Destructive Storage):**  
   Saat dokumen di-soft delete, pemanggilan `safeUnlink()` **dihapus secara mutlak**. Berkas fisik pada `backend/uploads/documents/YYYY/uuid.ext` dipertahankan 100% utuh pada disk server.
2. **Preservasi Metadata dan Relasi Tag:**  
   Relasi pada tabel `document_tags` tidak dihapus saat soft delete agar saat dokumen dipulihkan (*restore*), seluruh kata kunci tag dokumen langsung aktif kembali tanpa kehilangan metadata.
3. **Penyempurnaan Desain Sinkronisasi Search Index (Koreksi terhadap Audit Awal):**  
   Untuk menghindari kerentanan transaksi terdistribusi (*distributed transaction failure*) antara basis data MariaDB dan microservice FastAPI, entri pada tabel `document_index` **tetap dipertahankan saat soft delete**. Pengecualian dokumen terhapus dari hasil pencarian dieksekusi secara instan dan tangguh melalui penambahan klausa `AND d.deleted_at IS NULL` pada seluruh kueri pencarian di FastAPI. Dengan demikian, proses restore **tidak bergantung pada keberhasilan panggilan jaringan ke FastAPI** dan dokumen langsung dapat dicari kembali seketika status `deleted_at` dikembalikan menjadi `NULL`.
4. **Verifikasi Keberadaan Berkas Fisik Pra-Restore:**  
   Sebelum transaksi pemulihan dokumen di-commit ke basis data, service backend wajib memverifikasi secara fisik bahwa berkas pada filesystem masih ada menggunakan `fs.promises.access()`. Jika berkas fisik hilang akibat anomali server, transaksi dibatalkan (*fail-closed*) dan error ramah pengguna dikembalikan.
5. **Isolasi Antarmuka Pemulihan Khusus Super Admin:**  
   Daftar dokumen terhapus dan aksi pemulihan ditempatkan pada tab baru **"Dokumen Terhapus"** di halaman [`/kelola-sistem`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx) yang secara ketat dilindungi guard Super Admin (`role_id: 3`).

---

## 2. REFERENSI TEMUAN AUDIT

Desain ini berpijak pada fakta-fakta yang terverifikasi dalam audit:
1. **Titik Kerusakan Fisik Berkas:**  
   [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L718-L722) memanggil `safeUnlink(absolutePath)` setelah `conn.commit()`.
2. **Titik Penghapusan Relasi Tag:**  
   [`backend/src/services/document.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/document.service.js#L706) memanggil `documentRepository.setTags(documentId, [], conn)`.
3. **Kueri Pencarian FastAPI Tanpa Filter Status:**  
   [`search-service/app/searcher.py`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/app/searcher.py#L147-L177) mengeksekusi `content_query`, `meta_sql`, dan `docs_fetch_query` tanpa memeriksa status penghapusan dokumen.
4. **Kueri Metrik Dashboard Tanpa Filter Status:**  
   [`backend/src/repositories/dashboard.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/dashboard.repository.js#L26-L28) menghitung dokumen aktif dengan kueri `SELECT COUNT(*) FROM documents WHERE module = '...'`.
5. **Penamaan Berkas Menggunakan UUID v4:**  
   [`backend/src/middleware/upload.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/middleware/upload.js#L48-L50) membuktikan penamaan berkas fisik di disk bersifat unik global (`crypto.randomUUID()`), sehingga penimpaan berkas (*overwrite*) saat restore memiliki risiko nol.

---

## 3. BUSINESS RULES & STATUS PERSETUJUAN

Status persetujuan aturan bisnis diperbarui berdasarkan evaluasi operator proyek:

| Kode Aturan | Judul Aturan Bisnis | Rancangan Perilaku yang Diusulkan | Status Persetujuan |
|:---:|---|---|:---:|
| **D-01** | **Hak Akses Soft Delete & Restore** | • **Soft Delete:** Diizinkan bagi **Admin (`role_id: 1`)** dan **Super Admin (`role_id: 3`)**.<br>• **Restore & View Trash:** Dibatasi eksklusif hanya untuk **Super Admin (`role_id: 3`)**.<br>• **Staff (`role_id: 2`):** Dilarang keras melakukan soft delete, melihat sampah, maupun me-restore. | **APPROVED**<br>*(Disetujui)* |
| **D-02** | **Lokasi Antarmuka Dokumen Terhapus** | Ditempatkan sebagai tab ke-4 bernama **"Dokumen Terhapus"** pada halaman `/kelola-sistem`. Tidak ditampilkan pada katalog operasional umum. | **APPROVED**<br>*(Disetujui)* |
| **D-03** | **Preservasi Relasi Tag Dokumen** | Baris relasi pada tabel `document_tags` **tetap dipertahankan** saat soft delete, dan otomatis aktif kembali saat dokumen dipulihkan. | **APPROVED**<br>*(Disetujui)* |
| **D-04** | **Proteksi Penghapusan Kategori & Tag** | Kategori dan Tag dilarang dihapus jika masih dirujuk oleh dokumen apa pun, baik dokumen aktif maupun dokumen terhapus (*fail-closed*). | **APPROVED**<br>*(Disetujui)* |
| **D-05** | **Kebijakan Retensi Berkas & Masa Tenggang (90 Hari)** | Dokumen di Trash memiliki masa retensi 90 hari kalender dan dapat dipulihkan (*Restore*) oleh Super Admin. Setelah melewati 90 hari, dokumen berstatus *eligible for permanent deletion*. Fitur eksekusi *Permanent Delete* dan *auto-purge* berada di luar lingkup Revisi 1 (dirancang terpisah di masa mendatang). Berkas fisik dan metadata tetap disimpan utuh di server. | **APPROVED**<br>*(Keputusan Final)* |
| **D-06** | **Strategi Sinkronisasi Search Index** | Entri `document_index` dipertahankan saat soft delete. Pengecualian hasil pencarian dijamin melalui filter `AND d.deleted_at IS NULL` pada kueri FastAPI. Restore mengaktifkan kembali dokumen secara instan tanpa ketergantungan jaringan. | **APPROVED**<br>*(Disetujui)* |

---

### 3.1 Detail Keputusan Final D-05: Siklus Retensi Dokumen dan Batasan Ruang Lingkup

Keputusan final untuk kebijakan retensi dokumen (**D-05**) menetapkan kerangka kerja retensi yang jelas dan terukur, dengan rincian operasional berikut:

1. **Dokumen yang Dihapus Masuk ke Trash:**
   - Dokumen yang dihapus melalui aksi soft delete tidak dihapus secara fisik atau logis dari tabel, melainkan dipindahkan ke penampungan Trash dengan menandai `deleted_at = UTC_TIMESTAMP()` dan `deleted_by = user_id`.
2. **Masa Retensi 90 Hari (Retention Period):**
   - Dokumen di dalam Trash memiliki masa retensi selama **90 hari kalender** terhitung sejak timestamp `deleted_at`.
   - Selama masa retensi ini, Super Admin memiliki wewenang penuh untuk melakukan pemulihan (*Restore*) dokumen kapan saja kembali ke modul asal.
3. **Kelayakan untuk Hapus Permanen (Eligibility for Permanent Deletion):**
   - Setelah melewati 90 hari (`CURRENT_TIMESTAMP - deleted_at > 90 hari`), dokumen memperoleh status kelayakan administratif **Eligible for Permanent Deletion**.
   - Status kelayakan ini semata-mata merupakan penanda kebijakan retensi yayasan.
4. **Pelaksanaan Hapus Permanen di Luar Lingkup Revisi 1 (Permanent Delete Out of Scope):**
   - Fitur eksekusi *Permanent Delete* (pemusnahan berkas fisik dan penghapusan baris data secara permanen) **TIDAK TERMASUK** dalam ruang lingkup Revisi 1.
   - **TIDAK ADA** mekanisme penghapusan otomatis (*auto-purge*) atau background scheduler/cron job pada Revisi 1.
   - Mekanisme dan alur interaksi *Permanent Delete* akan dirancang serta diimplementasikan secara tersendiri pada revisi mendatang.
5. **Preservasi Fisik & Metadata Tanpa Klaim Penghapusan Palsu:**
   - Selama fitur *Permanent Delete* belum tersedia pada sistem, seluruh berkas fisik pada `backend/uploads/documents/` dan metadata pada database **TETAP DIPERTAHANKAN UTUH**.
   - Antarmuka pengguna maupun dokumentasi sistem **DILARANG MENGKLAIM** atau mengindikasikan bahwa dokumen akan otomatis lenyap/terhapus dari server setelah 90 hari.
6. **Pembedaan Tegas Antara Tiga Konsep Retensi:**

| Dimensi | Masa Retensi (*Retention Window*) | Kelayakan Hapus Permanen (*Eligibility*) | Pelaksanaan Hapus Permanen (*Execution*) |
|---|---|---|---|
| **Rentang Waktu** | Hari 0 s/d Hari 90 sejak `deleted_at` | Hari > 90 sejak `deleted_at` | Tergantung aksi eksekusi di revisi masa depan |
| **Aksi Super Admin** | Pemulihan (*Restore*) diizinkan penuh | Pemulihan (*Restore*) tetap dimungkinkan secara teknis | Aksi pemusnahan permanen berkas fisik & data |
| **Status di Revisi 1** | **TERSEDIA & AKTIF** | **DIPERHITUNGKAN SECARA LOGIKA** | **OUT OF SCOPE (TIDAK ADA DI REVISI 1)** |
| **Status Berkas Fisik** | Utuh di disk server | Utuh di disk server | Dihapus dari disk server (*hanya di masa depan*) |

7. **Dampak Arsitektur & Jaminan Tanpa Overhead:**
   - **Tanpa Kolom Baru:** Kolom `deleted_at DATETIME NULL` yang sudah dirancang pada migrasi basis data sudah mencukupi sebagai acuan perhitungan waktu (`DATEDIFF(NOW(), deleted_at) > 90`). Tidak diperlukan kolom tambahan (seperti `retention_until` atau `is_eligible_purge`).
   - **Tanpa Daemon/Scheduler:** Tidak memerlukan penambahan cron job, `node-cron`, atau background worker.
   - **Tanpa Endpoint Purge:** Tidak ada rute API `DELETE /api/documents/:id/permanent` pada Revisi 1.
   - **Tanpa Penghapusan Berkas Otomatis:** Tidak ada pemanggilan fungsi `safeUnlink` atau `fs.promises.unlink` apa pun.

---

## 4. DATABASE DESIGN (BAGIAN 4.A)

### 4.1 Evaluasi Rancangan Skema
Perubahan skema dirancang seringan mungkin (*lightweight*) dengan memanfaatkan kemampuan native MariaDB/MySQL:
1. **`deleted_at DATETIME NULL DEFAULT NULL`:**
   - **Tipe Data:** `DATETIME` kompatibel penuh dengan standar ISO 8601 UTC yang digunakan backend (`new Date().toISOString()`).
   - **Aturan NULL:** Bernilai `NULL` untuk seluruh dokumen aktif. Berisi tanggal dan jam UTC saat dokumen di-soft delete.
   - **Konsistensi UTC:** Backend Express menggunakan `new Date()` yang dikonversi ke UTC timestamp (`UTC_TIMESTAMP()` pada MariaDB), memastikan konsistensi lintas zona waktu.
2. **`deleted_by INT(11) NULL DEFAULT NULL`:**
   - **Tipe Data:** `INT(11)` menyelaraskan tipe data primary key `users.user_id`.
   - **Foreign Key:** `CONSTRAINT fk_documents_deleted_by FOREIGN KEY (deleted_by) REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE`.
   - **Dampak Terhadap Penghapusan User:** Penggunaan `ON DELETE SET NULL` menjamin bahwa jika akun admin/pengguna yang menghapus dokumen di kemudian hari dihapus dari sistem, catatan waktu penghapusan dokumen (`deleted_at`) **tidak hilang dan dokumen tidak ikut terhapus permanen**.
3. **`INDEX idx_documents_deleted_at (deleted_at)`:**
   - Indeks B-Tree tunggal pada kolom `deleted_at`.
   - Mengoptimalkan filter `WHERE deleted_at IS NULL` pada seluruh query katalog aktif dan `WHERE deleted_at IS NOT NULL` pada query tempat sampah Super Admin, mencegah *full table scan*.

### 4.2 Rancangan SQL Konseptual (Migration UP & DOWN)

> [!NOTE]
> Script di bawah ini adalah spesifikasi desain konseptual. **Tidak dijalankan pada database aktual selama fase audit.**

#### Migration UP (`backend/migrations/20261101_001_add_soft_delete_to_documents.sql`):
```sql
-- Migration UP: Menambahkan dukungan Soft Delete pada tabel documents
ALTER TABLE documents
  ADD COLUMN deleted_at DATETIME NULL DEFAULT NULL AFTER updated_at,
  ADD COLUMN deleted_by INT(11) NULL DEFAULT NULL AFTER deleted_at,
  ADD CONSTRAINT fk_documents_deleted_by 
    FOREIGN KEY (deleted_by) REFERENCES users(user_id) 
    ON DELETE SET NULL 
    ON UPDATE CASCADE,
  ADD INDEX idx_documents_deleted_at (deleted_at);
```

#### Migration DOWN (Rollback Script):
```sql
-- Migration DOWN: Membatalkan dukungan Soft Delete
ALTER TABLE documents
  DROP FOREIGN KEY fk_documents_deleted_by,
  DROP INDEX idx_documents_deleted_at,
  DROP COLUMN deleted_by,
  DROP COLUMN deleted_at;
```

---

## 5. BACKEND ARCHITECTURE CHANGES (BAGIAN 4.B)

### 5.1 Pemetaan Rute dan Otorisasi API

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                               BACKEND API ROUTING SPECIFICATION                        │
├──────────────────────────┬────────┬───────────────────────────┬────────────────────────┤
│ Rute Endpoint            │ Method │ Hak Akses (Guard)         │ Tujuan & Handler       │
├──────────────────────────┼────────┼───────────────────────────┼────────────────────────┤
│ `/api/documents/:id`     │ DELETE │ Admin & Super Admin       │ Soft delete dokumen    │
│ `/api/documents/trash`   │ GET    │ Khusus Super Admin        │ Daftar dokumen sampah  │
│ `/api/documents/:id/rst` │ POST   │ Khusus Super Admin        │ Memulihkan dokumen     │
│ `/api/documents`         │ GET    │ Semua Terautentikasi      │ Katalog aktif saja     │
│ `/api/documents/:id`     │ GET    │ Semua Terautentikasi      │ Detail dokumen aktif   │
│ `/api/documents/:id/dl`  │ GET    │ Semua Terautentikasi      │ Unduh berkas aktif     │
└──────────────────────────┴────────┴───────────────────────────┴────────────────────────┘
```

### 5.2 Perubahan Logika Service (`document.service.js`)

#### 1. Modifikasi `deleteDocument({ documentId, user })`:
- **Validasi Hak Akses:** Wajib Admin atau Super Admin (`isAdminEquivalentRole(user.role_id)`).
- **Kueri Penguncian:** Membaca dokumen dengan `SELECT * FROM documents WHERE document_id = ? FOR UPDATE`.
- **Validasi Keberadaan:** Jika dokumen tidak ada atau sudah terhapus (`doc.deleted_at !== null`), lemparkan `404 NOT_FOUND`.
- **Eksekusi Basis Data:**  
  Jalankan pembaruan status:  
  `UPDATE documents SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? WHERE document_id = ?`
- **PENGHAPUSAN KODE DESTRUKTIF:**  
  - Hapus pemanggilan `documentRepository.setTags(documentId, [], conn)` $\rightarrow$ Relasi tag tetap utuh.
  - Hapus pemanggilan `safeUnlink(absolutePath)` $\rightarrow$ Berkas fisik tetap utuh di disk.
- **Pemberitahuan Search Service:**  
  Tidak perlu menghapus entri indeks (mengikuti aturan D-06), atau secara opsional memanggil endpoint penandaan nonaktif.

#### 2. Implementasi Baru `restoreDocument({ documentId, user })`:
- **Validasi Hak Akses:** Wajib Super Admin (`assertSuperAdminActor(user)`).
- **Penguncian Baris:**  
  `SELECT * FROM documents WHERE document_id = ? FOR UPDATE`
- **Validasi Status:**  
  - Jika dokumen tidak ditemukan $\rightarrow$ `404 NOT_FOUND`.
  - Jika `doc.deleted_at === null` (dokumen sudah aktif) $\rightarrow$ Tolak dengan `400 VALIDATION_ERROR` (*"Dokumen ini sudah dalam kondisi aktif."*).
- **Validasi Integritas Berkas Fisik:**  
  ```javascript
  const uploadRoot = path.resolve(env.upload.dir);
  const absolutePath = path.resolve(uploadRoot, doc.file_path);
  try {
    await fs.promises.access(absolutePath, fs.constants.R_OK);
  } catch (_err) {
    throw new AppError(
      'CONFLICT',
      409,
      'Berkas fisik dokumen tidak ditemukan di server. Pemulihan dibatalkan demi menjaga integritas sistem.'
    );
  }
  ```
- **Validasi Kategori & Seksi Terkait:**  
  Pastikan `category_id` dan `section_id` milik dokumen masih terdaftar aktif di database.
- **Eksekusi Pemulihan Transaksional:**  
  `UPDATE documents SET deleted_at = NULL, deleted_by = NULL WHERE document_id = ?`
- **Hasil:** Mengembalikan status sukses 200 OK beserta payload metadata dokumen.

#### 3. Implementasi Baru `getTrashDocuments({ page, limit, search })`:
- **Validasi Hak Akses:** Wajib Super Admin.
- **Pemanggilan Repository:** Memanggil `documentRepository.findTrash({ page, limit, search })`.
- **Struktur Respons:** Format standar `{ data: { items: [...], pagination: {...} } }`.

#### 4. Penguatan Endpoint `getDocumentById` dan `getDocumentForDownload`:
- Pada method `getDocumentById(id)`: Tambahkan pengecekan jika `doc.deleted_at !== null`, lemparkan `404 NOT_FOUND`.
- Pada method `getDocumentForDownload(id)`: Tambahkan pengecekan jika `doc.deleted_at !== null`, lemparkan `404 NOT_FOUND`.

### 5.3 Perubahan Logika Repository SQL

1. **`documentRepository.findAll(filters)`:**
   Menambahkan `conditions.push('d.deleted_at IS NULL')` secara default pada kueri hitung (*count*) dan kueri data.
2. **`documentRepository.findRecentDocuments(options)`:**
   Menambahkan klausul `WHERE d.deleted_at IS NULL` sebelum pengurutan `ORDER BY d.created_at DESC`.
3. **`documentRepository.findTrash({ page, limit, search })` (Method Baru):**
   ```sql
   SELECT d.document_id, d.title, d.file_name, d.file_size, d.file_type, d.module,
          d.created_at, d.deleted_at, d.deleted_by,
          s.section_name, c.category_name,
          u_up.full_name AS uploader_name,
          u_del.full_name AS deleter_name
   FROM documents d
   JOIN sections s ON d.section_id = s.section_id
   JOIN categories c ON d.category_id = c.category_id
   JOIN users u_up ON d.user_id = u_up.user_id
   LEFT JOIN users u_del ON d.deleted_by = u_del.user_id
   WHERE d.deleted_at IS NOT NULL
     AND (d.title LIKE ? OR d.description LIKE ? OR d.file_name LIKE ?)
   ORDER BY d.deleted_at DESC
   LIMIT ? OFFSET ?;
   ```
4. **`dashboardRepository.getStats()`:**
   Menambahkan `AND deleted_at IS NULL` pada ketiga query hitung dokumen:
   ```sql
   pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'program' AND deleted_at IS NULL"),
   pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'knowledge_center' AND deleted_at IS NULL"),
   pool.query("SELECT COUNT(*) AS total FROM documents WHERE module = 'sop' AND deleted_at IS NULL")
   ```
5. **`categoryRepository.findAll()` & `findById()`:**
   Mengubah join menjadi:
   `LEFT JOIN documents d ON c.category_id = d.category_id AND d.deleted_at IS NULL`
6. **`userRepository.findAllWithCounts()` & `findByIdWithDetails()`:**
   Mengubah join menjadi:
   `LEFT JOIN documents doc ON u.user_id = doc.user_id AND doc.deleted_at IS NULL`

---

## 6. SEARCH SERVICE DESIGN (BAGIAN 4.C)

### 6.1 Evaluasi Kritis Aturan D-06: Retensi Indeks vs Filter Kueri
Pada audit awal, direkomendasikan untuk menghapus indeks di FastAPI saat soft delete dan membuat ulang (*reindex*) saat restore. Namun, setelah menganalisis arsitektur internal FastAPI, pendekatan tersebut memiliki risiko keandalan (*resilience issue*):
- Jika FastAPI sedang offline saat admin melakukan soft delete, operasi penghapusan dokumen di Express akan gagal atau indeks menjadi tidak sinkron.
- Saat proses restore, ekstraksi teks ulang dokumen berukuran 20 MB via PyMuPDF membutuhkan waktu 2–5 detik. Hal ini membuat request HTTP restore terasa lambat (*blocking*).

### 6.2 Keputusan Desain Final Search Service:
**Mempertahankan entri `document_index` dan menerapkan Query-Time Filtering pada FastAPI:**
1. **Tidak Ada Operasi Hapus Indeks saat Soft Delete:**  
   Backend Express tidak perlu melakukan pemanggilan jaringan `DELETE /api/index/{id}` ke FastAPI saat dokumen di-soft delete. Ini menjamin proses soft delete di Express berjalan instan ($<50$ ms) dan 100% independen dari status layanan FastAPI.
2. **Penyaringan Instan pada Kueri Pencarian (`search-service/app/searcher.py`):**  
   Menambahkan filter `AND d.deleted_at IS NULL` pada:
   - **Content Discovery Query (Baris 150):**  
     `WHERE di.term IN (...) AND d.deleted_at IS NULL ${filter_sql}`
   - **Metadata Discovery Query (Baris 176):**  
     `WHERE ({meta_or_clause}) AND d.deleted_at IS NULL ${filter_sql}`
   - **Candidate Fetch Query (Baris 214):**  
     `WHERE d.document_id IN (...) AND d.deleted_at IS NULL`
3. **Penyaringan pada Perhitungan Bobot Korpus (`search-service/app/indexer.py`):**  
   - Pada baris 26: `SELECT COUNT(DISTINCT document_id) FROM documents WHERE index_status = 'indexed' AND deleted_at IS NULL AND document_id != %s`
   - Pada penghitungan Document Frequency (DF): Menghubungkan ke `documents` untuk hanya menghitung dokumen yang `deleted_at IS NULL`.
4. **Penyaringan pada Reindex Korpus (`search-service/app/pipeline.py`):**  
   Pada baris 251: `SELECT document_id, module FROM documents WHERE deleted_at IS NULL ORDER BY document_id ASC`. Dokumen sampah tidak akan diproses saat proses reindex korpus dijalankan.
5. **Pemulihan Instan (Instant Reactivation upon Restore):**  
   Saat Super Admin me-restore dokumen (mengubah `deleted_at` menjadi `NULL`), dokumen tersebut **seketika langsung dapat ditemukan kembali oleh mesin pencari** tanpa memerlukan re-ekstraksi teks atau beban komputasi tambahan pada microservice Python.

---

## 7. FRONTEND DESIGN (BAGIAN 4.D)

### 7.1 Penyesuaian Dialog Konfirmasi Hapus Dokumen
Pada halaman detail dokumen:
- [`frontend/app/program/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/program/dokumen/[id]/page.tsx#L580-L586)
- [`frontend/app/knowledge-center/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/knowledge-center/dokumen/[id]/page.tsx#L600-L606)
- [`frontend/app/sop/dokumen/[id]/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/sop/dokumen/[id]/page.tsx#L630-L636)

**Perubahan Teks Dialog Konfirmasi:**
- *Teks Lama:*  
  `"Apakah Anda yakin ingin menghapus dokumen '...'? Berkas dokumen dan seluruh informasi terkait akan dihapus secara permanen dari sistem."`
- *Teks Baru (Sesuai Soft Delete):*  
  `"Apakah Anda yakin ingin menghapus dokumen '...'? Dokumen akan dipindahkan ke Tempat Sampah dan tidak lagi muncul di katalog maupun pencarian. Dokumen ini dapat dipulihkan sewaktu-waktu oleh Super Admin."`
- *Label Tombol Konfirmasi:* `"Ya, Pindahkan ke Sampah"` (Warna: Danger Red).

---

### 7.2 Tab Baru "Dokumen Terhapus" pada Kelola Sistem (`/kelola-sistem`)

Halaman [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx) akan diperluas dengan menambahkan tab ke-4:

```
┌────────────────────────────────────────────────────────────────────────┐
│ KELOLA SISTEM (Khusus Super Admin)                                     │
├───────────────────┬──────────────┬─────────────────┬───────────────────┤
│ Kategori Dokumen  │ Tag Dokumen  │ Manajemen Akun  │ Dokumen Terhapus* │
└───────────────────┴──────────────┴─────────────────┴───────────────────┘
```

#### Komponen dan Informasi yang Ditampilkan:
1. **Bilah Pencarian Khusus Sampah:** Input teks untuk memfilter judul atau nama berkas dokumen terhapus.
2. **Tabel Data Dokumen Terhapus:**
   - **Judul Dokumen:** Menampilkan judul lengkap dan nama berkas asli (badge format `.pdf`, `.docx`, dll).
   - **Modul & Seksi:** Badge modul (Program, SOP, Knowledge Center) dan nama seksi asalnya.
   - **Kategori:** Nama kategori dokumen.
   - **Waktu Dihapus:** Tanggal dan jam penghapusan dalam format bahasa Indonesia (`d MMMM yyyy, HH:mm WIB`).
   - **Dihapus Oleh:** Nama lengkap dan role aktor yang melakukan penghapusan.
   - **Aksi:** Tombol primer berwarna hijau/brand brown: **"Pulihkan"** (*Restore*).
3. **Empty State:**  
   Menampilkan ilustrasi tempat sampah bersih dengan pesan: *"Tidak ada dokumen di tempat sampah. Seluruh dokumen berada dalam kondisi aktif."*
4. **Modal Konfirmasi Pemulihan (`ConfirmDialog`):**  
   - Judul: *"Pulihkan Dokumen"*
   - Deskripsi: *"Apakah Anda yakin ingin memulihkan dokumen '[Judul Dokumen]'? Dokumen akan dikembalikan ke katalog aktif [Modul] dan dapat diakses kembali oleh pengguna."*
   - Tombol: `"Ya, Pulihkan Dokumen"` (Varian: Primary Green/Brown).
5. **Loading & Error Handling:**  
   - Spinner pemuatan saat mengambil data.
   - Inline alert merah jika proses pemulihan gagal (misalnya karena berkas fisik hilang di server).

---

## 8. TRANSACTION & DATA INTEGRITY (BAGIAN 4.E)

### 8.1 Matriks Penanganan Risiko Integritas & Konkurensi

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                           CONCURRENCY & INTEGRITY SAFEGUARDS                           │
├────────────────────────┬───────────────────────────┬───────────────────────────────────┤
│ Skenario Risiko        │ Potensi Masalah           │ Solusi & Mekanisme Pengamanan     │
├────────────────────────┼───────────────────────────┼───────────────────────────────────┤
│ **Double Delete**      │ Dua Admin mengklik hapus  │ Kueri `SELECT ... FOR UPDATE`.    │
│                        │ pada waktu bersamaan.     │ Aktor kedua mendeteksi bahwa      │
│                        │                           │ `deleted_at !== null` dan ditolak │
│                        │                           │ dengan 404 NOT_FOUND aman.        │
├────────────────────────┼───────────────────────────┼───────────────────────────────────┤
│ **Double Restore**     │ Dua Super Admin mengklik  │ Kueri `SELECT ... FOR UPDATE`.    │
│                        │ pulihkan secara serentak. │ Aktor kedua mendeteksi bahwa      │
│                        │                           │ `deleted_at === null` dan ditolak │
│                        │                           │ dengan 400 VALIDATION_ERROR.      │
├────────────────────────┼───────────────────────────┼───────────────────────────────────┤
│ **File Missing**       │ Berkas fisik di disk      │ Pengecekan pra-commit dengan      │
│ **pada Disk**          │ terhapus manual/hilang.   │ `fs.promises.access()`. Transaksi │
│                        │                           │ di-ROLLBACK dan menghasilkan 409. │
├────────────────────────┼───────────────────────────┼───────────────────────────────────┤
│ **Konkurensi Edit vs** │ Admin A mengedit metadata │ Kueri update menggunakan          │
│ **Soft Delete**        │ saat Admin B menghapus.   │ `WHERE document_id = ? AND        │
│                        │                           │ deleted_at IS NULL`.              │
├────────────────────────┼───────────────────────────┼───────────────────────────────────┤
│ **Foreign Key Orphan** │ Kategori/Tag dihapus saat │ Aturan D-04: Blokir penghapusan   │
│                        │ masih dirujuk sampah.     │ kategori/tag jika count > 0       │
│                        │                           │ (termasuk dokumen terhapus).      │
└────────────────────────┴───────────────────────────┴───────────────────────────────────┘
```

---

## 9. TESTING STRATEGY (BAGIAN 4.F)

Rancangan 15 test scenario pengujian fungsional dan keamanan untuk tahap verifikasi implementasi:

| No | Test ID | Kategori | Skenario Pengujian | Aktor | Expected Result | Jenis Uji |
|:---:|:---:|:---:|---|:---:|---|:---:|
| 1 | `TC-SD-01` | RBAC | Admin melakukan soft delete | Admin | 200 OK. `deleted_at` terisi UTC, file fisik tetap ada di disk. | Integration |
| 2 | `TC-SD-02` | RBAC | Super Admin melakukan soft delete | Super Admin | 200 OK. `deleted_at` terisi UTC, file fisik tetap ada di disk. | Integration |
| 3 | `TC-SD-03` | Security | Staff mencoba menghapus dokumen | Staff | 403 FORBIDDEN. Data tidak berubah. | Security |
| 4 | `TC-SD-04` | Security | Akses detail & download dokumen terhapus | Semua Role | 404 NOT_FOUND. File tidak terunduh. | Security |
| 5 | `TC-SD-05` | Security | Admin mencoba akses `/api/documents/trash` | Admin | 403 FORBIDDEN. Ditolak oleh role guard. | Security |
| 6 | `TC-SD-06` | Functional | Super Admin membuka daftar dokumen terhapus | Super Admin | 200 OK. Daftar memuat judul, uploader, deleter, dan waktu. | Functional |
| 7 | `TC-SD-07` | Functional | Super Admin me-restore dokumen | Super Admin | 200 OK. `deleted_at = NULL`, dokumen kembali aktif. | Functional |
| 8 | `TC-SD-08` | Validation | Restore dokumen yang sudah aktif | Super Admin | 400 VALIDATION_ERROR ("Dokumen sudah dalam kondisi aktif"). | Edge Case |
| 9 | `TC-SD-09` | Robustness | Restore dokumen saat file fisik hilang | Super Admin | 409 CONFLICT ("Berkas fisik tidak ditemukan"). DB rollback. | Edge Case |
| 10 | `TC-SD-10` | Integrity | Preservasi tag pasca-restore | Super Admin | Tag lama dokumen muncul kembali 100% utuh tanpa hilang. | Integrity |
| 11 | `TC-SD-11` | Search | Dokumen terhapus tidak muncul di pencarian | Semua Role | Hasil pencarian teks/metadata tidak memuat dokumen sampah. | Search |
| 12 | `TC-SD-12` | Aggregation| Dokumen terhapus tidak dihitung di dashboard| Semua Role | Angka kartu dokumen Program, SOP, KC berkurang 1. | Analytics |
| 13 | `TC-SD-13` | Catalog | Dokumen terhapus hilang dari katalog aktif | Semua Role | Tidak muncul pada list `/program`, `/knowledge-center`, `/sop`.| UI/API |
| 14 | `TC-SD-14` | Constraint | Blokir hapus kategori yang dirujuk sampah | Admin / SA | 400 VALIDATION_ERROR ("Kategori masih memiliki dokumen"). | Integrity |
| 15 | `TC-SD-15` | Regression | Unggah dan edit dokumen aktif normal | Staff / Admin | Seluruh alur dokumen aktif lama bekerja tanpa regresi. | Regression |

---

## 10. ROLLBACK STRATEGY (STRATEGI PEMULIHAN JIKA GAGAL)

Jika terjadi kendala kritis saat implementasi, prosedur pemulihan bertingkat disiapkan sebagai berikut:

### 10.1 Rollback Skema Basis Data
1. Karena penambahan kolom `deleted_at` dan `deleted_by` bersifat nullable (`DEFAULT NULL`), kolom ini tidak mengubah atau merusak baris data dokumen yang sudah ada.
2. Jika perlu dibatalkan total, jalankan script **Migration DOWN**:
   ```sql
   ALTER TABLE documents 
     DROP FOREIGN KEY fk_documents_deleted_by,
     DROP INDEX idx_documents_deleted_at,
     DROP COLUMN deleted_by,
     DROP COLUMN deleted_at;
   ```
3. Seluruh 5 dokumen awal kembali ke skema semula tanpa kehilangan data primer.

### 10.2 Rollback Kode Sumber (Backend & Frontend)
1. Seluruh perubahan kode diisolasi pada branch kerja fitur (misal: `feat/revisi-1-soft-delete-restore`).
2. Jika terjadi galat runtime yang tidak terduga, backend dapat di-revert ke commit stabil terakhir tanpa memengaruhi struktur tabel lain (seperti `sessions`, `roles`, atau `users`).

### 10.3 Pemulihan Berkas Fisik
Karena berkas fisik di `backend/uploads/documents/2026/` tidak pernah dihapus atau dipindahkan selama proses soft delete baru, **tidak ada risiko kehilangan berkas fisik** selama fase pengujian maupun rollback.

---

## 11. FILE IMPACT MATRIX

Matriks seluruh file yang akan terdampak dan direncanakan untuk diubah saat tahap implementasi:

| No | Path File | Fungsi Saat Ini | Perubahan yang Direncanakan | Alasan Perubahan | Risiko Regresi |
|---|---|---|---|---|:---:|
| 1 | `backend/src/services/document.service.js` | Logika bisnis dokumen & hard delete | • Hapus pemanggilan `safeUnlink`.<br>• Hapus pembersihan tag saat delete.<br>• Ubah delete jadi `UPDATE deleted_at`.<br>• Tambah fungsi `restoreDocument` & `getTrashDocuments`.<br>• Tambah guard 404 pada detail & download. | Menerapkan siklus hidup soft delete dan restore non-destruktif. | **Sedang** |
| 2 | `backend/src/repositories/document.repository.js` | Kueri SQL tabel `documents` | • Tambah `d.deleted_at IS NULL` di `findAll` & `findRecentDocuments`.<br>• Tambah method `findTrash` & `restoreById`. | Memisahkan pembacaan dokumen aktif dan terhapus. | **Sedang** |
| 3 | `backend/src/routes/document.routes.js` | Routing HTTP dokumen Express | • Daftarkan `GET /trash` & `POST /:id/restore` dengan guard `requireRole(ROLE_ID.SUPER_ADMIN)`. | Menyediakan endpoint API baru yang aman. | **Rendah** |
| 4 | `backend/src/controllers/document.controller.js` | HTTP controller dokumen | • Tambah handler `getTrashDocuments` & `restoreDocument`. | Menjembatani request HTTP ke service layer. | **Rendah** |
| 5 | `backend/src/repositories/dashboard.repository.js` | Agregasi metrik dashboard | • Tambah `AND deleted_at IS NULL` pada kueri count dokumen. | Menjaga keakuratan angka metrik dashboard. | **Rendah** |
| 6 | `backend/src/repositories/category.repository.js` | Kueri kategori & relasi dokumen | • Tambah `AND d.deleted_at IS NULL` pada join penghitungan dokumen. | Jumlah dokumen kategori hanya menghitung dokumen aktif. | **Rendah** |
| 7 | `backend/src/repositories/tag.repository.js` | Kueri tag & relasi dokumen | • Tambah `AND d.deleted_at IS NULL` pada join penghitungan dokumen. | Jumlah dokumen per tag hanya menghitung dokumen aktif. | **Rendah** |
| 8 | `backend/src/repositories/user.repository.js` | Kueri user & statistik unggahan | • Tambah `AND doc.deleted_at IS NULL` pada join dokumen uploader. | Jumlah dokumen pengguna hanya menghitung dokumen aktif. | **Rendah** |
| 9 | `search-service/app/searcher.py` | Kueri pencarian teks FastAPI | • Tambah `AND d.deleted_at IS NULL` pada `content_query`, `meta_sql`, dan `docs_fetch_query`. | Menjamin dokumen terhapus tidak bocor di search service. | **Sedang** |
| 10 | `search-service/app/indexer.py` | Perhitungan DF & IDF korpus | • Tambah `AND deleted_at IS NULL` pada total korpus $N$ dan DF. | Menjaga akurasi pembobotan TF-IDF korpus. | **Rendah** |
| 11 | `search-service/app/pipeline.py` | Batch reindex korpus | • Tambah `WHERE deleted_at IS NULL` pada pemilihan korpus reindex. | Mencegah dokumen terhapus terindeks ulang. | **Rendah** |
| 12 | `frontend/lib/api-client.ts` | Klien fetch frontend | • Tambah method `getTrashDocuments` & `restoreDocument`. | Menghubungkan UI ke endpoint backend baru. | **Rendah** |
| 13 | `frontend/types/document.ts` | Definisi tipe TypeScript dokumen | • Tambah atribut `deleted_at` & `deleted_by` pada interface. | Type-safety pada komponen frontend. | **Rendah** |
| 14 | `frontend/app/kelola-sistem/page.tsx` | Halaman sistem Super Admin | • Tambah Tab "Dokumen Terhapus", tabel paginasi, tombol dan modal restore. | Menyediakan antarmuka manajemen pemulihan dokumen. | **Sedang** |
| 15 | `frontend/app/program/dokumen/[id]/page.tsx` | Detail dokumen Program | • Perbarui teks dialog konfirmasi hapus. | Memberi tahu pengguna dokumen dipindah ke tempat sampah. | **Rendah** |
| 16 | `frontend/app/knowledge-center/dokumen/[id]/page.tsx` | Detail dokumen KC | • Perbarui teks dialog konfirmasi hapus. | Konsistensi antarmuka lintas modul. | **Rendah** |
| 17 | `frontend/app/sop/dokumen/[id]/page.tsx` | Detail dokumen SOP | • Perbarui teks dialog konfirmasi hapus. | Konsistensi antarmuka lintas modul. | **Rendah** |

---

## 12. IMPLEMENTATION SEQUENCE (URUTAN PENGERJAAN)

Pekerjaan implementasi direkomendasikan dilakukan secara bertahap dalam 5 fase vertikal:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        TAHAPAN IMPLEMENTASI REVISI 1                   │
├────────────────────────────────────────────────────────────────────────┤
│ FASE 1: Database Migration (Pre-requisite)                             │
│         1. Buat file migration `20261101_001_add_soft_delete...sql`.   │
│         2. Eksekusi migration pada MariaDB `madani_infosphere`.        │
│         3. Verifikasi skema baru via SELECT metadata.                  │
├────────────────────────────────────────────────────────────────────────┤
│ FASE 2: Backend Core Refactoring & Query Filtering                     │
│         1. Ubah `deleteDocument` di `document.service.js` (soft delete)│
│            dan hapus pemanggilan `safeUnlink()`.                       │
│         2. Pasang filter `deleted_at IS NULL` di seluruh repository.   │
│         3. Buat service `restoreDocument` dan `getTrashDocuments`.     │
│         4. Daftarkan routes & controllers `/trash` dan `/:id/restore`. │
├────────────────────────────────────────────────────────────────────────┤
│ FASE 3: Search Service Filtering (FastAPI)                             │
│         1. Tambahkan `AND d.deleted_at IS NULL` di `searcher.py`.      │
│         2. Perbarui kueri korpus di `indexer.py` dan `pipeline.py`.    │
│         3. Jalankan automated test suite `run_tests.py` di isolated DB.│
├────────────────────────────────────────────────────────────────────────┤
│ FASE 4: Frontend UI Integration                                        │
│         1. Perbarui `api-client.ts` dan tipe dokumen.                  │
│         2. Perbarui teks modal konfirmasi di ketiga halaman detail.    │
│         3. Bangun Tab "Dokumen Terhapus" pada `/kelola-sistem`.        │
│         4. Hubungkan tombol dan modal konfirmasi pemulihan dokumen.    │
├────────────────────────────────────────────────────────────────────────┤
│ FASE 5: Comprehensive Verification & Regression Testing                │
│         1. Eksekusi 15 test case (TC-SD-01 s/d TC-SD-15).              │
│         2. Verifikasi keutuhan berkas fisik dan integrasi pencarian.   │
│         3. Dokumentasikan laporan pengujian revisi.                    │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 13. RISIKO DAN MITIGASI

1. **Risiko Regresi Kueri Dashboard/Katalog:**  
   *Mitigasi:* Menggunakan parameter default `deleted_at IS NULL` pada method repository dasar sehingga fungsi-fungsi yang memanggil `findAll()` secara otomatis aman tanpa perlu mengubah puluhan file pemanggil.
2. **Risiko Pemulihan Dokumen dengan Berkas Hilang:**  
   *Mitigasi:* Verifikasi fisik berkas via `fs.promises.access()` dilakukan di dalam blok transaksi sebelum kueri `UPDATE documents SET deleted_at = NULL` dieksekusi. Jika berkas hilang, transaksi langsung di-rollback (*fail-closed*).
3. **Risiko Penumpukan Ruang Disk vs Batasan Retensi:**  
   *Mitigasi:* Berdasarkan keputusan final D-05, dokumen di Trash memiliki masa retensi 90 hari sebelum memenuhi kriteria kelayakan hapus permanen (*eligible for permanent deletion*). Namun, pelaksanaan eksekusi fisik Permanent Delete ditunda ke revisi terpisah (tanpa auto-purge pada Revisi 1). Desain skema `deleted_at` saat ini sudah memungkinkan penentuan kelayakan 90 hari secara matematis di masa mendatang tanpa memerlukan modifikasi skema database tambahan.

---

## 14. STATUS PERSETUJUAN KEPUTUSAN DESAIN (RESOLVED)

Seluruh pertanyaan keputusan desain utama telah dievaluasi dan disetujui oleh operator proyek:

1. **Persetujuan Hak Akses Pemulihan (D-01): [RESOLVED & APPROVED]**  
   Disetujui bahwa **hanya Super Admin** yang dapat melihat tempat sampah dan memulihkan dokumen, sedangkan Admin biasa hanya dapat menghapus (soft delete).
2. **Persetujuan Lokasi Tampilan (D-02): [RESOLVED & APPROVED]**  
   Disetujui antarmuka tempat sampah ditempatkan pada **Tab "Dokumen Terhapus" di halaman `/kelola-sistem`**.
3. **Persetujuan Penanganan Search Index (D-06): [RESOLVED & APPROVED]**  
   Disetujui bahwa entri `document_index` dipertahankan saat soft delete dan filter `AND d.deleted_at IS NULL` diterapkan di FastAPI demi performa tinggi dan keandalan restore instan.
4. **Persetujuan Kebijakan Retensi Berkas (D-05): [RESOLVED & APPROVED]**  
   Telah disetujui keputusan final per 31 Oktober 2026: Dokumen di Trash memiliki masa retensi 90 hari untuk pemulihan oleh Super Admin, memenuhi syarat kelayakan permanent delete setelah 90 hari, sedangkan pelaksanaan fitur Permanent Delete berada di luar lingkup Revisi 1 (tidak ada auto-purge/cron). Selama fitur Permanent Delete belum tersedia, berkas fisik dan metadata dipertahankan penuh.

