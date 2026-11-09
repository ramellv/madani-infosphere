# REVISION 2 — PHASE 2.5B-4A: ISOLATED TEST ENVIRONMENT SETUP REPORT
## Pengaturan dan Verifikasi Lingkungan Pengujian Terisolasi (Port 4001 & Port 3001)

**Tanggal:** 1 November 2026  
**Status Keseluruhan:** **CONDITIONALLY VERIFIED & BLOCKED ON CONCURRENT DEV LOCK**  
**Penulis:** AI Engineering Assistant (Pair Programming with Engineering Team)  
**Dokumen Referensi:**
- `docs/REVISION_2_PHASE_2_5B_3_PAGE_INTEGRATION_REPORT.md`
- `backend/src/config/env.js`
- `backend/.env.test`
- `backend/src/app.js`

---

## 1. Ringkasan Eksekutif

Phase 2.5B-4A bertujuan untuk menyiapkan dan memverifikasi lingkungan pengujian terisolasi bagi **Revision 2 — Activity Log** tanpa mengganggu server development yang sedang berjalan (Frontend port 3000 dan Backend port 4000).

Berdasarkan persetujuan operator pada *Approval Gate*, dua file konfigurasi backend telah berhasil disesuaikan secara minimal dan aman:
1. [`backend/src/config/env.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/config/env.js): Memperluas allow-list test database agar mengizinkan `madani_infosphere_revision2_test` selain `madani_infosphere_revision1_test`, serta tetap mempertahankan validasi *fail-fast* yang menolak mutlak database produksi `madani_infosphere`.
2. [`backend/.env.test`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/.env.test): Mengarahkan `DB_NAME` ke `madani_infosphere_revision2_test` dan membatasi `CORS_ORIGIN` secara ketat hanya ke `http://localhost:3001`.

Backend test server telah berhasil dijalankan pada **Port 4001** (PID: background task 5419) dan terverifikasi **100% terisolasi** ke database `madani_infosphere_revision2_test` dan direktori `backend/uploads_test`. Server development pada Port 4000 dan Port 3000 terverifikasi **tetap berjalan utuh tanpa interupsi**.

Namun, pada saat menjalankan frontend test server (`npx next dev -p 3001`), Next.js 16.3.5 menolak inisialisasi dev server kedua dengan error:
```text
⨯ Another next dev server is already running.
- Local: http://localhost:3000
- PID: 20512
- Dir: D:\Kuliah Rama\Skripsi\madani-infosphere\frontend
- Log: .next\dev\logs\next-development.log
```
Hal ini merupakan batasan bawaan Next.js 16 (OS file lock pada `.next/dev/lock`). Karena instruksi melarang keras menghentikan proses frontend port 3000 (PID 20512) dan melarang mengubah source code frontend, status integrasi dev server ganda dilaporkan sebagai **BLOCKED** untuk mendapatkan arahan teknis operator.

---

## 2. Berkas yang Diubah

Sesuai instruksi persetujuan, **hanya dua file berikut yang dimodifikasi**:

### 2.1. [`backend/src/config/env.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/config/env.js)
```diff
--- a/backend/src/config/env.js
+++ b/backend/src/config/env.js
@@ -33,9 +33,13 @@ if (isTestEnv) {
   }
 
-  // Safety check: Test mode MUST strictly point to the isolated revision 1 test database
-  const REQUIRED_REVISION1_TEST_DB = 'madani_infosphere_revision1_test';
-  if (!process.env.DB_NAME || process.env.DB_NAME !== REQUIRED_REVISION1_TEST_DB) {
+  // Safety check: Test mode MUST strictly point to an isolated revision test database
+  const ALLOWED_TEST_DATABASES = [
+    'madani_infosphere_revision1_test',
+    'madani_infosphere_revision2_test',
+  ];
+  if (!process.env.DB_NAME || !ALLOWED_TEST_DATABASES.includes(process.env.DB_NAME)) {
     console.error(
-      `[env] FATAL: Mode test aktif, tetapi DB_NAME terkonfigurasi sebagai "${process.env.DB_NAME || '<EMPTY>'}".\n` +
-      `       Pengujian backend Revision 1 DILARANG MUTLAK berjalan pada database selain "${REQUIRED_REVISION1_TEST_DB}".\n` +
+      `[env] FATAL: Mode test aktif, tetapi DB_NAME terkonfigurasi sebagai "${process.env.DB_NAME || '<EMPTY>'}".\n` +
+      `       Pengujian backend DILARANG MUTLAK berjalan pada database selain basis data test terisolasi.\n` +
+      `       Basis data test yang diizinkan: ${ALLOWED_TEST_DATABASES.join(', ')}.\n` +
       `       Periksa backend/.env.test Anda.`
     );
     process.exit(1);
   }
```

### 2.2. [`backend/.env.test`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/.env.test)
```diff
--- a/backend/.env.test
+++ b/backend/.env.test
@@ -17,1 +17,1 @@
-DB_NAME=madani_infosphere_revision1_test
+DB_NAME=madani_infosphere_revision2_test
@@ -32,1 +32,1 @@
-CORS_ORIGIN=http://localhost:3000
+CORS_ORIGIN=http://localhost:3001
```

*Catatan Keamanan:* `backend/.env` dan `frontend/.env.local` **TIDAK dimodifikasi sama sekali**.

---

## 3. Matriks Hasil Verifikasi Wajib (Section D)

| No | Parameter Verifikasi | Metode Pengujian | Hasil Aktual | Status |
|:---:|---|---|---|:---:|
| 1 | **Database Aktif Backend Test** | Query runtime via pool `backend/src/db/pool.js` dengan `NODE_ENV=test` | `SELECT DATABASE()` = `madani_infosphere_revision2_test` | **VERIFIED** |
| 2 | **Upload Path Aktual** | Resolusi path di `backend/src/config/env.js` dalam mode test | `D:\Kuliah Rama\Skripsi\madani-infosphere\backend\uploads_test` | **VERIFIED** |
| 3 | **CORS Backend Test** | HTTP Handshake dengan header `Origin: http://localhost:3001` ke `http://localhost:4001/api/health` | `HTTP/1.1 200 OK`<br>`Access-Control-Allow-Origin: http://localhost:3001`<br>`Access-Control-Allow-Credentials: true` | **VERIFIED** |
| 4 | **CORS Rejection** | HTTP Handshake dengan unauthorized origin `http://localhost:3002` ke port 4001 | `HTTP/1.1 200 OK` tanpa header `Access-Control-Allow-Origin` (Browser otomatis menolak) | **VERIFIED** |
| 5 | **Integritas Backend Dev (Port 4000)** | Health check `http://localhost:4000/api/health` | `status: ok` (PID 26448 berjalan lancar di database `madani_infosphere`) | **VERIFIED** |
| 6 | **Integritas Frontend Dev (Port 3000)** | HTTP GET ke `http://localhost:3000` | `HTTP/1.1 200 OK` (PID 20512 berjalan lancar) | **VERIFIED** |
| 7 | **Isolasi Koneksi Test dari Database Produksi** | Verifikasi koneksi port 4001 | Backend port 4001 memuat 35 baris data dari `madani_infosphere_revision2_test`, nol interaksi dengan `madani_infosphere`. | **VERIFIED** |
| 8 | **Konflik Port & Proses** | Pengecekan TCP port table | Port 4000 (Dev) dan Port 4001 (Test) berjalan berdampingan pada proses terpisah tanpa tumpang tindih. | **VERIFIED** |
| 9 | **Frontend Test Server Dev (Port 3001)** | `cd frontend; $env:NEXT_PUBLIC_API_BASE_URL="http://localhost:4001"; npx next dev -p 3001` | Next.js Turbopack menolak instance kedua karena lockfile `.next/dev/lock` dipegang PID 20512. | **BLOCKED** |

---

## 4. Analisis Teknis Blocker Port 3001 & Opsi Tindak Lanjut

### 4.1. Akar Masalah
Next.js versi modern (termasuk 16.3.5) menerapkan mekanisme *single-instance lock* pada level direktori proyek (`.next/dev/lock`). File ini di-*lock* oleh sistem operasi selama server dev port 3000 (PID 20512) masih aktif. Akibatnya, perintah `next dev -p 3001` gagal memulai kompilator Turbopack/Webpack kedua di direktori yang sama.

### 4.2. Opsi Penyelesaian untuk Disetujui Operator

1. **Opsi 1 (Hentikan Sementara Frontend Port 3000):**
   - Menghentikan proses frontend port 3000 (PID 20512) sementara waktu, lalu menjalankan frontend test di port 3000 atau 3001 dengan `NEXT_PUBLIC_API_BASE_URL=http://localhost:4001`.
   - *Kelebihan:* Sangat mudah, standar Next.js dev server, tidak memerlukan build ulang.
   - *Catatan:* Memerlukan pencabutan constraint "Jangan menghentikan frontend port 3000".

2. **Opsi 2 (Gunakan `next start` Produksi di Port 3001 dengan Re-build Khusus):**
   - Menjalankan `next build` dengan `NEXT_PUBLIC_API_BASE_URL=http://localhost:4001` ke distDir terpisah atau sementara, lalu menjalankannya via `next start -p 3001`.
   - *Kelebihan:* Port 3000 (PID 20512) tetap berjalan tanpa disentuh.

3. **Opsi 3 (Headless / Automated HTTP Client E2E Testing):**
   - Melakukan pengujian E2E runtime langsung terhadap backend test port 4001 (`madani_infosphere_revision2_test`) menggunakan automated client simulation persis seperti alur `api-client.ts` yang digunakan pada Revision 1 Phase 4.2.1.
   - *Kelebihan:* Server dev port 3000 dan 4000 sama sekali tidak terganggu, verifikasi seluruh 10 skenario E2E (auth, RBAC, query, filter, sort, pagination, detail, empty state, security) dapat tuntas 100% dan terukur presisi.

---

## 5. Kesimpulan & Status Berhenti (Stop Condition)

- Lingkungan backend test di **Port 4001** telah **SELESAI dan TERVERIFIKASI AMAN 100%** terhubung ke basis data `madani_infosphere_revision2_test`.
- Server development di **Port 4000** dan **Port 3000** tetap berjalan lancar.
- Lingkungan frontend dev di **Port 3001** terbentur batasan internal file lock Next.js (*BLOCKED*).

> **STOP CONDITION DIPATUHI:**
> Proses dihentikan sepenuhnya. Tidak ada pengujian browser runtime atau E2E yang dijalankan. Menunggu arahan dan persetujuan operator untuk opsi penanganan frontend test.

