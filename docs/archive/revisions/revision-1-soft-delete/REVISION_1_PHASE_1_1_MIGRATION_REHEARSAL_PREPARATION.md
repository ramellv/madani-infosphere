# RENCANA & PERSIAPAN UJI COBA MIGRASI (MIGRATION REHEARSAL)
## REVISI 1 — PHASE 1.1: SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

**Proyek:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Dokumen:** `docs/REVISION_1_PHASE_1_1_MIGRATION_REHEARSAL_PREPARATION.md`  
**File Migration:** [`backend/migrations/20261031_001_add_soft_delete_to_documents.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261031_001_add_soft_delete_to_documents.sql)  
**Target Uji Coba:** `madani_infosphere_backup_test` (Database Pengujian / Rehearsal Sandbox)  
**Database Utama:** `madani_infosphere` (TERISOLASI — TIDAK DISENTUH)  
**DBMS:** MariaDB 10.4.32 (XAMPP Lokal, Port 3306)  
**Status Eksekusi:** **READ-ONLY / PREPARATION ONLY** (Belum ada DDL/DML yang dijalankan)

---

## 1. INDEPENDENT SQL REVIEW

Pemeriksaan independen terhadap seluruh baris instruksi pada file migrasi [`backend/migrations/20261031_001_add_soft_delete_to_documents.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261031_001_add_soft_delete_to_documents.sql) menghasilkan analisis teknis berikut:

### 1.1 Ketepatan Sintaks MariaDB 10.4.32
- **Fungsi Dinamis `DATABASE()`:** Digunakan untuk membaca skema aktif koneksi pemanggil. Pada MariaDB 10.4.32, fungsi ini mengembalikan nama basis data aktif secara akurat dan peka terhadap konteks koneksi.
- **Dynamic SQL & Prepared Statements:**
  MariaDB 10.4.32 sepenuhnya mendukung pola:
  ```sql
  PREPARE stmt FROM @sql;
  EXECUTE stmt;
  DEALLOCATE PREPARE stmt;
  ```
  untuk mengeksekusi perintah Data Definition Language (DDL) seperti `ALTER TABLE`.
- **Ekspresi No-Op `DO 0`:** Digunakan sebagai alternatif *safe no-operation* ketika kondisi IF bernilai false (objek sudah ada). Sintaks ini valid dan dieksekusi tanpa overhead atau galat sintaks.
- **Klausa Penempatan Kolom (`AFTER updated_at` dan `AFTER deleted_at`):**
  - Tabel `documents` memiliki kolom `updated_at`. Penambahan `deleted_at AFTER updated_at` valid.
  - Penambahan `deleted_by AFTER deleted_at` dijalankan setelah `deleted_at` dipastikan ada (atau sudah ada), sehingga relasi urutan kolom terjamin konsisten.

### 1.2 Idempotensi Setiap Operasi
Migrasi dirancang ke dalam 4 blok independen dengan mekanisme guard berbasis kueri katalog sistem:
1. **Blok 1 (`deleted_at`):** Memeriksa `information_schema.columns`. Jika count = 0, jalankan `ADD COLUMN`. Jika > 0, jalankan `DO 0`.
2. **Blok 2 (`deleted_by`):** Memeriksa `information_schema.columns`. Jika count = 0, jalankan `ADD COLUMN`. Jika > 0, jalankan `DO 0`.
3. **Blok 3 (`fk_documents_deleted_by`):** Memeriksa `information_schema.table_constraints`. Jika count = 0, jalankan `ADD CONSTRAINT ... FOREIGN KEY`. Jika > 0, jalankan `DO 0`.
4. **Blok 4 (`idx_documents_deleted_at`):** Memeriksa `information_schema.statistics`. Jika count = 0, jalankan `ADD INDEX`. Jika > 0, jalankan `DO 0`.

**Hasil Pengujian Konseptual:** Jika migrasi dieksekusi 2 kali berturut-turut pada database yang sama, eksekusi kedua akan mengevaluasi seluruh blok menjadi `DO 0` dan menghasilkan return code 0 tanpa memicu kegagalan *"Duplicate column name"* atau *"Duplicate key name"*.

### 1.3 Validitas Pengecekan `information_schema`
- Pemeriksaan kolom menggunakan `WHERE table_schema = DATABASE() AND table_name = 'documents' AND column_name = ...`.
- Pemeriksaan foreign key menggunakan `WHERE table_schema = DATABASE() AND table_name = 'documents' AND constraint_name = 'fk_documents_deleted_by'`.
- Pemeriksaan indeks menggunakan `WHERE table_schema = DATABASE() AND table_name = 'documents' AND index_name = 'idx_documents_deleted_at'`.
- Pola ini membatasi pencarian hanya pada basis data yang sedang aktif, mencegah interferensi dengan tabel `documents` di database lain (seperti `madani_infosphere` atau database sistem).

### 1.4 Definisi Foreign Key (`fk_documents_deleted_by`)
- **Tipe Kolom:** `deleted_by INT(11) NULL DEFAULT NULL`.
- **Tabel & Kolom Rujukan:** `users (user_id)` di mana `user_id` bertipe `INT(11) NOT NULL AUTO_INCREMENT`. Kedua tipe data identik (*Signed 32-bit Integer*).
- **Aturan Aksi Referential:**
  - `ON DELETE SET NULL`: Apabila suatu akun pengguna dihapus dari tabel `users`, nilai `deleted_by` pada baris dokumen terhapus diubah menjadi `NULL`, **tetapi baris dokumen dan catatan waktu `deleted_at` tetap dipertahankan**. Ini melindungi sistem dari kehilangan dokumen atau kerusakan integritas riwayat audit.
  - `ON UPDATE CASCADE`: Apabila `user_id` diperbarui di masa mendatang, nilai `deleted_by` ikut diperbarui secara otomatis.

### 1.5 Definisi Indeks (`idx_documents_deleted_at`)
- Mengindeks kolom `deleted_at` dengan algoritma B-Tree standar InnoDB.
- Kolom ini mendukung nilai `NULL`. Dalam MariaDB InnoDB, nilai `NULL` diindeks secara efisien pada pohon B-Tree, sehingga kueri dokumen aktif:
  ```sql
  SELECT * FROM documents WHERE deleted_at IS NULL;
  ```
  serta kueri tempat sampah (Trash):
  ```sql
  SELECT * FROM documents WHERE deleted_at IS NOT NULL;
  ```
  dapat memanfaatkan *Index Range Scan* secara optimal tanpa *Full Table Scan*.

### 1.6 Efek Pernyataan `SET time_zone = '+00:00'`
- Memastikan bahwa sesi koneksi migrasi berjalan dalam zona waktu UTC.
- Walaupun migrasi ini tidak menyisipkan data timestamp langsung (kolom diinisialisasi dengan nilai default `NULL`), penetapan ini menegakkan konvensi arsitektur proyek bahwa seluruh transaksi basis data Madani Infosphere dikelola dalam UTC (+00:00).

### 1.7 Penanganan Parsial (Partial State Safety)
- Jika migrasi terhenti di tengah jalan (misalnya koneksi putus setelah penambahan kolom `deleted_at` tetapi sebelum penambahan foreign key), script dapat dijalankan ulang secara langsung.
- Blok 1 akan mendeteksi `deleted_at` sudah ada dan melompatinya via `DO 0`, kemudian melanjutkan eksekusi Blok 2, 3, dan 4 secara berurutan.

---

## 2. TEMUAN RISIKO & KOREKSI YANG DIPERLUKAN

### 2.1 Analisis Risiko Rollback (Kritis)
Script rollback standar adalah:
```sql
ALTER TABLE documents DROP FOREIGN KEY fk_documents_deleted_by;
ALTER TABLE documents DROP INDEX idx_documents_deleted_at;
ALTER TABLE documents DROP COLUMN deleted_by;
ALTER TABLE documents DROP COLUMN deleted_at;
```

> [!WARNING]
> **BATASAN KRITIS PENGGUNAAN ROLLBACK:**
> - Rollback aman dijalankan **HANYA JIKA** belum ada dokumen yang mengalami soft delete (seluruh dokumen memiliki `deleted_at IS NULL`).
> - Jika rollback dijalankan pada basis data yang **sudah memiliki dokumen terhapus** (`deleted_at IS NOT NULL`):
>   1. Metadata soft delete (`deleted_at` dan `deleted_by`) akan terhapus secara permanen dari disk.
>   2. Seluruh dokumen yang sebelumnya berada di "Tempat Sampah" akan **otomatis hidup kembali (resurrected)** dan langsung muncul kembali di katalog publik, API pencarian, dan dashboard.
> - **Mitigasi:** Prosedur rollback darurat di lingkungan produksi nantinya harus memuat langkah pra-pemeriksaan data: `SELECT COUNT(*) FROM documents WHERE deleted_at IS NOT NULL;`. Jika nilainya > 0, rollback DDL harus didahului keputusan bisnis (apakah dokumen di tempat sampah akan dihapus permanen atau diarsipkan terpisah).

### 2.2 Risiko Eksekusi Tanpa Memilih Database
- File migrasi sengaja **TIDAK MENCANTUMKAN** pernyataan `USE madani_infosphere;` atau `USE madani_infosphere_backup_test;`.
- Hal ini merupakan desain keselamatan proaktif agar target database dikontrol secara 100% oleh pemanggil CLI / script eksekutor.
- Namun, jika operator mengeksekusi file migrasi tanpa menentukan database (misal: `mysql -u root < script.sql`), fungsi `DATABASE()` mengembalikan `NULL`, dan MariaDB akan langsung menolak perintah dengan galat: `ERROR 1046 (3D000): No database selected`. Penolakan ini bersifat *fail-safe* (gagal secara aman tanpa merusak apa pun).

### 2.3 Kesimpulan Review Script
- Tidak ditemukan galat sintaksis, kesalahan tipe data, atau inkonsistensi foreign key pada `backend/migrations/20261031_001_add_soft_delete_to_documents.sql`.
- **Tidak ada perubahan kode yang perlu dilakukan pada file migrasi sebelum uji coba rehearsal.**

---

## 3. TEST DATABASE PREFLIGHT (`madani_infosphere_backup_test`)

Pemeriksaan preflight secara langsung (read-only) terhadap basis data pengujian telah dilakukan pada 31 Oktober 2026 pukul 14:07 WIB:

### 3.1 Ketersediaan Database & Koneksi
- **Koneksi:** `localhost:3306`, User: `root`, Engine: MariaDB 10.4.32.
- **Database Terpilih:** `madani_infosphere_backup_test`.
- **Status:** Basis data tersedia dan dapat diakses dengan responsif.
- **Total Tabel:** 14 tabel lengkap (`categories`, `contact_persons`, `divisions`, `document_index`, `document_tags`, `documents`, `meeting_documents`, `meeting_photos`, `roles`, `sections`, `sessions`, `tags`, `users`, `weekly_meetings`).

### 3.2 Struktur Eksisting Tabel `documents` pada Database Pengujian
- **Total Kolom:** 16 kolom:
  `document_id`, `user_id`, `section_id`, `category_id`, `title`, `description`, `file_path`, `file_name`, `file_type`, `file_size`, `index_status`, `module`, `year`, `references_link`, `created_at`, `updated_at`.
- **Foreign Keys Eksisting:**
  - `fk_document_mengungga_user` $\rightarrow$ `users(user_id)`
  - `fk_document_menghasil_sections` $\rightarrow$ `sections(section_id)`
  - `fk_document_mengelomp_category` $\rightarrow$ `categories(category_id)`
- **Indeks Eksisting:**
  - `PRIMARY KEY (document_id)`
  - `KEY fk_document_mengungga_user (user_id)`
  - `KEY fk_document_menghasil_sections (section_id)`
  - `KEY fk_document_mengelomp_category (category_id)`
  - `KEY idx_documents_module (module)`
  - `KEY idx_documents_year (year)`

### 3.3 Status Kolom & Objek Baru pada Database Pengujian
Kueri verifikasi katalog sistem memastikan:
- Kolom `deleted_at`: **BELUM ADA** (0 baris ditemukan).
- Kolom `deleted_by`: **BELUM ADA** (0 baris ditemukan).
- Constraint `fk_documents_deleted_by`: **BELUM ADA** (0 baris ditemukan).
- Indeks `idx_documents_deleted_at`: **BELUM ADA** (0 baris ditemukan).

### 3.4 Kepastian Isolasi Database Utama
- Seluruh perintah dalam rencana uji coba rehearsal secara eksplisit menargetkan `madani_infosphere_backup_test`.
- Database utama `madani_infosphere` dipastikan tidak dijadikan target koneksi.

---

## 4. BASELINE DATABASE PENGUJIAN (DATA SEBELUM REHEARSAL)

Kondisi data aktual pada `madani_infosphere_backup_test` sebelum pengujian:

| Entitas | Jumlah Baris Aktual | Keterangan |
|---|---|---|
| **Tabel `documents`** | **5 dokumen** | Seluruhnya aktif, belum ada metadata soft delete |
| **Tabel `users`** | **5 pengguna** | Termasuk user_id 1 (`superadmin@gmail.com`) dan 4 user lainnya |
| **Tabel `document_tags`** | **5 relasi** | Relasi tag dokumen utuh |
| **Tabel `document_index`** | **5 indeks** | Indeks teks dokumen utuh |

### Rincian Dokumen Baseline:
1. `document_id: 1` — Judul: *SOP Pengadaan Barang dan Jasa 2026* (Modul: `sop`, user_id: 1)
2. `document_id: 2` — Judul: *Pedoman Pengelolaan Pengetahuan Madani* (Modul: `knowledge_center`, user_id: 1)
3. `document_id: 3` — Judul: *Rencana Strategis Program Hutan Berkelanjutan* (Modul: `program`, user_id: 1)
4. `document_id: 4` — Judul: *Laporan Tahunan Madani 2025* (Modul: `knowledge_center`, user_id: 1)
5. `document_id: 5` — Judul: *Panduan Kerja Lapangan Tim Riset Sawit* (Modul: `program`, user_id: 11)

---

## 5. EXECUTION PLAN (RENCANA LANGKAH KERJA REHEARSAL)

Urutan langkah kerja yang disiapkan untuk eksekusi rehearsal (akan dijalankan setelah persetujuan operator):

```
+---------------------------------------------------------------------------------+
|                               EXECUTION PIPELINE                                |
+---------------------------------------------------------------------------------+
|  Langkah 1: Eksekusi Migrasi UP pada 'madani_infosphere_backup_test'            |
|  Langkah 2: Verifikasi Struktur Skema Baru (Kolom, Tipe Data, Default NULL)    |
|  Langkah 3: Verifikasi Integritas Foreign Key & Indeks                         |
|  Langkah 4: Verifikasi Integritas Data Eksisting (Count = 5, deleted_at = NULL)|
|  Langkah 5: Verifikasi Isolasi Database Utama ('madani_infosphere' Untouched)  |
|  Langkah 6: Uji Coba Idempotensi (Re-run Migrasi ke-2x)                        |
|  Langkah 7: Uji Coba Prosedur Rollback & Re-verifikasi Baseline Skema          |
+---------------------------------------------------------------------------------+
```

### Detail Perintah Eksekusi:

#### Langkah 1: Eksekusi Migrasi UP
```powershell
& "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere_backup_test < backend/migrations/20261031_001_add_soft_delete_to_documents.sql
```

#### Langkah 2: Verifikasi Kolom Baru & Default Value
```powershell
& "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere_backup_test -e "
SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT, ORDINAL_POSITION
FROM information_schema.columns
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND column_name IN ('deleted_at', 'deleted_by')
ORDER BY ORDINAL_POSITION ASC;
"
```
*Kriteria Sukses:* 
- `deleted_at`: `datetime`, `IS_NULLABLE = YES`, `COLUMN_DEFAULT = NULL`.
- `deleted_by`: `int`, `IS_NULLABLE = YES`, `COLUMN_DEFAULT = NULL`.

#### Langkah 3: Verifikasi Foreign Key & Indeks Baru
```powershell
& "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere_backup_test -e "
SELECT CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
FROM information_schema.key_column_usage
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND constraint_name = 'fk_documents_deleted_by';

SELECT CONSTRAINT_NAME, DELETE_RULE, UPDATE_RULE
FROM information_schema.referential_constraints
WHERE constraint_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND constraint_name = 'fk_documents_deleted_by';

SELECT INDEX_NAME, COLUMN_NAME, NON_UNIQUE
FROM information_schema.statistics
WHERE table_schema = 'madani_infosphere_backup_test'
  AND table_name = 'documents'
  AND index_name = 'idx_documents_deleted_at';
"
```
*Kriteria Sukses:*
- FK `fk_documents_deleted_by` terdaftar merujuk ke `users(user_id)`.
- `DELETE_RULE` = `SET NULL`, `UPDATE_RULE` = `CASCADE`.
- Indeks `idx_documents_deleted_at` terdaftar dengan `NON_UNIQUE` = 1.

#### Langkah 4: Verifikasi Integritas Data Dokumen & Pengguna
```powershell
& "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere_backup_test -e "
SELECT 
  COUNT(*) AS total_documents,
  SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS active_documents,
  SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS soft_deleted_documents,
  SUM(CASE WHEN deleted_by IS NULL THEN 1 ELSE 0 END) AS null_deleted_by,
  SUM(CASE WHEN deleted_by IS NOT NULL THEN 1 ELSE 0 END) AS set_deleted_by
FROM documents;

SELECT COUNT(*) AS total_users FROM users;
"
```
*Kriteria Sukses:*
- `total_documents` = 5.
- `active_documents` = 5.
- `soft_deleted_documents` = 0.
- `null_deleted_by` = 5.
- `set_deleted_by` = 0.
- `total_users` = 5.

#### Langkah 5: Verifikasi Isolasi Database Utama
```powershell
& "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere -e "
SELECT COLUMN_NAME
FROM information_schema.columns
WHERE table_schema = 'madani_infosphere'
  AND table_name = 'documents'
  AND column_name IN ('deleted_at', 'deleted_by');
"
```
*Kriteria Sukses:* 0 baris (membuktikan database utama 100% tidak terpengaruh).

#### Langkah 6: Uji Coba Idempotensi (Re-run Migrasi)
```powershell
& "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere_backup_test < backend/migrations/20261031_001_add_soft_delete_to_documents.sql
```
*Kriteria Sukses:* Perintah selesai tanpa pesan galat (exit code 0).

---

## 6. SQL ROLLBACK & PROSEDUR PEMULIHAN AMAN

### 6.1 Script Rollback Standar
```sql
ALTER TABLE documents DROP FOREIGN KEY fk_documents_deleted_by;
ALTER TABLE documents DROP INDEX idx_documents_deleted_at;
ALTER TABLE documents DROP COLUMN deleted_by;
ALTER TABLE documents DROP COLUMN deleted_at;
```

### 6.2 Perintah Eksekusi Rollback pada Database Pengujian
```powershell
& "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere_backup_test -e "
ALTER TABLE documents DROP FOREIGN KEY fk_documents_deleted_by;
ALTER TABLE documents DROP INDEX idx_documents_deleted_at;
ALTER TABLE documents DROP COLUMN deleted_by;
ALTER TABLE documents DROP COLUMN deleted_at;
"
```

### 6.3 Verifikasi Pasca-Rollback
```powershell
& "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere_backup_test -e "
SELECT COLUMN_NAME FROM information_schema.columns 
WHERE table_schema = 'madani_infosphere_backup_test' AND table_name = 'documents' 
  AND column_name IN ('deleted_at', 'deleted_by');

SELECT COUNT(*) AS total_documents FROM documents;
"
```
*Kriteria Sukses:* 0 kolom ditemukan; total dokumen tetap 5 baris.

---

## 7. CHECKLIST VERIFIKASI SETELAH EKSEKUSI

| No | Parameter Pemeriksaan | Target Evaluasi | Status Kesiapan |
|---|---|---|:---:|
| 1 | Target Database Rehearsal | `madani_infosphere_backup_test` | SIAP |
| 2 | Target Database Utama | `madani_infosphere` (TIDAK TERSENTUH) | SIAP |
| 3 | Eksekusi Migrasi UP | Exit code 0, tanpa peringatan galat | SIAP DIUJI |
| 4 | Keberadaan Kolom `deleted_at` | Tipe DATETIME, default NULL | SIAP DIUJI |
| 5 | Keberadaan Kolom `deleted_by` | Tipe INT(11), default NULL | SIAP DIUJI |
| 6 | Foreign Key Integrity | `fk_documents_deleted_by` (ON DELETE SET NULL) | SIAP DIUJI |
| 7 | Index Integrity | `idx_documents_deleted_at` (B-Tree) | SIAP DIUJI |
| 8 | Integritas Baris Dokumen | 5 dokumen lama bernilai `deleted_at = NULL` | SIAP DIUJI |
| 9 | Integritas Baris Pengguna | 5 user lama utuh tanpa perubahan | SIAP DIUJI |
| 10 | Uji Idempotensi | Eksekusi kedua sukses tanpa error | SIAP DIUJI |
| 11 | Uji Rollback | Struktur kembali ke baseline 16 kolom tanpa data loss | SIAP DIUJI |

---

## 8. REKOMENDASI KELAYAKAN MIGRASI

Berdasarkan hasil tinjauan teknis independen dan pemeriksaan preflight:
1. File migrasi `backend/migrations/20261031_001_add_soft_delete_to_documents.sql` memiliki struktur sintaksis yang aman, idempoten, dan sesuai standar MariaDB 10.4.32.
2. Database pengujian `madani_infosphere_backup_test` dalam kondisi prima dan siap menampung pengujian tanpa memengaruhi operasional apa pun.
3. **Rekomendasi:** Migration rehearsal **SANGAT LAYAK (RECOMMENDED)** untuk dijalankan pada database pengujian `madani_infosphere_backup_test`.

---

> [!IMPORTANT]
> ### 🛑 STOP CONDITION DIPATUHI
> Laporan perencanaan dan persiapan rehearsal telah selesai disusun.
> 
> **Sesuai instruksi, TIDAK ADA migrasi atau perintah DDL/DML yang dijalankan.**
> Sistem berhenti di sini untuk menunggu persetujuan eksplisit Anda sebelum menjalankan rehearsal pada database pengujian `madani_infosphere_backup_test`.

