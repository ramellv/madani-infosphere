# LAPORAN KESIAPAN MIGRASI BASIS DATA UTAMA (PRE-MIGRATION READINESS)
## REVISI 1 — PHASE 1.3: SOFT DELETE & RESTORE DOKUMEN — MADANI INFOSPHERE

**Proyek:** Madani Infosphere (Yayasan Madani Berkelanjutan)  
**Dokumen:** `docs/REVISION_1_PHASE_1_3_MAIN_DATABASE_PRE_MIGRATION_READINESS.md`  
**File Migration:** [`backend/migrations/20261031_001_add_soft_delete_to_documents.sql`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/migrations/20261031_001_add_soft_delete_to_documents.sql)  
**Target Basis Data Utama:** `madani_infosphere`  
**Backup Terbaru Dibuat:** `backup_pre_revision1_20261031_163609.sql` (194.494 bytes)  
**DBMS:** MariaDB 10.4.32 (XAMPP Lokal, Port 3306)  
**Waktu Pemeriksaan:** 31 Oktober 2026  
**Status Kesiapan:** **READY FOR MIGRATION (PASS 100%)**

---

## 1. EXECUTIVE SUMMARY

Pemeriksaan kesiapan pra-migrasi (*Pre-Migration Readiness Check*) untuk basis data utama `madani_infosphere` telah selesai dilaksanakan secara **READ-ONLY**, disertai pembuatan backup penuh terbaru sebelum pelaksanaan migrasi resmi.

Ringkasan temuan dan hasil verifikasi:
1. **Investigasi Exit Code Rehearsal Tuntas:** Penyebab keluaran Exit Code 1 pada percobaan pertama rehearsal telah diidentifikasi secara pasti sebagai galat parser PowerShell (`RedirectionNotSupported`), bukan kesalahan SQL atau kegagalan MariaDB. Perintah alternatif berbasis `cmd.exe /c` terbukti 100% stabil dan menghasilkan Exit Code 0.
2. **Kondisi Basis Data Utama Prima:** Database `madani_infosphere` memiliki 14 tabel lengkap, 5 dokumen aktif, 5 pengguna aktif, 6 relasi tag, dan 3.444 indeks token. Kolom `deleted_at`, `deleted_by`, FK `fk_documents_deleted_by`, serta indeks `idx_documents_deleted_at` terverifikasi **belum ada** (baseline bersih).
3. **Backup Terbaru Berhasil Dibuat:** Backup penuh `backup_pre_revision1_20261031_163609.sql` (194.494 bytes) berhasil digenerate menggunakan `mysqldump` resmi MariaDB 10.4.32 dengan Exit Code 0, memuat 14 tabel dan seluruh data eksisting. File backup historis `backup_pre_tahap1_20261030.sql` tetap utuh.
4. **Integritas File Migrasi Terjamin:** File `backend/migrations/20261031_001_add_soft_delete_to_documents.sql` memiliki checksum SHA-256 identik dengan file yang sukses diuji pada rehearsal.
5. **Verdik Kesiapan:** **READY FOR MIGRATION (PASS)**. Database utama dinyatakan sepenuhnya siap dan aman untuk menerima eksekusi migrasi UP setelah persetujuan eksplisit operator.

---

## 2. REHEARSAL EXIT CODE INVESTIGATION

### 2.1 Kronologi & Perbandingan Perintah
Pada pelaksanaan rehearsal sebelumnya, terdapat dua percobaan eksekusi:

- **Percobaan 1 (Gagal — Exit Code 1):**
  ```powershell
  & "C:\xampp\mysql\bin\mysql.exe" -u root madani_infosphere_backup_test < backend/migrations/20261031_001_add_soft_delete_to_documents.sql
  ```
  *Pesan Kesalahan Aktual:*
  ```text
  At line:1 char:72
  + ... \mysql\bin\mysql.exe" -u root madani_infosphere_backup_test < backend ...
  +                                                                 ~
  The '<' operator is reserved for future use.
      + CategoryInfo          : ParserError: (:) [], ParentContainsErrorRecordException
      + FullyQualifiedErrorId : RedirectionNotSupported
  ```

- **Percobaan 2 & 3 (Berhasil — Exit Code 0):**
  ```powershell
  cmd.exe /c "C:\xampp\mysql\bin\mysql.exe -u root madani_infosphere_backup_test < backend\migrations\20261031_001_add_soft_delete_to_documents.sql"
  ```
  *Hasil:* Selesai seketika dengan Exit Code 0, tanpa peringatan atau galat engine.

### 2.2 Analisis Akar Penyebab (Root Cause Analysis)
1. **Bukan Kegagalan Engine MariaDB:** Binary `mysql.exe` sama sekali **belum sempat dijalankan** pada Percobaan 1.
2. **Karakteristik Shell PowerShell:** Dalam arsitektur Windows PowerShell (versi 5.1 s/d 7.x), simbol `<` adalah reserved token dan operasi input redirection via `<` dinonaktifkan oleh parser shell (`RedirectionNotSupported`). Begitu PowerShell membaca karakter `<` pada baris perintah, parser langsung melemparkan exception terminasi sebelum child process dibentuk.
3. **Solusi Standar Windows:** `cmd.exe` mendukung operasi I/O redirection `<` secara native. Dengan memanggil `cmd.exe /c "mysql ... < file.sql"`, isi file dialirkan melalui `stdin` ke proses `mysql.exe` secara sempurna.
4. **Status Keberhasilan Migrasi Rehearsal:** Pada database `madani_infosphere_backup_test`, migrasi telah terbukti **100% diterapkan dengan sukses** (kolom, foreign key, dan indeks terbentuk dan terverifikasi via `SHOW CREATE TABLE` dan kueri `information_schema`).

*Status Investigasi: **PASS (RESOLVED)***

---

## 3. MAIN DATABASE ENVIRONMENT (`madani_infosphere`)

Pemeriksaan lingkungan koneksi langsung (read-only):

| Komponen Lingkungan | Nilai Aktual Terverifikasi | Status |
|---|---|:---:|
| **DBMS Version** | `10.4.32-MariaDB` | PASS |
| **Connection Port** | `3306` (Localhost) | PASS |
| **Active Database** | `madani_infosphere` (via `SELECT DATABASE()`) | PASS |
| **Storage Engine** | InnoDB (Per-table tablespaces) | PASS |
| **Default Collation** | `utf8mb4_unicode_ci` | PASS |
| **Timezone Standar** | `+00:00` (UTC) | PASS |

*Status Lingkungan: **PASS***

---

## 4. MAIN DATABASE BASELINE (KONDISI EKSISTING AKTUAL)

Kondisi aktual basis data utama `madani_infosphere` per 31 Oktober 2026 pukul 16:35 WIB:

```sql
SELECT DATABASE() AS main_db;
SELECT COUNT(*) AS total_tables FROM information_schema.tables WHERE table_schema = 'madani_infosphere';
SELECT COUNT(*) AS total_documents FROM documents;
SELECT COUNT(*) AS total_users FROM users;
SELECT COUNT(*) AS total_document_tags FROM document_tags;
SELECT COUNT(*) AS total_document_index FROM document_index;
```

### 4.1 Ringkasan Metrik Data Eksisting

| Entitas Data | Jumlah Baris Baseline | Keterangan Verifikasi |
|---|:---:|---|
| **Total Tabel** | **14 tabel** | Lengkap seluruh modul aplikasi |
| **Tabel `documents`** | **5 dokumen** | Seluruhnya aktif, belum ada penanda soft delete |
| **Tabel `users`** | **5 pengguna** | 1 Super Admin (`user_id = 1`), 1 Admin, 3 Staff |
| **Tabel `document_tags`** | **6 baris** | Relasi tag-dokumen utuh |
| **Tabel `document_index`** | **3.444 baris** | Indeks token TF-IDF utuh |
| **Tabel `sessions`** | **14 baris** | Sesi pengguna aktif |

### 4.2 Daftar Dokumen Baseline Aktual
1. `ID: 156` — *Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat Kalimantan* (Modul: `program`, uploader: `user_id = 12`)
2. `ID: 238` — *Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur pada Bencana Karhutla* (Modul: `program`, uploader: `user_id = 11`)
3. `ID: 240` — *Solusi Strategis Mitra Pembangunan Hijau di Quartal 4 Tahun 2025* (Modul: `program`, uploader: `user_id = 11`)
4. `ID: 297` — *[SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan Acara Non-Formal pada Tahun 2026 di Yayasan Madani* (Modul: `sop`, uploader: `user_id = 11`)
5. `ID: 298` — *Dokumen Pelaksanaan Ramah Gambut untuk Masyarakat Wilayah Pesisir* (Modul: `knowledge_center`, uploader: `user_id = 11`)

### 4.3 Verifikasi Ketiadaan Objek Soft Delete pada Database Utama
Kueri verifikasi:
```sql
SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = 'madani_infosphere' AND table_name = 'documents' AND column_name IN ('deleted_at', 'deleted_by');
SELECT CONSTRAINT_NAME FROM information_schema.table_constraints WHERE table_schema = 'madani_infosphere' AND table_name = 'documents' AND constraint_name = 'fk_documents_deleted_by';
SELECT INDEX_NAME FROM information_schema.statistics WHERE table_schema = 'madani_infosphere' AND table_name = 'documents' AND index_name = 'idx_documents_deleted_at';
```
Hasil:
- `deleted_at`: 0 baris (BELUM ADA)
- `deleted_by`: 0 baris (BELUM ADA)
- `fk_documents_deleted_by`: 0 baris (BELUM ADA)
- `idx_documents_deleted_at`: 0 baris (BELUM ADA)

*Status Baseline: **PASS (BERSIH DARI PERUBAHAN)***

---

## 5. FRESH BACKUP RESULT (HASIL CADANGAN TERBARU)

### 5.1 Informasi File Backup Terbaru
- **File Name:** `backup_pre_revision1_20261031_163609.sql`
- **Lokasi:** Root direktori repository (`D:\Kuliah Rama\Skripsi\madani-infosphere\`)
- **Ukuran File:** **194.494 bytes**
- **Waktu Pembuatan:** 31 Oktober 2026, 16:36:23 WIB
- **Tool:** `mysqldump.exe Ver 10.19 Distrib 10.4.32-MariaDB`
- **Perintah Eksekusi:**
  ```powershell
  cmd.exe /c "C:\xampp\mysql\bin\mysqldump.exe -u root madani_infosphere > backup_pre_revision1_20261031_163609.sql"
  ```
- **Exit Code:** `0` (Zero error, zero warning)

### 5.2 Verifikasi Kelayakan File Dump
1. **Header Dump:**
   ```text
   -- MariaDB dump 10.19  Distrib 10.4.32-MariaDB, for Win64 (AMD64)
   -- Host: localhost    Database: madani_infosphere
   -- Server version     10.4.32-MariaDB
   ```
2. **Footer Dump:**
   ```text
   -- Dump completed on 2026-10-31 16:36:23
   ```
3. **Cakupan Tabel:** Terverifikasi memuat `CREATE TABLE` untuk ke-14 tabel lengkap.
4. **Cakupan Data:** Terverifikasi memuat baris `INSERT INTO` untuk seluruh tabel berdata, termasuk 5 baris dokumen aktif dan 5 baris pengguna aktif.
5. **Preservasi Backup Lama:** File `backup_pre_tahap1_20261030.sql` (194.366 bytes) tetap ada dan utuh di root repository.

*Status Backup: **PASS (LENGKAP & VALID)***

---

## 6. MIGRATION FILE INTEGRITY (INTEGRITAS FILE MIGRASI)

Pemeriksaan integritas terhadap file migrasi:

| Parameter Integritas | Nilai Terverifikasi | Status |
|---|---|:---:|
| **File Path** | `backend/migrations/20261031_001_add_soft_delete_to_documents.sql` | PASS |
| **Checksum SHA-256** | `F558661EFF563F47ABB6DD9B87D77C7A78F92EE8B634D69EAE88C2B9BFF96FB4` | PASS |
| **Total Baris** | 130 baris | PASS |
| **Kesesuaian Blueprint** | Kolom `deleted_at`, `deleted_by`, FK `ON DELETE SET NULL`, Index B-Tree | PASS |
| **Status Source Code** | 0 file kode aplikasi dimodifikasi | PASS |
| **Status Git** | Bersih dari operasi mutatif (`add`, `commit`, `push`) | PASS |

*Status Integritas File: **PASS***

---

## 7. RISK ASSESSMENT (PENILAIAN RISIKO SEBELUM EKSEKUSI UTAMA)

| No | Potensi Risiko | Tingkat Risiko | Mitigasi yang Telah Diterapkan |
|---|---|:---:|---|
| 1 | **Kegagalan Parser Shell** | LOW | Menggunakan perintah eksekusi resmi via `cmd.exe /c` yang terbukti sukses pada rehearsal (menghindari operator `<` di PowerShell). |
| 2 | **Interferensi / Kerusakan Data Dokumen** | LOW | Kolom baru berstatus `DEFAULT NULL`, tidak ada kueri DML yang memodifikasi baris dokumen eksisting. |
| 3 | **Kegagalan Foreign Key** | LOW | Tipe data `deleted_by INT(11)` cocok persis dengan `users.user_id INT(11)`. Tabel `users` telah memiliki 5 user valid. |
| 4 | **Bencana Kehilangan Data (Disaster Recovery)** | VERY LOW | Tersedia 2 lapis cadangan: backup terbaru `backup_pre_revision1_20261031_163609.sql` dan backup historis `backup_pre_tahap1_20261030.sql`. |

---

## 8. READINESS VERDICT

| Kriteria Evaluasi Kesiapan | Standar yang Diharapkan | Hasil Aktual | Status |
|---|---|---|:---:|
| **Hasil Rehearsal Pengujian** | 100% PASS, Idempoten | 2x eksekusi sukses di `madani_infosphere_backup_test` | **PASS** |
| **Investigasi Exit Code 1** | Akar masalah teridentifikasi pasti | Terbukti galat parser PowerShell (`<`), bukan MariaDB | **PASS** |
| **Status Database Utama** | Sehat, bersih dari objek baru | 14 tabel, 5 dokumen utuh, 0 kolom baru | **PASS** |
| **Ketersediaan Backup Valid** | Exit code 0, ukuran wajar, utuh | `backup_pre_revision1_20261031_163609.sql` (194.494 B) | **PASS** |
| **Integritas File Migrasi** | Identik dengan uji coba | SHA-256 match, 130 baris utuh | **PASS** |

> [!TIP]
> **VERDIK KESIAPAN: READY FOR MIGRATION (PASS 100%)**  
> Database utama `madani_infosphere` dinyatakan dalam kondisi **siap sepenuhnya dan aman** untuk dieksekusi dengan script migrasi `backend/migrations/20261031_001_add_soft_delete_to_documents.sql`.

---

## 9. RECOMMENDED NEXT STEP (METODE EKSEKUSI RESMI)

Perintah resmi yang direkomendasikan untuk eksekusi migrasi pada database utama (dijalankan setelah persetujuan eksplisit):

```powershell
cmd.exe /c "C:\xampp\mysql\bin\mysql.exe -u root madani_infosphere < backend\migrations\20261031_001_add_soft_delete_to_documents.sql"
```

Dilanjutkan verifikasi pasca-eksekusi:
```sql
SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE, COLUMN_DEFAULT 
FROM information_schema.columns 
WHERE table_schema = 'madani_infosphere' AND table_name = 'documents' 
  AND column_name IN ('deleted_at', 'deleted_by');

SELECT COUNT(*) AS total_docs, SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS active_docs 
FROM documents;
```

---

> [!IMPORTANT]
> ### 🛑 STOP CONDITION DIPATUHI
> Seluruh pemeriksaan kesiapan telah selesai dan cadangan terbaru telah berhasil dibuat.
> 
> Sesuai batasan operasional:
> - **TIDAK ADA** migrasi UP yang dijalankan pada `madani_infosphere`.
> - **TIDAK ADA** migrasi DOWN yang dijalankan.
> - **TIDAK ADA** modifikasi pada database atau source code.
> 
> **Sistem berhenti di sini untuk menunggu persetujuan eksplisit Anda sebelum mengeksekusi migrasi pada database utama `madani_infosphere`.**

