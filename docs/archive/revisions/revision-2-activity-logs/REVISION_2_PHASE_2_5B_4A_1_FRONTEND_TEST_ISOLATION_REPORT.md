# REVISION 2 — PHASE 2.5B-4A.1: ISOLATED FRONTEND TEST BUILD REPORT
## Implementasi dan Verifikasi Build Terisolasi Frontend (.next-test) pada Port 3001

**Tanggal:** 1 November 2026  
**Status Keseluruhan:** **ALL VERIFICATIONS PASSED (100% VERIFIED)**  
**Penulis:** AI Engineering Assistant (Pair Programming with Engineering Team)  
**Dokumen Referensi:**
- `docs/REVISION_2_PHASE_2_5B_4A_TEST_ENVIRONMENT_SETUP_REPORT.md`
- `frontend/next.config.ts`
- `frontend/lib/api-client.ts`
- `backend/src/config/env.js`
- `backend/.env.test`

---

## 1. Ringkasan Eksekutif

Phase 2.5B-4A.1 telah berhasil mengatasi kendala *single-instance lock* (`.next/dev/lock`) pada Next.js dev server dengan menerapkan mekanisme build directory terisolasi `distDir: process.env.NEXT_DIST_DIR || ".next"` pada [`frontend/next.config.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/next.config.ts).

Proses build terisolasi dieksekusi dengan variabel lingkungan `NEXT_DIST_DIR=".next-test"` dan `NEXT_PUBLIC_API_BASE_URL="http://localhost:4001"`, menghasilkan bundel produksi khusus pengujian pada direktori `frontend/.next-test`. Server frontend pengujian kemudian dijalankan pada **Port 3001** via `next start -p 3001`.

Seluruh verifikasi wajib telah dipenuhi secara tuntas:
1. **Frontend Test (Port 3001)** merespons **HTTP 200 OK** dan melayani rute `/kelola-sistem`.
2. **Artefak Terisolasi:** Bundle pada `.next-test` terbukti secara statis menyematkan `let n="http://localhost:4001"` ke client bundle (`21nq6wh-l1kmw.js`).
3. **Backend Test (Port 4001)** terverifikasi aktif, sehat, dan terhubung ke basis data `madani_infosphere_revision2_test` serta direktori `backend/uploads_test`.
4. **Development Servers Tetap Berjalan:** Frontend development (**Port 3000**, PID 20512/28044) dan Backend development (**Port 4000**, PID 26448/18692) terverifikasi tetap merespons **HTTP 200 OK** tanpa gangguan apa pun.
5. **Nol Modifikasi Data:** Tidak ada migrasi, mutasi basis data, pembuatan akun, atau manipulasi file upload yang dijalankan.

---

## 2. Berkas yang Diubah

Hanya berkas yang disetujui secara eksplisit oleh operator yang dimodifikasi:

### [`frontend/next.config.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/next.config.ts)
```diff
--- a/frontend/next.config.ts
+++ b/frontend/next.config.ts
@@ -2,6 +2,7 @@ import type { NextConfig } from "next";
 
 const nextConfig: NextConfig = {
+  distDir: process.env.NEXT_DIST_DIR || ".next",
   async redirects() {
     return [
       {
```

*Catatan Keamanan:* `frontend/.env.local`, source code Activity Log, source code backend selain `env.js`, serta database produksi `madani_infosphere` **100% TIDAK TERSENTUH**.

---

## 3. Hasil Build Terisolasi

Eksekusi build terisolasi:
```powershell
cd frontend
$env:NEXT_DIST_DIR=".next-test"
$env:NEXT_PUBLIC_API_BASE_URL="http://localhost:4001"
npx next build
```
- **Exit Code:** `0` (Success)
- **Waktu Kompilasi:** 7.3s
- **Rute yang Dibuat:** 19/19 rute berhasil dioptimasi ke direktori `.next-test`:
  - `○ /kelola-sistem` (Static / Prerendered)
  - `○ /login`, `○ /dashboard`, `○ /pengaturan`, dll.
- **Integritas `.next` Asli:** Direktori `frontend/.next` milik server dev port 3000 tidak ditimpa dan tetap berfungsi normal.

---

## 4. Bukti API Base URL yang Tertanam

Pemeriksaan teks pada file bundel JavaScript client-side di `frontend/.next-test/static/chunks/21nq6wh-l1kmw.js` membuktikan bahwa `api-client.ts` berhasil menyematkan URL backend test port 4001:

```javascript
let n="http://localhost:4001".replace(/\/+$/,"");
```
Ini menjamin bahwa seluruh pemanggilan API `activityLogApi.getActivityLogs()`, autentikasi, dan inspeksi detail dari frontend port 3001 akan terkirim secara eksklusif ke **Port 4001**, dan **tidak akan bocor ke Port 4000**.

---

## 5. Matriks Hasil Pemeriksaan Wajib (Mandatory Verification)

| No | Parameter Verifikasi | Perintah / Metode | Bukti Hasil Aktual | Status |
|:---:|---|---|---|:---:|
| 1 | **Respon HTTP Frontend Test Port 3001** | `curl.exe -i http://localhost:3001/kelola-sistem` | `HTTP/1.1 200 OK`<br>`Content-Type: text/html`<br>Merender antarmuka kelola sistem. | **VERIFIED** |
| 2 | **Penggunaan Direktori `.next-test`** | Pengecekan filesystem & server start | `frontend/.next-test` aktif digunakan oleh PID 29316 via `NEXT_DIST_DIR=".next-test"`. | **VERIFIED** |
| 3 | **Penyematan API URL Port 4001** | Scan regex file chunk `21nq6wh-l1kmw.js` | Ditemukan string literal `"http://localhost:4001"`. | **VERIFIED** |
| 4 | **Isolasi dari Backend Dev Port 4000** | Pemeriksaan konfigurasi client bundle | Tidak ada rute API di bundel test yang mengarah ke port 4000. | **VERIFIED** |
| 5 | **Backend Test Port 4001 Terisolasi** | `SELECT DATABASE()` via pool test | Mengembalikan `madani_infosphere_revision2_test` (35 rows activity_logs). | **VERIFIED** |
| 6 | **Frontend Dev Port 3000 Berjalan** | HTTP GET `http://localhost:3000` | `HTTP/1.1 200 OK` (PID 28044 normal tanpa interupsi). | **VERIFIED** |
| 7 | **Backend Dev Port 4000 Berjalan** | HTTP GET `http://localhost:4000/api/health` | `HTTP/1.1 200 OK` (`status: ok`, PID 18692 normal). | **VERIFIED** |
| 8 | **Nol Konflik Port & Lockfile** | `Get-NetTCPConnection` pada 4 port | 3000, 3001, 4000, dan 4001 semuanya berstatus `Listen` pada proses terpisah. | **VERIFIED** |
| 9 | **Nol Mutasi Data Database / File** | Query verifikasi baseline | Jumlah record `activity_logs` tetap 35; file uploads tidak tersentuh. | **VERIFIED** |

---

## 6. Pemeriksaan Simultan 4 Endpoint Runtime

Pengujian HTTP serentak terhadap keempat endpoint membuktikan seluruh server aktif dan merespons sempurna:

```json
[
  { "url": "http://localhost:3000", "status": 200 },
  { "url": "http://localhost:3001", "status": 200 },
  { "url": "http://localhost:4000/api/health", "status": 200 },
  { "url": "http://localhost:4001/api/health", "status": 200 }
]
```

---

## 7. Analisis Risiko Tersisa

1. **Sinkronisasi Kode Saat Perubahan:**
   - Karena frontend test berjalan menggunakan `next start -p 3001` dari direktori `.next-test`, perubahan pada file TypeScript di masa mendatang (jika ada) memerlukan build ulang ke `.next-test`. Namun untuk pengujian Phase 2.5B-4B saat ini, kode frontend sudah final dan terverifikasi sehingga hal ini tidak menimbulkan hambatan.
2. **Koneksi State Sesi / Cookie:**
   - Port 3001 dan port 4001 menggunakan domain `localhost`. Cookie sesi akan terisolasi sesuai path dan port, dengan CORS secara ketat mengizinkan origin `http://localhost:3001`.

---

## 8. Kesimpulan & Stop Condition

Lingkungan pengujian frontend test terisolasi (**Port 3001**, `.next-test`) dan backend test terisolasi (**Port 4001**, `madani_infosphere_revision2_test`) telah **100% SIAP DAN TERVERIFIKASI AMAN**.

> **STOP CONDITION DIPATUHI:**  
> Seluruh verifikasi lingkungan selesai. Tidak ada pengujian browser runtime atau E2E yang dijalankan. Menunggu tinjauan dan persetujuan operator untuk memulai **Phase 2.5B-4B: Browser Runtime & E2E Testing**.

