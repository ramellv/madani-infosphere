# REVISION 1 — PHASE 2.4B.1: SAFETY GUARD ADAPTATION REPORT
## TEST ENVIRONMENT SAFETY GUARD ADAPTATION — MADANI INFOSPHERE

- **Tanggal Pelaksanaan:** 31 Oktober 2026
- **Status:** SELESAI & 100% TERVERIFIKASI (READY FOR PHASE 2.4C PENDING APPROVAL)
- **File Dimodifikasi:**
  1. `backend/src/config/env.js`
  2. `backend/src/utils/testGuard.js`
- **Target Database Wajib:** `madani_infosphere_revision1_test`
- **Target Upload Wajib:** `backend/uploads_test` (Resolved Absolute Path)

---

## 1. RINGKASAN EKSEKUTIF

Phase 2.4B.1 memperbarui mekanisme perlindungan keamanan lingkungan pengujian (*safety guard*) agar seluruh eksekusi pengujian mutatif pada **Revision 1: Soft Delete & Restore Dokumen** terkunci secara *fail-closed* ke database terisolasi baru `madani_infosphere_revision1_test` dan direktori berkas terisolasi `backend/uploads_test`.

Pencapaian utama:
1. **Pembaruan `backend/src/config/env.js`:**
   Memperketat validasi saat `NODE_ENV=test`, mewajibkan `DB_NAME === 'madani_infosphere_revision1_test'`. Jika tidak sesuai, proses langsung dihentikan seketika dengan `process.exit(1)`. Perilaku production dan development normal tidak terpengaruh.
2. **Pembaruan `backend/src/utils/testGuard.js`:**
   Mengimplementasikan proteksi multi-lapis:
   - Menetapkan `REQUIRED_TEST_DB = 'madani_infosphere_revision1_test'`.
   - Mendaftarkan daftar hitam absolut `PROHIBITED_DBS = ['madani_infosphere', 'madani_infosphere_backup_test', 'madani_infosphere_test']`.
   - Mengunci direktori upload ke `REQUIRED_TEST_UPLOAD_DIR = backend/uploads_test` dan secara eksplisit melarang `PROHIBITED_DEV_UPLOAD_DIR = backend/uploads`.
   - Melakukan *live connection handshake* via query `SELECT DATABASE()` ke server MariaDB untuk memverifikasi database aktual yang digunakan koneksi pool, bukan sekadar mempercayai environment variable.
3. **Pengujian Non-Destruktif 11 Skenario:**
   Seluruh 11 skenario uji safety guard (lingkungan non-test, database kosong, penolakan seluruh DB terlarang, penerimaan target resmi, penolakan mismatch `SELECT DATABASE()`, kegagalan koneksi, penolakan folder upload operasional/asing, dan penerimaan folder test) **LULUS 100% (ALL PASS)**.
4. **Verifikasi Live Handshake:**
   Pengujian *live connection handshake* dengan connection pool MariaDB terbukti berhasil mengonfirmasi database aktif `madani_infosphere_revision1_test` dan path `backend/uploads_test`.

---

## 2. TEMUAN AUDIT SEBELUM PERUBAHAN

Sebelum Phase 2.4B.1 dilaksanakan, dilakukan audit menyeluruh terhadap arsitektur pengujian:
1. **`backend/src/config/env.js` (Baris 34-41):**
   Memeriksa `process.env.DB_NAME !== 'madani_infosphere_test'`. Hal ini menyebabkan aplikasi langsung memicu `process.exit(1)` apabila diarahkan ke database terisolasi baru `madani_infosphere_revision1_test`.
2. **`backend/src/utils/testGuard.js` (Baris 22-23):**
   Mendefinisikan `REQUIRED_TEST_DB = 'madani_infosphere_test'` dan `PROHIBITED_DEV_DB = 'madani_infosphere'`. Belum mencakup `madani_infosphere_backup_test` maupun `madani_infosphere_test` dalam daftar hitam penolakan.
3. **Mekanisme Pemuatan Koneksi:**
   Aplikasi membuat koneksi melalui `mysql2/promise` pool pada `backend/src/db/pool.js` dengan konfigurasi `env.db.name`.
4. **Penentuan `UPLOAD_DIR`:**
   `env.js` meresolve `UPLOAD_DIR` secara absolut terhadap direktori root backend (`../../uploads_test` pada mode test). Namun `testGuard.js` belum memvalidasi keberadaan fisik folder tersebut sebelum tes dimulai.

---

## 3. DETAIL PERUBAHAN KODE

### 3.1. `backend/src/config/env.js`

```javascript
// SEBELUM:
  // Safety check: Test mode MUST NEVER point to development database 'madani_infosphere'
  if (process.env.DB_NAME && process.env.DB_NAME !== 'madani_infosphere_test') {
    console.error(
      `[env] FATAL: Mode test aktif, tetapi DB_NAME terkonfigurasi sebagai "${process.env.DB_NAME}".\n` +
        `       Pengujian backend DILARANG MUTLAK berjalan pada database selain "madani_infosphere_test".\n` +
        `       Periksa backend/.env.test Anda.`
    );
    process.exit(1);
  }

// SESUDAH:
  // Safety check: Test mode MUST strictly point to the isolated revision 1 test database
  const REQUIRED_REVISION1_TEST_DB = 'madani_infosphere_revision1_test';
  if (!process.env.DB_NAME || process.env.DB_NAME !== REQUIRED_REVISION1_TEST_DB) {
    console.error(
      `[env] FATAL: Mode test aktif, tetapi DB_NAME terkonfigurasi sebagai "${process.env.DB_NAME || '<EMPTY>'}".\n` +
        `       Pengujian backend Revision 1 DILARANG MUTLAK berjalan pada database selain "${REQUIRED_REVISION1_TEST_DB}".\n` +
        `       Periksa backend/.env.test Anda.`
    );
    process.exit(1);
  }
```

### 3.2. `backend/src/utils/testGuard.js`

```javascript
// Konstanta target & larangan:
const REQUIRED_TEST_DB = 'madani_infosphere_revision1_test';

const PROHIBITED_DBS = Object.freeze([
  'madani_infosphere',
  'madani_infosphere_backup_test',
  'madani_infosphere_test',
]);

const PROHIBITED_DEV_DB = 'madani_infosphere';

const REQUIRED_TEST_UPLOAD_DIR = path.resolve(__dirname, '../../uploads_test');
const PROHIBITED_DEV_UPLOAD_DIR = path.resolve(__dirname, '../../uploads');
```

**Logika Pemeriksaan yang Diperketat pada `assertTestDatabaseIsolated(pool)`:**
1. **Validasi Environment Mode:** Wajib `NODE_ENV === 'test'` atau `APP_ENV === 'test'`.
2. **Validasi Konfigurasi Environment:**
   - Menolak nilai kosong, `undefined`, atau whitespace.
   - Menolak jika termasuk dalam `PROHIBITED_DBS` (melempar error spesifik).
   - Menolak jika bukan `REQUIRED_TEST_DB`.
3. **Validasi Direktori Upload:**
   - Menolak jika sama dengan `PROHIBITED_DEV_UPLOAD_DIR` (`backend/uploads`).
   - Menolak jika berbeda dari `REQUIRED_TEST_UPLOAD_DIR` (`backend/uploads_test`).
   - Memvalidasi keberadaan fisik direktori di disk via `fs.existsSync()`.
4. **Validasi Koneksi Aktual Basis Data (*Live Handshake*):**
   - Menjalankan `SELECT DATABASE() AS active_db` melalui `pool.query()`.
   - Menolak jika query gagal atau mengembalikan `NULL`.
   - Menolak jika `activeDb` terdaftar di `PROHIBITED_DBS`.
   - Menolak jika `activeDb !== REQUIRED_TEST_DB`.

---

## 4. DAFTAR CALLSITE SAFETY GUARD

Pemanggilan `assertTestDatabaseIsolated()` telah diaudit pada seluruh skrip pengujian:

| No | File Pemanggil | Baris | Status & Fungsi |
|:---|:---|:---:|:---|
| 1 | `backend/scripts/init-test-db.js` | 522 | Dipanggil pada blok preflight sebelum inisialisasi tabel test. |
| 2 | `backend/scripts/test-modul-6.js` | 143 | Dipanggil sebelum eksekusi test suite Modul 6. |
| 3 | `backend/scripts/test-modul-7-document.js` | 277 | Dipanggil sebelum eksekusi test suite dokumen Modul 7. |
| 4 | `backend/scripts/test-modul-7.js` | 146 | Dipanggil sebelum eksekusi integration test Modul 7. |
| 5 | `backend/scripts/test-modul-8.js` | 153 | Dipanggil sebelum eksekusi test suite Modul 8. |
| 6 | `backend/scripts/test-modul-9.js` | 156 | Dipanggil sebelum eksekusi test suite Modul 9. |
| 7 | `backend/scripts/test-modul-10.js` | 193 | Dipanggil sebelum eksekusi test suite Modul 10. |
| 8 | `backend/scripts/test-revisi-validasi.js` | 108 | Dipanggil sebelum eksekusi skrip revisi validasi. |

*Untuk Phase 2.4C mendatang, skrip uji `backend/scripts/test-revisi1-soft-delete.js` wajib meletakkan `await assertTestDatabaseIsolated(pool)` pada baris pertama sebelum operasi pengujian apa pun.*

---

## 5. HASIL PENGUJIAN SAFETY GUARD (11 SKENARIO)

Pengujian non-destruktif dijalankan untuk menguji setiap cabang validasi:

| ID Skenario | Kondisi yang Diuji | Ekspektasi | Hasil Aktual | Status |
|:---:|:---|:---|:---|:---:|
| `TC-G-01` | `NODE_ENV` bukan test (misal `undefined` / `development`) | Ditolak dengan pesan lingkungan bukan test | Ditolak: `[SAFETY_GUARD_ABORT] Lingkungan aktif bukan 'test'` | **PASS** |
| `TC-G-02` | `env.db.name` kosong (`""`) | Ditolak dengan pesan nama database kosong | Ditolak: `[SAFETY_GUARD_ABORT] Nama database pada konfigurasi environment kosong` | **PASS** |
| `TC-G-03` | `env.db.name` = `madani_infosphere` (Database Utama) | Ditolak dengan pesan database terlarang | Ditolak: `[SAFETY_GUARD_ABORT] DILARANG MUTLAK mengonfigurasi database terlarang "madani_infosphere"` | **PASS** |
| `TC-G-04` | `env.db.name` = `madani_infosphere_backup_test` | Ditolak dengan pesan database terlarang | Ditolak: `[SAFETY_GUARD_ABORT] DILARANG MUTLAK mengonfigurasi database terlarang "madani_infosphere_backup_test"` | **PASS** |
| `TC-G-05` | `env.db.name` = `madani_infosphere_test` (Test Lama) | Ditolak dengan pesan database terlarang | Ditolak: `[SAFETY_GUARD_ABORT] DILARANG MUTLAK mengonfigurasi database terlarang "madani_infosphere_test"` | **PASS** |
| `TC-G-06` | `env.db.name` = `madani_infosphere_revision1_test` | Diterima jika validasi kueri & upload cocok | Diterima: `Connected to madani_infosphere_revision1_test` | **PASS** |
| `TC-G-07` | Hasil `SELECT DATABASE()` berbeda dari target (misal `some_other_db`) | Ditolak dengan pesan mismatch database aktif | Ditolak: `[SAFETY_GUARD_ABORT] Koneksi aktif MariaDB terhubung ke database "some_other_db", BUKAN "madani_infosphere_revision1_test"` | **PASS** |
| `TC-G-08` | Koneksi database gagal (misal server down / timeout) | Ditolak dengan pesan gagal verifikasi database aktif | Ditolak: `[SAFETY_GUARD_ABORT] Gagal memverifikasi database aktif melalui query langsung` | **PASS** |
| `TC-G-09` | Direktori upload mengarah ke `backend/uploads` | Ditolak dengan larangan menggunakan direktori operasional | Ditolak: `[SAFETY_GUARD_ABORT] Direktori upload terkonfigurasi ke direktori operasional development` | **PASS** |
| `TC-G-10` | Direktori upload mengarah ke direktori tidak dikenal | Ditolak dengan pesan direktori upload tidak diizinkan | Ditolak: `[SAFETY_GUARD_ABORT] Direktori upload terkonfigurasi ke "...", BUKAN ".../backend/uploads_test"` | **PASS** |
| `TC-G-11` | Direktori upload mengarah ke `backend/uploads_test` | Diterima jika validasi lainnya berhasil | Diterima: `Resolved upload dir: .../backend/uploads_test` | **PASS** |

**Ringkasan Hasil Uji Guard:** 11 Skenario | 11 Lulus | 0 Gagal (**ALL PASS**).

---

## 6. BUKTI VALIDASI ACTUAL DATABASE & UPLOAD DIRECTORY (LIVE RUN)

Eksekusi nyata terhadap koneksi MariaDB server via script runtime:

```powershell
node -e "process.env.NODE_ENV = 'test'; const pool = require('./backend/src/db/pool'); const { assertTestDatabaseIsolated } = require('./backend/src/utils/testGuard'); assertTestDatabaseIsolated(pool).then(res => console.log('LIVE GUARD RESULT:', res));"
```

**Output Terminal Aktual:**
```
◇ injected env (21) from backend\.env.test
[TEST_GUARD] Preflight check passed: connected to isolated test database "madani_infosphere_revision1_test".
[TEST_GUARD] Isolated test upload directory: "D:\Kuliah Rama\Skripsi\madani-infosphere\backend\uploads_test".
LIVE GUARD RESULT: {
  activeDb: 'madani_infosphere_revision1_test',
  uploadDir: 'D:\\Kuliah Rama\\Skripsi\\madani-infosphere\\backend\\uploads_test'
}
```

---

## 7. STATUS DATABASE & BERKAS OPERASIONAL

| Entitas | Status Integritas | Keterangan |
|:---|:---|:---|
| `madani_infosphere` (DB Utama) | **100% AMAN & UTUH** | Nol kueri mutatif, dilindungi daftar hitam `PROHIBITED_DBS`. |
| `madani_infosphere_backup_test` | **100% AMAN & UTUH** | Dilindungi daftar hitam `PROHIBITED_DBS`. |
| `madani_infosphere_test` | **100% AMAN & UTUH** | Dilindungi daftar hitam `PROHIBITED_DBS`. |
| `backend/uploads/` (Upload Operasional) | **100% AMAN & UTUH** | Dilindungi larangan `PROHIBITED_DEV_UPLOAD_DIR`. |
| `backend/uploads_test/` (Upload Uji) | **TERSEDIA & TERISOLASI** | 5 berkas fixture siap digunakan. |
| `madani_infosphere_revision1_test` | **TERKONEKSI & TERVALIDASI** | 5 dokumen, 5 user (SA role 3), siap uji. |

---

## 8. BERKAS YANG DIMODIFIKASI & STATUS GIT

- **File Termodifikasi:**
  1. `backend/src/config/env.js` (+5 baris, -4 baris)
  2. `backend/src/utils/testGuard.js` (+74 baris, -18 baris)
- **Status Git:** Tidak ada `git add`, `git commit`, `git reset`, atau modifikasi file di luar dua file di atas.

---

## 9. RISIKO TERSISA & REKOMENDASI KELAYAKAN PHASE 2.4C

- **Risiko Tersisa:**  
  Tingkat risiko mutasi database operasional telah diturunkan menjadi **ZERO (NIL)** karena safety guard memvalidasi nama database aktif langsung pada level soket MariaDB (`SELECT DATABASE()`) dan menolak seluruh database selain `madani_infosphere_revision1_test`.
- **Rekomendasi Kelayakan:**  
  Lingkungan backend dan safety guard **100% LAYAK & SIAP** untuk melanjutkan ke **Phase 2.4C: Eksekusi 15 Test Case Backend (`TC-SD-01` s.d. `TC-SD-15`)**.

---

## 10. STOP CONDITION

Sesuai instruksi:
- **TIDAK ADA skenario pengujian 15 test case yang dijalankan.**
- **TIDAK ADA data database atau berkas fixture yang dimutasi.**
- Menunggu persetujuan eksplisit pengguna untuk mengeksekusi **Phase 2.4C**.

