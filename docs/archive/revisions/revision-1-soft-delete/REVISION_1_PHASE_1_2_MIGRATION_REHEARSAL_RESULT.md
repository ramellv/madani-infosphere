# HASIL UJI COBA MIGRASI BASIS DATA (MIGRATION REHEARSAL RESULT)
## REVISI 1 — PHASE 1.2: SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

**Proyek:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Dokumen:** `docs/REVISION_1_PHASE_1_2_MIGRATION_REHEARSAL_RESULT.md`  
**File Migration:** [`backend/migrations/20261031_001_add_soft_delete_to_documents.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261031_001_add_soft_delete_to_documents.sql)  
**Target Basis Data Pengujian:** `madani_infosphere_backup_test`  
**Database Utama Terisolasi:** `madani_infosphere` (Terproteksi, Read-Only)  
**DBMS:** MariaDB 10.4.32 (XAMPP Lokal, Port 3306)  
**Waktu Eksekusi:** 31 Oktober 2026  
**Status Keseluruhan:** **PASS (100% SUKSES)**

---

## 1. EXECUTIVE SUMMARY

Uji coba eksekusi migrasi (*Migration Rehearsal*) untuk fitur **Soft Delete & Restore Dokumen** telah selesai dilaksanakan secara terkontrol pada basis data pengujian `madani_infosphere_backup_test`. 

Hasil rehearsal membuktikan secara empiris:
1. Script migrasi [`backend/migrations/20261031_001_add_soft_delete_to_documents.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261031_001_add_soft_delete_to_documents.sql) dieksekusi dengan **Exit Code 0** tanpa galat atau peringatan (*zero warnings, zero errors*).
2. Kolom `deleted_at DATETIME NULL` dan `deleted_by INT(11) NULL` berhasil ditambahkan pada tabel `documents`.
3. Foreign key `fk_documents_deleted_by` dengan aksi referensial `ON DELETE SET NULL ON UPDATE CASCADE` menuju `users(user_id)` berhasil terbentuk.
4. Indeks B-Tree `idx_documents_deleted_at` berhasil dibuat.
5. **Integritas data 100% terjaga:** Seluruh 5 dokumen baseline tetap utuh dengan nilai default `deleted_at = NULL` dan `deleted_by = NULL`. Tidak ada satu pun dokumen atau pengguna yang hilang. Relasi `document_tags` (6 baris) dan indeks TF-IDF `document_index` (3.444 baris) tidak mengalami mutasi.
6. **Uji Idempotensi Berhasil (PASS):** Eksekusi kedua dari file migrasi yang sama menghasilkan **Exit Code 0** tanpa memicu duplikasi kolom, indeks, maupun constraint.
7. **Isolasi Database Utama Terbukti:** Database utama `madani_infosphere` tetap utuh, tidak tersentuh, dan belum memiliki kolom soft delete.

---

## 2. ENVIRONMENT & DATABASE TARGET

| Parameter Lingkungan | Nilai Aktual Terverifikasi | Status |
|---|---|:---:|
| **DBMS Engine** | MariaDB Server 10.4.32-MariaDB | PASS |
| **Port & Host** | `localhost:3306` | PASS |
| **Target Eksekusi Rehearsal** | `madani_infosphere_backup_test` | PASS |
| **Target Database Utama** | `madani_infosphere` (Proteksi Isolasi) | PASS |
| **Metode Eksekusi CLI** | `cmd.exe /c "C:\xampp\mysql\bin\mysql.exe -u root madani_infosphere_backup_test < ..."` | PASS |
| **File Backup Baseline** | `backup_pre_tahap1_20261030.sql` (194.366 bytes) | PASS |

---

## 3. PREFLIGHT VERIFICATION

Sebelum menjalankan perintah DDL apa pun, pemeriksaan pra-eksekusi dilakukan untuk memvalidasi identitas database dan kondisi awal:

### 3.1 Identitas Database Target
Kueri:
```sql
SELECT DATABASE() AS active_database;
```
Hasil:
```
active_database: madani_infosphere_backup_test
```
*Status: **PASS*** (Koneksi dipastikan 100% mengarah ke database pengujian).

### 3.2 Baseline Objek & Data Sebelum Migrasi
Kueri:
```sql
SELECT COUNT(*) AS total_tables FROM information_schema.tables WHERE table_schema = 'madani_infosphere_backup_test';
SELECT COUNT(*) AS total_documents FROM documents;
SELECT COUNT(*) AS total_users FROM users;
SELECT COUNT(*) AS total_document_tags FROM document_tags;
SELECT COUNT(*) AS total_document_index FROM document_index;
SELECT document_id, title, module, user_id FROM documents ORDER BY document_id ASC;
SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = 'madani_infosphere_backup_test' AND table_name = 'documents' AND column_name IN ('deleted_at', 'deleted_by');
```
Hasil:
- `total_tables`: 14 tabel
- `total_documents`: 5 dokumen (ID: 156, 238, 240, 297, 298)
- `total_users`: 5 pengguna
- `total_document_tags`: 6 baris relasi
- `total_document_index`: 3.444 baris token indeks
- Objek Soft Delete (`deleted_at`, `deleted_by`, FK, Index): **0 baris (belum ada)**

*Status: **PASS***

---

## 4. MIGRATION STATIC REVIEW

Tinjauan ulang statis terhadap [`backend/migrations/20261031_001_add_soft_delete_to_documents.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261031_001_add_soft_delete_to_documents.sql) sebelum eksekusi mengonfirmasi:
1. **Scope Terbatas:** Hanya menambahkan metadata kolom, foreign key, dan indeks pada `documents`.
2. **Tanpa Pernyataan `USE`:** Target database dikendalikan penuh oleh parameter pemanggil CLI, mencegah salah sasaran basis data.
3. **Idempotensi Berbasis Dynamic SQL:** Menggunakan prepared statements dengan pengecekan `COUNT(*)` pada `information_schema` dan no-op `DO 0`.
4. **Non-Destruktif:** Tidak ada perintah `DELETE`, `UPDATE`, atau `DROP` pada file migrasi UP.
5. **Kesesuaian Tipe Data:** Kolom `deleted_by INT(11) NULL` setara dengan `users.user_id INT(11) NOT NULL`.

*Status: **PASS***

---

## 5. MIGRATION UP EXECUTION RESULT

### 5.1 Perintah Eksekusi
```powershell
cmd.exe /c "C:\xampp\mysql\bin\mysql.exe -u root madani_infosphere_backup_test < backend\migrations\20261031_001_add_soft_delete_to_documents.sql"
```

### 5.2 Log Keluaran & Exit Code
- **Exit Code:** `0`
- **Standard Output:** *(Kosong — bersih tanpa pesan peringatan)*
- **Standard Error:** *(Kosong — tidak ada error atau warning)*

*Status: **PASS***

---

## 6. SCHEMA VERIFICATION (VERIFIKASI STRUKTUR DDL)

Setelah migrasi selesai, pemeriksaan mendalam dilakukan menggunakan `information_schema` dan `SHOW CREATE TABLE`:

### 6.1 Verifikasi Kolom Baru
Kueri:
```sql
SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT, ORDINAL_POSITION
FROM information_schema.columns
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND column_name IN ('updated_at', 'deleted_at', 'deleted_by')
ORDER BY ORDINAL_POSITION ASC;
```
Hasil:
```
COLUMN_NAME   DATA_TYPE   IS_NULLABLE   COLUMN_DEFAULT        ORDINAL_POSITION
updated_at    timestamp   NO            current_timestamp()   16
deleted_at    datetime    YES           NULL                  17
deleted_by    int         YES           NULL                  18
```
*Evaluasi:* Kolom `deleted_at` (posisi 17) bertipe `datetime` dan `deleted_by` (posisi 18) bertipe `int` berhasil ditambahkan setelah `updated_at` dengan default `NULL` dan berstatus `nullable`. (*Status: **PASS***)

### 6.2 Verifikasi Foreign Key
Kueri:
```sql
SELECT CONSTRAINT_NAME, TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
FROM information_schema.key_column_usage
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND constraint_name = 'fk_documents_deleted_by';

SELECT CONSTRAINT_NAME, DELETE_RULE, UPDATE_RULE
FROM information_schema.referential_constraints
WHERE constraint_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND constraint_name = 'fk_documents_deleted_by';
```
Hasil:
```
CONSTRAINT_NAME          TABLE_NAME   COLUMN_NAME   REFERENCED_TABLE_NAME   REFERENCED_COLUMN_NAME
fk_documents_deleted_by  documents    deleted_by    users                   user_id

CONSTRAINT_NAME          DELETE_RULE   UPDATE_RULE
fk_documents_deleted_by  SET NULL      CASCADE
```
*Evaluasi:* Foreign key `fk_documents_deleted_by` aktif merujuk ke `users(user_id)` dengan aturan `ON DELETE SET NULL ON UPDATE CASCADE`. (*Status: **PASS***)

### 6.3 Verifikasi Indeks B-Tree
Kueri:
```sql
SELECT INDEX_NAME, COLUMN_NAME, NON_UNIQUE, SEQ_IN_INDEX
FROM information_schema.statistics
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND index_name = 'idx_documents_deleted_at';
```
Hasil:
```
INDEX_NAME                COLUMN_NAME   NON_UNIQUE   SEQ_IN_INDEX
idx_documents_deleted_at  deleted_at    1            1
```
*Evaluasi:* Indeks B-Tree `idx_documents_deleted_at` aktif pada kolom `deleted_at`. (*Status: **PASS***)

### 6.4 Struktur `SHOW CREATE TABLE documents` Aktual
```sql
CREATE TABLE `documents` (
  `document_id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `section_id` int(11) NOT NULL,
  `category_id` int(11) NOT NULL,
  `title` varchar(255) NOT NULL,
  `description` text DEFAULT NULL,
  `file_path` varchar(500) NOT NULL,
  `file_name` varchar(255) NOT NULL,
  `file_type` varchar(100) NOT NULL,
  `file_size` int(10) unsigned NOT NULL,
  `index_status` enum('pending','indexed','failed','no_text') NOT NULL DEFAULT 'pending',
  `module` enum('program','knowledge_center','sop') NOT NULL,
  `year` year(4) NOT NULL,
  `references_link` varchar(255) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at` datetime DEFAULT NULL,
  `deleted_by` int(11) DEFAULT NULL,
  PRIMARY KEY (`document_id`),
  KEY `fk_document_mengungga_user` (`user_id`),
  KEY `fk_document_menghasil_sections` (`section_id`),
  KEY `fk_document_mengelomp_category` (`category_id`),
  KEY `idx_documents_module` (`module`),
  KEY `idx_documents_year` (`year`),
  KEY `fk_documents_deleted_by` (`deleted_by`),
  KEY `idx_documents_deleted_at` (`deleted_at`),
  CONSTRAINT `fk_document_mengelomp_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`category_id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_document_menghasil_sections` FOREIGN KEY (`section_id`) REFERENCES `sections` (`section_id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_document_mengungga_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_documents_deleted_by` FOREIGN KEY (`deleted_by`) REFERENCES `users` (`user_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=355 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
```

---

## 7. DATA INTEGRITY VERIFICATION (INTEGRITAS DATA)

Pemeriksaan integritas baris data pasca-migrasi membuktikan tidak terjadi mutasi, kerusakan, atau kehilangan data eksisting:

Kueri:
```sql
SELECT COUNT(*) AS total_documents_after FROM documents;
SELECT COUNT(*) AS total_users_after FROM users;
SELECT COUNT(*) AS total_document_tags_after FROM document_tags;
SELECT COUNT(*) AS total_document_index_after FROM document_index;
SELECT 
  COUNT(*) AS total_docs,
  SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS count_deleted_at_null,
  SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS count_deleted_at_not_null,
  SUM(CASE WHEN deleted_by IS NULL THEN 1 ELSE 0 END) AS count_deleted_by_null,
  SUM(CASE WHEN deleted_by IS NOT NULL THEN 1 ELSE 0 END) AS count_deleted_by_not_null
FROM documents;
SELECT document_id, title, module, user_id, deleted_at, deleted_by FROM documents ORDER BY document_id ASC;
```

Hasil Aktual:
```
total_documents_after:      5
total_users_after:          5
total_document_tags_after:  6
total_document_index_after: 3444

total_docs:                 5
count_deleted_at_null:      5 (100% NULL)
count_deleted_at_not_null:  0
count_deleted_by_null:      5 (100% NULL)
count_deleted_by_not_null:  0

document_id | title                                                            | module           | user_id | deleted_at | deleted_by
156         | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat Kalimantan | program          | 12      | NULL       | NULL
238         | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur...  | program          | 11      | NULL       | NULL
240         | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4 Tahun 2025 | program          | 11      | NULL       | NULL
297         | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan...    | sop              | 11      | NULL       | NULL
298         | Dokumen Pelaksanaan Ramah Gambut untuk Masyarakat Wilayah Pesisir| knowledge_center | 11      | NULL       | NULL
```

*Evaluasi Integritas Data:*
- Seluruh 5 dokumen baseline tetap utuh dengan ID dan judul yang identik.
- Nilai `deleted_at` dan `deleted_by` pada seluruh 5 baris terisi `NULL` secara konsisten (seluruh dokumen tetap berstatus aktif).
- Jumlah tabel relasi `document_tags` (6 baris) dan indeks teks `document_index` (3.444 baris) tidak mengalami pergeseran nilai.

*Status: **PASS***

---

## 8. IDEMPOTENCY TEST RESULT (UJI IDEMPOTENSI)

Untuk memastikan bahwa migrasi dapat dijalankan berulang kali tanpa memicu galat sintaksis atau duplikasi objek:

### 8.1 Eksekusi Kedua (Re-Run Migration UP)
```powershell
cmd.exe /c "C:\xampp\mysql\bin\mysql.exe -u root madani_infosphere_backup_test < backend\migrations\20261031_001_add_soft_delete_to_documents.sql"
```
- **Exit Code:** `0`
- **Error/Warning:** *(Tidak ada)*

### 8.2 Verifikasi Ketiadaan Duplikasi
Kueri:
```sql
SELECT COLUMN_NAME, COUNT(*) AS col_occurrence
FROM information_schema.columns
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND column_name IN ('deleted_at', 'deleted_by')
GROUP BY COLUMN_NAME;

SELECT CONSTRAINT_NAME, COUNT(*) AS fk_occurrence
FROM information_schema.table_constraints
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND constraint_name = 'fk_documents_deleted_by'
GROUP BY CONSTRAINT_NAME;

SELECT INDEX_NAME, COUNT(*) AS idx_occurrence
FROM information_schema.statistics
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND index_name = 'idx_documents_deleted_at'
GROUP BY INDEX_NAME;
```
Hasil:
```
COLUMN_NAME   col_occurrence
deleted_at    1
deleted_by    1

CONSTRAINT_NAME          fk_occurrence
fk_documents_deleted_by  1

INDEX_NAME                idx_occurrence
idx_documents_deleted_at  1
```
- Total Dokumen: tetap 5.
- `count_deleted_at_null`: tetap 5.
- `count_deleted_by_null`: tetap 5.

*Evaluasi Idempotensi:* Eksekusi kedua melompati seluruh blok ALTER TABLE dengan aman via `DO 0`. Tidak ada duplikasi kolom, indeks, atau constraint.

*Status: **PASS***

---

## 9. MAIN DATABASE SAFETY VERIFICATION (ISOLASI DATABASE UTAMA)

Pemeriksaan read-only terhadap database utama `madani_infosphere` memastikan bahwa seluruh proses rehearsal tidak memengaruhi database utama:

Kueri:
```sql
SELECT DATABASE() AS main_db;
SELECT COUNT(*) AS total_tables FROM information_schema.tables WHERE table_schema = 'madani_infosphere';
SELECT COUNT(*) AS total_documents FROM documents;
SELECT COUNT(*) AS total_users FROM users;
SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = 'madani_infosphere' AND table_name = 'documents' AND column_name IN ('deleted_at', 'deleted_by');
SELECT CONSTRAINT_NAME FROM information_schema.table_constraints WHERE table_schema = 'madani_infosphere' AND table_name = 'documents' AND constraint_name = 'fk_documents_deleted_by';
SELECT INDEX_NAME FROM information_schema.statistics WHERE table_schema = 'madani_infosphere' AND table_name = 'documents' AND index_name = 'idx_documents_deleted_at';
```
Hasil:
```
main_db:          madani_infosphere
total_tables:     14 tabel
total_documents:  5 dokumen
total_users:      5 pengguna
Kolom deleted_at / deleted_by:  0 baris (BELUM ADA)
Constraint fk_documents_deleted_by: 0 baris (BELUM ADA)
Index idx_documents_deleted_at:     0 baris (BELUM ADA)
```

*Evaluasi Keamanan:* Database utama `madani_infosphere` 100% terlindungi dan tidak mengalami mutasi DDL maupun DML selama proses rehearsal berlangsung.

*Status: **PASS***

---

## 10. ERRORS & WARNINGS

- **Galat Parser PowerShell Awal:** Penggunaan operator `<` langsung pada terminal PowerShell memicu `The '<' operator is reserved for future use`. Masalah ini langsung terselesaikan dengan mengeksekusi melalui sub-shell standar `cmd.exe /c "..."`.
- **Database Errors / Warnings:** **NOL (0)**. Baik MariaDB client maupun engine InnoDB tidak mencatat peringatan atau galat apa pun selama proses eksekusi run 1 maupun run 2.
- **Locking / Lingering Process:** Kueri `SHOW PROCESSLIST` membuktikan tidak ada koneksi menggantung atau transaksi yang terkunci pasca-eksekusi.

---

## 11. FINAL VERDICT

| Kategori Pengujian | Parameter Uji | Hasil Evaluasi | Status |
|---|---|---|:---:|
| **Tahap 0** | Preflight & Target Verification | Target tepat `madani_infosphere_backup_test` | **PASS** |
| **Tahap 1** | Static Script Review | Non-destruktif, idempoten, tanpa USE | **PASS** |
| **Tahap 2** | Migration UP Execution | Exit Code 0, dieksekusi tanpa error | **PASS** |
| **Tahap 3** | Schema DDL Verification | Kolom, FK (SET NULL), Index B-Tree valid | **PASS** |
| **Tahap 4** | Data Integrity Verification | 5 dokumen utuh, nilai deleted_* = NULL | **PASS** |
| **Tahap 5** | Idempotency Verification | Run ke-2 sukses (Exit Code 0, count = 1) | **PASS** |
| **Tahap 6** | Main DB Isolation Verification | Database utama `madani_infosphere` untouched | **PASS** |

> [!TIP]
> **VERDIK FINAL: PASS (MEMENUHI SELURUH STANDAR KELAYAKAN)**  
> Script migrasi [`backend/migrations/20261031_001_add_soft_delete_to_documents.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261031_001_add_soft_delete_to_documents.sql) terbukti 100% stabil, aman, dan siap untuk diterapkan pada database utama `madani_infosphere`.

---

## 12. NEXT RECOMMENDED STEP

Langkah berikutnya yang disarankan (membutuhkan persetujuan terpisah):
1. **Eksekusi Migrasi Basis Data Utama:** Menerapkan `backend/migrations/20261031_001_add_soft_delete_to_documents.sql` pada database utama `madani_infosphere`.
2. **Verifikasi Pasca-Migrasi Database Utama:** Memastikan skema baru dan 5 dokumen aktif pada `madani_infosphere` berada dalam kondisi prima.
3. **Melangkah ke Phase 2 (Backend Refactoring):** Mengimplementasikan logic soft delete (`deleted_at = UTC_TIMESTAMP()`, `deleted_by = user_id`), endpoint trash & restore, serta proteksi kueri pada layer repository.

---

> [!IMPORTANT]
> ### 🛑 STOP CONDITION DIPATUHI
> Seluruh rangkaian uji coba rehearsal dan verifikasi telah selesai dilaksanakan. 
> 
> Sesuai batasan operasional:
> - Tidak ada migrasi DOWN yang dijalankan.
> - Tidak ada perubahan pada database utama `madani_infosphere`.
> - Tidak ada file source code yang diubah.
> - Database pengujian dan file backup tetap dipertahankan utuh.
> 
> **Sistem berhenti di sini untuk menunggu persetujuan Anda sebelum melangkah ke tahap berikutnya.**

