# PRD Madani Infosphere — v0.2 (Detail Modul 0 & Modul 1)

> **Status:** Final untuk Modul 0 (Fondasi) dan Modul 1 (Auth). Modul 2–11 masih berupa ringkasan (Bagian 5). Rev. 5 Okt 2026: pertanyaan Q-01–Q-10 sudah dijawab (Bagian 7).
> **Menggantikan:** `docs/prd-v0.1.md` untuk Bagian 1–3, 5–9. Aturan unggah dan pencarian (v0.1 §4.1–4.3) **tetap berlaku** sampai Modul 2/3 ditulis.
> **Sumber:** skripsi (Bab 1–4), `docs/schema.sql` (sumber kebenaran skema), `docs/keputusan-teknis.md`, mockup Login & Dashboard (Figma), gambar CDM/PDM.
> **Bahasa antarmuka:** Indonesia. Identifier kode dan API: Inggris.

**Penanda:**
- **[KEPUTUSAN]** = diputuskan di dokumen ini, diikuti oleh implementasi.
- **[ASUMSI]** = default sementara sampai dikonfirmasi (lihat Bagian 7).
- **[USULAN-SKEMA]** = perubahan `schema.sql` yang butuh persetujuan; **belum boleh diimplementasi**.
- Prioritas: Must / Should / Could. ID: `BR-` aturan bisnis, `AC-` acceptance criteria, `TC-` test case, `Q-` pertanyaan terbuka.

---

## 1. Konteks produk (ringkas)

### 1.1 Ringkasan

| | |
|---|---|
| Produk | Madani Infosphere — ECM internal Yayasan Madani Berkelanjutan |
| Masalah | Unggah dokumen rumit; pencarian hanya berdasarkan judul |
| Kontribusi inti | (1) Unggah disederhanakan (UCD), (2) Pencarian berbasis konten: TF-IDF + Cosine Similarity + PySastrawi |
| Pengguna | ±30 pengguna, 2 role: Admin, Staff |
| Pendekatan | RAD, pengerjaan per *vertical slice* (UI → API → DB) |
| Pengujian | Black Box (Tabel 3.3 skripsi, diperluas) + SUS (target rata-rata ≥ 68) |

### 1.2 Arsitektur

```
Browser ──► frontend (Next.js :3000) ──fetch + cookie──► backend (Express :4000) ──► MySQL
                                                              │                   └─► uploads/ (file storage lokal)
                                                              └──HTTP internal──► search-service (FastAPI :8000) ──► MySQL
```

Port di atas **[ASUMSI]**; semua lewat `.env`. `search-service` hanya dipanggil backend, tidak diakses browser.

### 1.3 Aktor dan hak akses

Hak akses ditentukan `users.role_id`. `division_id` hanya menunjukkan asal divisi, tidak memengaruhi kewenangan.

| Kemampuan | Admin | Staff |
|---|---|---|
| Login / Logout | ✅ | ✅ |
| Lihat & cari semua dokumen | ✅ | ✅ |
| Unggah dokumen | ✅ | ✅ |
| Edit dokumen | ✅ semua **[ASUMSI]** | ✅ milik sendiri |
| Hapus dokumen | ✅ **[ASUMSI]** | ❌ |
| Kelola User & Role, Kategori & Tag, Contact Person | ✅ | ❌ |
| Lihat widget "What's up Madani" | ✅ | ✅ |

### 1.4 Navigasi final (dari mockup)

| | Admin | Staff |
|---|---|---|
| Navbar atas | Dashboard · SOP & Guidelines · Program · Knowledge Center | Sama |
| Dropdown avatar | Pengaturan · **Kelola Sistem** · **Kelola Contact Person** · Keluar | Pengaturan · Keluar |

Dashboard identik untuk kedua role; pembeda hak akses hanya di dropdown avatar.

**Rute frontend [KEPUTUSAN]:**

| Menu | Rute | Akses |
|---|---|---|
| Login | `/login` | publik |
| Dashboard | `/dashboard` | login |
| SOP & Guidelines | `/sop` | login |
| Program | `/program` | login |
| Knowledge Center | `/knowledge-center` | login |
| Pengaturan | `/pengaturan` | login |
| Kelola Sistem | `/kelola-sistem` | Admin |
| Kelola Contact Person | `/kelola-contact-person` | Admin |
| Akses ditolak | `/403` | login |

`/` mengarahkan ke `/dashboard` (jika login) atau `/login`.

### 1.5 Design tokens

| Token | Hex | Pemakaian |
|---|---|---|
| `brand-brown` | `#805534` | Logo "MADANI" (halaman login); **tombol primer** (`--btn-primary-bg`, teks putih) |
| `brand-green-leaf` | `#88AE41` | Ikon daun logo |
| `brand-green-primary` | `#6FA84B` | Aksen dekoratif non-teks saja (mockup lama memakainya untuk tombol "Masuk"; lihat kontras di bawah) |
| `brand-green-dark` | `#366B14` | Judul navbar, tab aktif, tautan |
| `brand-green-hero` | `#436746` | Panel hero dashboard |
| `text-dark` | `#42493B` | Teks heading/isi |
| `bg-page` | `#F8FBEF` | Background halaman |

**Rasio kontras (WCAG, dihitung dari hex di atas):**

| Pasangan | Rasio | AA teks normal (4.5) |
|---|---|---|
| Putih di `#6FA84B` (tombol Masuk di mockup lama) | **2.85** | ❌ gagal (bahkan < 3.0) |
| Putih di `#366B14` | 6.42 | ✅ |
| Putih di `#436746` (hero) | 6.43 | ✅ |
| `#42493B` di `#F8FBEF` | 8.91 | ✅ |
| `#366B14` di `#F8FBEF` | 6.13 | ✅ |
| `#805534` di putih | 6.43 | ✅ |
| `#6FA84B` sebagai teks di putih | 2.85 | ❌ (jangan dipakai untuk teks/tautan) |
| `#42493B` di `#6FA84B` | 3.28 | ❌ (lolos hanya untuk teks besar) |

Skripsi §4.3.1 butir 3 menyebut UX "inklusif", jadi temuan ini relevan. **[KEPUTUSAN]** Q-01: tombol primer memakai bg `brand-brown` `#805534` + teks putih (**6.43:1**, lolos AA). Diimplementasi lewat satu token `--btn-primary-bg`. State hover/aktif diturunkan dengan menggelapkan token itu (mis. `color-mix(in srgb, var(--btn-primary-bg) 85%, black)`), bukan hex baru. `brand-green-primary` tidak dipakai untuk teks maupun tombol.

**Font:** Nobile (heading), Open Sans (body) **belum terverifikasi** dari Figma (Q-02). Implementasi lewat variabel `--font-heading` / `--font-body` agar penggantian satu baris.

---

## 2. Konvensi lintas modul

### 2.1 Konvensi API **[KEPUTUSAN]**

| Aspek | Aturan |
|---|---|
| Base path | `/api` |
| Format | JSON (`Content-Type: application/json`), kecuali unggah file (`multipart/form-data`, Modul 2) |
| Penamaan field | `snake_case`, mengikuti nama kolom DB |
| Waktu | ISO 8601 UTC (`2026-10-05T07:12:00.000Z`); tampilan di frontend dikonversi ke Asia/Jakarta |
| Sukses | `{ "data": <objek/array> }` (status 200/201) |
| Gagal | `{ "error": { "code": "<KODE>", "message": "<teks Indonesia>", "details": [ { "field": "...", "message": "..." } ] } }` (`details` opsional) |
| SQL | Hanya *parameterized query*; tidak ada konkatenasi string |

**Kode error:**

| Code | HTTP | Kapan |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Input tidak lolos validasi |
| `UNAUTHENTICATED` | 401 | Token akses tidak ada / tidak valid |
| `TOKEN_EXPIRED` | 401 | Token akses kedaluwarsa (klien boleh memanggil refresh) |
| `INVALID_CREDENTIALS` | 401 | Email/kata sandi salah |
| `SESSION_INVALID` | 401 | Refresh token tidak ada / tidak dikenal / kedaluwarsa |
| `ACCOUNT_INACTIVE` | 403 | `is_active = 0` |
| `FORBIDDEN` | 403 | Role tidak berhak |
| `NOT_FOUND` | 404 | Rute/sumber daya tidak ada |
| `RATE_LIMITED` | 429 | Terlalu banyak percobaan login |
| `INTERNAL_ERROR` | 500 | Kesalahan tak terduga (pesan generik, detail hanya di log server) |

### 2.2 Variabel lingkungan **[KEPUTUSAN]**

Setiap service punya `.env.example` (di-commit) dan `.env` (di-gitignore).

**backend**

| Variabel | Contoh / default | Catatan |
|---|---|---|
| `NODE_ENV` | `development` | |
| `PORT` | `4000` | |
| `DB_HOST` `DB_PORT` `DB_USER` `DB_PASSWORD` `DB_NAME` | `localhost` `3306` … `madani_infosphere` | |
| `JWT_ACCESS_SECRET` | string acak ≥ 32 karakter | wajib, tanpa default |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | |
| `BCRYPT_COST` | `10` | sama dengan seed (`$2a$10$…`) |
| `COOKIE_SECURE` | `false` (dev), `true` (prod) | |
| `COOKIE_SAMESITE` | `lax` | |
| `COOKIE_DOMAIN` | kosong | isi bila frontend & API beda subdomain |
| `CORS_ORIGIN` | `http://localhost:3000` | |
| `LOGIN_RATE_LIMIT_MAX` / `LOGIN_RATE_LIMIT_WINDOW_MIN` | `10` / `15` | |
| `UPLOAD_DIR` `MAX_UPLOAD_MB` `SEARCH_SERVICE_URL` | `./uploads` `25` `http://localhost:8000` | didefinisikan sekarang, dipakai Modul 2–3 |

**frontend:** `NEXT_PUBLIC_API_BASE_URL` (`http://localhost:4000/api`), `NEXT_PUBLIC_ADMIN_CONTACT_EMAIL` (Q-05).
**search-service:** `PORT`, `DB_*` (dipakai mulai Modul 3).

Backend **gagal start dengan pesan jelas** bila variabel wajib kosong.

### 2.3 Alur kerja

| Aspek | Aturan |
|---|---|
| Branch | `feat/modul-0-fondasi`, `feat/modul-1-auth`, dst; merge ke `main` setelah AC lulus |
| Commit | *Conventional Commits* (`feat:`, `fix:`, `chore:`, `docs:`) |
| Skema DB | Hanya `docs/schema.sql`. Perubahan skema = [USULAN-SKEMA] + persetujuan |
| Rahasia | Tidak ada secret di repo; `.env` di-gitignore |

### 2.4 Definition of Done per modul

1. Semua AC modul lulus (dicentang manual atau lewat tes otomatis).
2. Test case Black Box modul dijalankan dan hasilnya dicatat (sesuai/tidak sesuai).
3. Tidak ada `console.error`/warning React di alur utama.
4. README diperbarui (cara menjalankan, env baru).
5. Commit di branch modul, tanpa file `.env`.

---

## 3. Modul 0 — Fondasi

**Tujuan:** kerangka teknis dan visual yang dipakai ulang semua modul berikutnya. Tidak ada fitur pengguna di modul ini.
**Prioritas:** Must.

### 3.1 Struktur repo

```
/frontend        Next.js (TypeScript, Tailwind)
/backend         Express
/search-service  FastAPI (venv)
/docs            prd-v0.2.md, schema.sql, keputusan-teknis.md, design-tokens.md
README.md        cara menjalankan ketiga service + DB
```

### 3.2 Backend

**Struktur [KEPUTUSAN]** (alur: route → controller → service → repository):

```
backend/src/
  server.js            # listen + validasi env
  app.js               # susun middleware & rute
  config/env.js        # baca & validasi env
  db/pool.js           # mysql2/promise
  middleware/          # authenticate, requireRole, validate, errorHandler, notFound, rateLimit
  routes/ controllers/ services/ repositories/
  utils/               # appError, hash, tokens, cookies
backend/scripts/       # create-admin.js (Modul 1)
backend/tests/
```

**Paket [ASUMSI]:** `express`, `mysql2`, `dotenv`, `cors`, `helmet`, `morgan`, `cookie-parser`, `zod`, `bcryptjs`, `jsonwebtoken`, `express-rate-limit`; dev: `nodemon`, `jest`, `supertest`.

**Koneksi DB:**

| Aturan | Nilai |
|---|---|
| Pool | `connectionLimit: 10`, `charset: utf8mb4`, `timezone: 'Z'` |
| Zona waktu sesi MySQL | Pada event `connection` pool jalankan `SET time_zone = '+00:00'` agar `NOW()` = UTC. Wajib: `sessions.expires_at` bertipe `DATETIME` (tanpa zona) dan ditulis dari Node dalam UTC; tanpa ini perbandingan kedaluwarsa bisa meleset 7 jam |
| Query | Parameterized (`?`) |

**Middleware global (urutan):** `helmet` → `cors({ origin: CORS_ORIGIN, credentials: true })` → `express.json({ limit: '1mb' })` → `cookie-parser` → `morgan` → rute → `notFound` → `errorHandler`.

**Endpoint Modul 0:**

| Method | Path | Auth | Respons |
|---|---|---|---|
| GET | `/api/health` | — | `{ "data": { "status": "ok" } }` (tanpa sentuh DB) |
| GET | `/api/health-db` | — | Tetap seperti scaffold (sudah terverifikasi); boleh dirapikan ke format `data` |

**`errorHandler`:** objek `AppError(code, status, message, details)` → format error 2.1; error lain → `INTERNAL_ERROR` 500 dengan pesan generik "Terjadi kesalahan pada server."; stack trace hanya ke log.

### 3.3 Frontend

**Asumsi stack:** Next.js App Router + TypeScript + Tailwind **[ASUMSI]**; versi Tailwind mengikuti yang terpasang (v3: `tailwind.config`; v4: `@theme`).

**Route group:**

| Group | Isi | Layout |
|---|---|---|
| `(auth)` | `/login` | Layar terbagi dua, tanpa navbar/footer |
| `(app)` | semua halaman setelah login | `TopNavbar` + konten + `Footer` |

**Token CSS** didefinisikan di `globals.css` sebagai variabel (`--color-brand-brown`, … `--btn-primary-bg`, `--font-heading`, `--font-body`) lalu dipetakan ke Tailwind. Warna dipakai lewat token, tidak ada hex tertulis di komponen. Font dimuat lewat `next/font`.

**Komponen dasar yang dibangun di Modul 0:**

| Komponen | Spesifikasi |
|---|---|
| `TopNavbar` | Kiri: teks "Madani Infosphere" (hijau tua, tebal). Tengah: 4 menu (1.4); item aktif = teks hijau tua tebal + garis bawah. Kanan: ikon cari dan avatar (ikon notifikasi **tidak dirender**, Q-03). Latar `bg-page` |
| `AvatarMenu` | Avatar **inisial** nama (mockup memakai foto, tetapi tabel `users` tidak punya kolom foto). Dropdown: nama lengkap + nama role di bagian atas, lalu item sesuai 1.4. Navigasi keyboard (Enter/Esc/Panah), tutup saat klik di luar |
| `Footer` | "Madani Infosphere" · "© 2026 Madani Berkelanjutan." · Privacy Policy · Terms of Service · Help Center. Ketiga tautan **tidak punya halaman** → tampil sebagai teks non-tautan sampai ada kebutuhan (Q-06) |
| `Button` | Varian primer/sekunder/outline, state loading (spinner + `disabled`) |
| `TextField`, `PasswordField` | Label terhubung (`htmlFor`), pesan error di bawah field (`aria-describedby`), `PasswordField` dengan tombol tampil/sembunyi |
| `InlineAlert` | Varian error/info, `role="alert"` untuk error |
| `Toast` | Muncul 4 detik, `aria-live="polite"` |
| `ConfirmDialog` | Modal dengan *focus trap*, Esc menutup, fokus awal pada tombol batal |
| `PageContainer` | Lebar maks konten + gutter konsisten |
| `PlaceholderPage` | Judul halaman + teks "Halaman ini sedang dalam pengembangan." untuk rute modul yang belum dibangun |

**Perilaku ikon navbar di Modul 0–1 [KEPUTUSAN]:** ikon cari dirender sesuai mockup namun **nonaktif** (`aria-disabled`, tooltip "Segera hadir") dan diaktifkan di Modul 9. Ikon notifikasi **disembunyikan** karena fiturnya belum ada (Q-03).

**Halaman placeholder yang dibuat:** `/sop`, `/program`, `/knowledge-center`, `/pengaturan` (placeholder; diisi data diri di Modul 1), `/kelola-sistem`, `/kelola-contact-person`, `/403`.

**Responsif [KEPUTUSAN]:** target utama desktop ≥ 1280 px (mockup berukuran desktop). Layar 768–1279 px tidak boleh rusak (navbar tetap satu baris, konten menyesuaikan). Ponsel adalah *future improvement* (Q-07).

**Aksesibilitas dasar:** fokus terlihat di semua kontrol interaktif, semua input berlabel, kontras sesuai 1.5, dapat dioperasikan dengan keyboard.

### 3.4 Search-service

Tidak ada perubahan fungsi. `/health` tetap. Tambahkan `.env.example` dan catatan README: service ini tidak boleh dibuka ke publik.

### 3.5 Acceptance criteria Modul 0

| ID | Kriteria |
|---|---|
| AC-0.1 | `README.md` memuat langkah menjalankan DB, ketiga service, dan menyalin `.env.example` → `.env`; developer baru bisa menjalankan semuanya dengan mengikuti README saja |
| AC-0.2 | Backend menolak start dengan pesan jelas jika `DB_*` atau `JWT_ACCESS_SECRET` kosong |
| AC-0.3 | `GET /api/health` → 200 `{data:{status:"ok"}}`; `GET /api/health-db` → 200 saat MySQL hidup, 500 `INTERNAL_ERROR` generik saat MySQL mati |
| AC-0.4 | Rute tak dikenal (`GET /api/xyz`) → 404 `NOT_FOUND` berformat error 2.1 |
| AC-0.5 | Error tak tertangani di handler tidak membocorkan stack trace ke respons |
| AC-0.6 | `SELECT NOW()` lewat pool menghasilkan waktu UTC (zona sesi `+00:00`) |
| AC-0.7 | Request dari origin selain `CORS_ORIGIN` ditolak oleh CORS; dari `CORS_ORIGIN` dengan `credentials: 'include'` diterima |
| AC-0.8 | `TopNavbar`, `Footer`, `AvatarMenu` tampil sesuai mockup Dashboard pada 1280 px (judul navbar hijau tua, tab aktif bergaris bawah, 4 menu) |
| AC-0.9 | Tidak ada nilai warna hex di komponen; semua lewat token. Mengganti `--btn-primary-bg` mengubah semua tombol primer |
| AC-0.10 | Seluruh rute pada 1.4 dapat dibuka dan menampilkan placeholder (guard login dan role baru diuji di Modul 1) |
| AC-0.11 | `.env` tidak ada di git; `.env.example` ada untuk ketiga service |
| AC-0.12 | `AvatarMenu` dapat dibuka/ditutup lewat keyboard; `ConfirmDialog` menjebak fokus dan menutup dengan Esc |

### 3.6 Di luar Modul 0

Autentikasi, isi dashboard (statistik, dokumen terbaru, kalender), pencarian, dan semua CRUD.

---

## 4. Modul 1 — Auth (login, logout, role guard, sessions)

**Tujuan:** pengguna terdaftar dapat masuk dan keluar; sistem membedakan Admin dan Staff; sesi memakai hybrid JWT.
**Prioritas:** Must. **Prasyarat:** Modul 0.
**Use case skripsi:** Tabel 4.3 (Login), Tabel 4.4 (Logout).

### 4.1 User stories

| ID | Sebagai | Saya ingin | Agar |
|---|---|---|---|
| US-1.1 | pengguna | masuk dengan email dan kata sandi | dapat mengakses sistem |
| US-1.2 | pengguna | tetap masuk tanpa login ulang tiap 15 menit | bekerja tanpa terputus |
| US-1.3 | pengguna | keluar dengan konfirmasi | tidak keluar karena salah klik |
| US-1.4 | Admin | fitur kelola sistem hanya untuk Admin | data referensi aman dari Staff |
| US-1.5 | Admin | akun nonaktif tidak dapat masuk | pegawai yang berhenti kehilangan akses |

### 4.2 Aturan bisnis

| ID | Aturan |
|---|---|
| BR-1.1 | Login memakai **email** (`users.email`). Tidak ada username (schema tidak punya kolomnya) → label mockup "Email atau Username" diubah menjadi "Email" |
| BR-1.2 | Email dinormalisasi `trim` + huruf kecil sebelum dicari. Kata sandi **tidak** di-trim |
| BR-1.3 | Pesan gagal login **sama** untuk email tidak terdaftar dan kata sandi salah ("Email atau kata sandi salah.") agar email tidak bisa ditebak |
| BR-1.4 | Pengecekan `is_active` dilakukan **setelah** kata sandi benar. Akun nonaktif + kata sandi benar → 403 `ACCOUNT_INACTIVE`. Akun nonaktif + kata sandi salah → 401 biasa (tidak membocorkan keberadaan akun) |
| BR-1.5 | Saat email tidak ditemukan, server tetap menjalankan perbandingan bcrypt terhadap hash dummy agar waktu respons tidak membedakan |
| BR-1.6 | Access token: JWT HS256, berlaku **15 menit**, tidak disimpan di DB. Klaim: `sub` (user_id), `rid` (role_id), `iss: "madani-infosphere"`, `iat`, `exp`. Tanpa email/nama |
| BR-1.7 | Refresh token: string acak 48 byte (`crypto.randomBytes`, base64url), berlaku **7 hari** absolut, **tanpa rotasi** (rotasi token di luar scope, lihat Q-08/skripsi 1.5). Disimpan di `sessions.token_hash` sebagai **SHA-256 hex** (bukan bcrypt, karena pencarian dilakukan dengan nilai hash) |
| BR-1.8 | Satu pengguna boleh punya banyak sesi (banyak perangkat); tiap login membuat satu baris `sessions` |
| BR-1.9 | Logout menghapus baris `sessions` milik refresh token tersebut dan membersihkan kedua cookie. Logout bersifat idempoten dan tidak memerlukan access token yang masih valid |
| BR-1.10 | Setiap login juga menghapus sesi kedaluwarsa milik pengguna itu (`expires_at <= UTC_TIMESTAMP()`) |
| BR-1.11 | Menonaktifkan akun menghentikan akses: refresh ditolak seketika; access token yang sudah beredar tetap valid maksimal 15 menit (diterima) |
| BR-1.12 | Guard role memakai **`role_id`** (konstanta `ROLE_ID.ADMIN = 1`, `ROLE_ID.STAFF = 2` sesuai seed), bukan `role_name`, karena nama role dapat diedit di Kelola Sistem. Catatan untuk Modul 5: role Admin tidak boleh dihapus |
| BR-1.13 | Batas percobaan login: maks 10 per 15 menit per IP (konfigurabel). Sisi UI ditangani via pesan `RATE_LIMITED`. **Should** |
| BR-1.14 | Panjang maks input login: email 255, kata sandi 128 karakter (bcrypt hanya memakai 72 byte pertama; aturan panjang saat membuat password ada di Modul 5) |

### 4.3 Layar

#### S1 — Halaman Login (`/login`)

Layout dari mockup: kiri panel dekoratif berlatar daun (±58% lebar) berisi tagline; kanan form di atas putih.

| Elemen | Detail |
|---|---|
| Panel kiri | Latar pola daun hijau + judul "Data, Dialog, dan Aksi untuk Keadilan Iklim" + subjudul "Sistem manajemen pengetahuan dan dokumentasi internal Yayasan Madani Berkelanjutan". Dekoratif (`aria-hidden` untuk gambar) |
| Logo | "MADANI" cokelat + daun (SVG dari Figma), di atas form |
| Judul | "Selamat Datang Kembali" |
| Subjudul | "Masuk untuk mengakses Madani Infosphere" |
| Field Email | Label **"Email"**, placeholder "Masukkan email Anda", ikon amplop, `type="email"`, `autocomplete="username"`, fokus otomatis saat halaman dibuka |
| Field Kata Sandi | Label "Kata Sandi", placeholder "Masukkan kata sandi", `autocomplete="current-password"`, tombol mata (`aria-label` "Tampilkan kata sandi" / "Sembunyikan kata sandi", `aria-pressed`) |
| Tautan "Lupa kata sandi?" | Klik menampilkan `InlineAlert` info: "Hubungi Admin IT untuk mengatur ulang kata sandi Anda." (alur reset otomatis di luar scope, Q-04) |
| Tombol "Masuk" | Lebar penuh, bergaya `--btn-primary-bg` (`#805534`, teks putih). Saat proses: label "Memproses…" + spinner + `disabled` (cegah kirim ganda) |
| Tautan bantuan | "Butuh bantuan? **Hubungi Admin IT**" → `mailto:` ke `NEXT_PUBLIC_ADMIN_CONTACT_EMAIL` (diisi di `frontend/.env.local`). Jika variabel itu belum diisi atau kosong, kalimat tetap tampil sebagai teks biasa tanpa tautan (tidak ada tautan rusak) |

**Dihilangkan dari mockup (keputusan):**

| Elemen mockup | Keputusan | Alasan |
|---|---|---|
| Pemisah "atau masuk dengan" + tombol Google | Tidak diimplementasi | Tidak ada di scope; `users` hanya punya `hashed_password`, tanpa kolom penyedia identitas. Perbarui mockup dan Gambar 4.4.1 skripsi |
| Kartu "Terra Climate Fund … Sign In …" yang tampak samar di latar panel kiri | **Jangan ikut diekspor.** Itu sisa template Figma milik organisasi lain | Ekspor ulang latar hanya berisi pola daun |

**Perilaku:**

| Situasi | Perilaku |
|---|---|
| Enter di field mana pun | Submit |
| Validasi klien | Dijalankan saat submit dan saat blur; aturan sama dengan server (4.5) |
| Gagal login (401) | Banner error di atas form: "Email atau kata sandi salah." Email dipertahankan, kata sandi dikosongkan, fokus ke kata sandi |
| Akun nonaktif (403) | Banner: "Akun Anda tidak aktif. Hubungi Admin IT." |
| Rate limit (429) | Banner: "Terlalu banyak percobaan. Coba lagi dalam beberapa menit." |
| Jaringan/500 | Banner: "Tidak dapat terhubung ke server. Coba lagi." |
| Sudah login lalu buka `/login` | Redirect ke `/dashboard` |
| Datang karena sesi habis | Banner info: "Sesi Anda telah berakhir. Silakan masuk kembali." (`/login?reason=expired`) |
| Datang setelah logout | Toast: "Anda berhasil keluar." (`/login?reason=logout`) |
| Berhasil | Redirect ke parameter `next` jika berupa path relatif aman (diawali `/`, bukan `//`, bukan URL absolut), selain itu `/dashboard` |

**Teks validasi:**

| Kondisi | Pesan |
|---|---|
| Email kosong | "Email wajib diisi." |
| Format email salah | "Format email tidak valid." |
| Kata sandi kosong | "Kata sandi wajib diisi." |

#### S2 — Konfirmasi Logout (dialog)

Dipicu oleh "Keluar" di dropdown avatar (skripsi Tabel 4.4 langkah 2–4a).

| Elemen | Detail |
|---|---|
| Judul | "Keluar dari Madani Infosphere?" |
| Isi | "Anda perlu masuk kembali untuk mengakses sistem." |
| Tombol | "Batal" (fokus awal) dan "Ya, Keluar" |
| Batal / Esc / klik latar | Tutup dialog, tetap di halaman saat ini (skripsi: kembali ke dashboard; di sini lebih umum, dan tidak bertentangan) |
| Ya, Keluar | Panggil `POST /api/auth/logout` (tombol loading) → redirect `/login?reason=logout`. Jika panggilan gagal karena jaringan, tetap bersihkan state klien dan redirect |

#### S3 — Dashboard shell (`/dashboard`)

Dashboard penuh bergantung modul lain (dokumen terbaru → Modul 2; pencarian → 3/9; "What's up Madani" → 7; direktori kontak → 8). Pada Modul 1:

| Elemen | Detail |
|---|---|
| Hero | Panel hijau hero + foto, judul "Selamat Datang di Madani Infosphere", teks "Pusat manajemen pengetahuan dan kolaborasi untuk mendukung pelestarian lingkungan yang berkelanjutan." Statis |
| Sapaan | Baris kecil di bawah hero: "Masuk sebagai {full_name} · {role_name}" |
| Bagian lain mockup | **Tidak dirender** (bar pencarian, kartu statistik, Dokumen Terbaru, Kalender Madani). Bagian ini ditambahkan modul terkait |

Kalender Madani **tidak punya tabel maupun modul** di PRD/skema → *future improvement* (Q-09), dikerjakan di akhir.

#### S4 — Guard dan halaman 403

| Situasi | Perilaku |
|---|---|
| Belum login membuka rute `(app)` | Layar loading (skeleton navbar) saat `/api/auth/me` diproses, lalu redirect `/login?next=<rute>` |
| Staff membuka `/kelola-sistem` atau `/kelola-contact-person` | Halaman `/403`: judul "Akses ditolak", teks "Anda tidak memiliki izin untuk membuka halaman ini.", tombol "Kembali ke Dashboard" |
| Item "Kelola Sistem"/"Kelola Contact Person" | Hanya dirender untuk Admin |

**Guard di frontend hanya untuk pengalaman pengguna.** Keamanan sebenarnya ada di backend (`authenticate` + `requireRole`).

#### S5 — Pengaturan (`/pengaturan`)

Halaman **hanya-baca** berisi data diri pengguna yang sedang login (Q-04). Tidak ada tombol aksi, form, maupun ganti kata sandi.

| Elemen | Detail |
|---|---|
| Judul | "Pengaturan" |
| Kartu "Data Diri" | Baris label–nilai: **Nama Lengkap** (`full_name`), **Email** (`email`), **Divisi** (`division.division_name`), **Peran** (`role.role_name`) |
| Sumber data | `useAuth().user` (dari `GET /api/auth/me`); tidak ada endpoint baru |
| Teks bantuan | "Untuk mengubah data diri, hubungi Admin." (teks biasa, bukan tombol) |
| Akses | Admin dan Staff, masing-masing hanya melihat datanya sendiri |

### 4.4 Kontrak API

#### Cookie

| Cookie | Isi | Atribut |
|---|---|---|
| `access_token` | JWT akses | `HttpOnly`, `SameSite=Lax` (env), `Secure` (env), `Path=/`, `Max-Age=900` |
| `refresh_token` | Token acak mentah | `HttpOnly`, `SameSite=Lax`, `Secure` (env), `Path=/api/auth`, `Max-Age=604800` |

Frontend tidak pernah membaca token; semua request memakai `credentials: 'include'`. Jalur ini **[KEPUTUSAN]**; proxy `rewrites` Next.js sengaja tidak dipakai karena batas ukuran body untuk unggah 25 MB di Modul 2 belum diverifikasi. Cookie tidak mengenal port, sehingga `localhost:3000` ↔ `localhost:4000` dianggap *same-site*.

Middleware `authenticate` membaca cookie `access_token`; sebagai kemudahan pengujian (Postman/curl) header `Authorization: Bearer <jwt>` juga diterima, cookie diprioritaskan.

#### Objek `user` (dipakai di respons login/refresh/me)

```json
{
  "user_id": 1,
  "full_name": "Admin Madani",
  "email": "admin@madani.example",
  "role": { "role_id": 1, "role_name": "Admin" },
  "division": { "division_id": 6, "division_name": "Knowledge Management" }
}
```

Sumber: `users` JOIN `roles` JOIN `divisions`. `hashed_password` tidak pernah dikembalikan.

#### POST `/api/auth/login`

**Auth:** tidak ada. **Rate limit:** BR-1.13.

Request:

```json
{ "email": "admin@madani.example", "password": "rahasia123" }
```

| Field | Wajib | Aturan |
|---|---|---|
| `email` | ✅ | string, di-trim, ≤ 255, format email valid |
| `password` | ✅ | string, tidak kosong, ≤ 128 |

Sukses **200** + dua `Set-Cookie`:

```json
{ "data": { "user": { "user_id": 1, "full_name": "Admin Madani", "email": "admin@madani.example",
  "role": { "role_id": 1, "role_name": "Admin" },
  "division": { "division_id": 6, "division_name": "Knowledge Management" } } } }
```

| Status | Code | Kondisi |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `details` berisi `{field, message}` per field (teks sama dengan 4.3-S1) |
| 401 | `INVALID_CREDENTIALS` | "Email atau kata sandi salah." |
| 403 | `ACCOUNT_INACTIVE` | "Akun Anda tidak aktif. Hubungi Admin IT." |
| 429 | `RATE_LIMITED` | "Terlalu banyak percobaan. Coba lagi dalam beberapa menit." |
| 500 | `INTERNAL_ERROR` | |

Langkah server:
1. Validasi (zod) → 400 bila gagal.
2. `email = trim().toLowerCase()`; cari user + role + division berdasarkan email.
3. Tidak ada → jalankan `bcrypt.compare` ke hash dummy, balas 401.
4. `bcrypt.compare(password, hashed_password)`; salah → 401.
5. `is_active = 0` → 403.
6. Buat refresh token (BR-1.7); `INSERT INTO sessions (user_id, token_hash, expires_at, user_agent)`; `user_agent` = header `User-Agent` dipotong 255.
7. `DELETE FROM sessions WHERE user_id = ? AND expires_at <= UTC_TIMESTAMP()`.
8. Tanda tangani access token; set kedua cookie; balas 200.

#### POST `/api/auth/refresh`

**Auth:** cookie `refresh_token` (tanpa body).

Sukses **200** + `Set-Cookie: access_token` baru; body `{ "data": { "user": {…} } }`. Masa berlaku sesi **tidak** diperpanjang.

| Status | Code | Kondisi |
|---|---|---|
| 401 | `SESSION_INVALID` | Cookie tidak ada, hash tidak dikenal, atau `expires_at` lewat. Server membersihkan cookie |
| 403 | `ACCOUNT_INACTIVE` | Pengguna nonaktif; baris sesi dihapus, cookie dibersihkan |

Langkah: hash cookie (SHA-256) → `SELECT … FROM sessions WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP()` → muat user (cek `is_active`, role terbaru) → tanda tangani access token baru.

#### POST `/api/auth/logout`

**Auth:** tidak wajib (memakai cookie `refresh_token` bila ada). Tanpa body.

Sukses **200** (juga bila cookie tidak ada atau sesi sudah terhapus): `{ "data": { "message": "Berhasil keluar." } }`, cookie `access_token` dan `refresh_token` dihapus (`Max-Age=0`, `Path` sama dengan saat dibuat).
Langkah: `DELETE FROM sessions WHERE token_hash = ?`.

#### GET `/api/auth/me`

**Auth:** access token. Dipakai frontend saat aplikasi dimuat.

Sukses **200** `{ "data": { "user": {…} } }` (dibaca ulang dari DB agar perubahan role/nonaktif terlihat).

| Status | Code | Kondisi |
|---|---|---|
| 401 | `UNAUTHENTICATED` | Token tidak ada/rusak/pengguna tidak ada |
| 401 | `TOKEN_EXPIRED` | Token kedaluwarsa |
| 403 | `ACCOUNT_INACTIVE` | Pengguna nonaktif |

#### Middleware backend

| Middleware | Perilaku |
|---|---|
| `authenticate` | Verifikasi JWT (tanpa query DB). Sukses → `req.user = { user_id, role_id }`. Gagal → 401 `UNAUTHENTICATED` / `TOKEN_EXPIRED` |
| `requireRole(...roleIds)` | Dipasang setelah `authenticate`. `role_id` tidak termasuk → 403 `FORBIDDEN` ("Anda tidak memiliki akses ke fitur ini.") |

### 4.5 Manajemen state frontend

| Bagian | Spesifikasi |
|---|---|
| `AuthProvider` | Saat `(app)` dimuat panggil `GET /api/auth/me`; simpan `user`; sediakan `useAuth()` → `{ user, isLoading, login, logout }` |
| `apiFetch` | Pembungkus `fetch` dengan `credentials: 'include'`. Bila respons 401 `TOKEN_EXPIRED` → panggil `/api/auth/refresh` **satu kali** (permintaan paralel menunggu hasil yang sama / *single-flight*) lalu ulangi permintaan asli. Refresh gagal → hapus state, redirect `/login?reason=expired` |
| Sinkron antar tab | Logout di satu tab: tab lain mendapat 401 pada request berikutnya lalu redirect (tidak ada broadcast; diterima) |

### 4.6 Data

Tabel yang dipakai: `users`, `roles`, `divisions`, `sessions`. **Tidak ada perubahan skema yang diwajibkan.**

| Query | Dipakai oleh |
|---|---|
| User + role + division by email | login |
| User + role + division by id | refresh, me |
| INSERT `sessions` | login |
| SELECT/DELETE `sessions` by `token_hash` | refresh, logout |
| DELETE `sessions` kedaluwarsa per user | login |

**[USULAN-SKEMA] SC-1:** `CREATE INDEX idx_sessions_token_hash ON sessions(token_hash);` — tabel `sessions` tidak punya indeks pada `token_hash`, padahal refresh dan logout mencari lewat kolom itu. Pada ±30 pengguna dampaknya kecil; tidak memblokir Modul 1. Menunggu persetujuan.

### 4.7 Bootstrap akun Admin

Seed memuat hash placeholder, sehingga admin awal belum bisa login.

| Item | Spesifikasi |
|---|---|
| Skrip | `backend/scripts/create-admin.js`, dijalankan `node scripts/create-admin.js` |
| Input | Prompt interaktif: email (default `admin@madani.example`) dan kata sandi (tersembunyi, min 8 karakter) |
| Aksi | Hash bcrypt (`BCRYPT_COST`) → `UPDATE users SET hashed_password = ? WHERE email = ?`; jika email belum ada → `INSERT` dengan `role_id = 1`, `division_id = 6` (Knowledge Management), `is_active = 1` |
| Keamanan | Tidak menulis kata sandi ke log atau file |

### 4.8 Kasus tepi

| Kasus | Perilaku |
|---|---|
| Email dengan huruf besar/spasi | Dinormalisasi (BR-1.2) |
| Kata sandi berisi spasi di awal/akhir | Dipakai apa adanya |
| Refresh paralel dari beberapa request | Frontend *single-flight*; backend aman karena refresh tidak merotasi token |
| Cookie `refresh_token` hilang tapi access masih hidup | Tetap bekerja sampai access habis, lalu diarahkan login |
| Pengguna dinonaktifkan saat sedang login | Maks 15 menit masih bisa memakai access token lama (BR-1.11); setelah itu refresh 403 → login |
| MySQL mati saat login | 500 `INTERNAL_ERROR`; UI menampilkan banner jaringan |
| Parameter `next` berisi URL luar (`//evil.com`, `https://…`) | Diabaikan → `/dashboard` |
| Server mengembalikan 429 | UI menampilkan pesan, tombol aktif lagi |
| Dua login dari dua perangkat | Dua baris `sessions`, logout satu tidak memengaruhi yang lain |

### 4.9 Acceptance criteria Modul 1

| ID | Kriteria |
|---|---|
| AC-1.1 | Kredensial valid → 200, dua cookie ter-set dengan atribut sesuai 4.4, user diarahkan ke `/dashboard` |
| AC-1.2 | Satu baris baru muncul di `sessions` (`user_id`, `token_hash` 64 karakter hex, `expires_at` ≈ +7 hari UTC, `user_agent` terisi); nilai token mentah **tidak** ada di DB |
| AC-1.3 | Email tidak terdaftar dan kata sandi salah menghasilkan 401 dengan pesan identik |
| AC-1.4 | Akun `is_active = 0` + kata sandi benar → 403 `ACCOUNT_INACTIVE`; + kata sandi salah → 401 `INVALID_CREDENTIALS` |
| AC-1.5 | Field kosong / email salah format → pesan validasi di bawah field yang bersangkutan, tanpa memanggil API (validasi klien); server tetap menolak dengan 400 bila dipanggil langsung |
| AC-1.6 | Tombol "Masuk" menjadi `disabled` + "Memproses…" selama request; klik ganda tidak membuat dua sesi |
| AC-1.7 | Tombol mata menampilkan/menyembunyikan kata sandi dan dapat dipakai dengan keyboard |
| AC-1.8 | Token akses kedaluwarsa → request berikutnya otomatis dipulihkan lewat `/refresh` tanpa pengguna melihat halaman login |
| AC-1.9 | Refresh token kedaluwarsa/dihapus → pengguna diarahkan ke `/login?reason=expired` dengan banner info |
| AC-1.10 | Logout: dialog konfirmasi tampil; "Batal" tidak menghapus apa pun; "Ya, Keluar" menghapus baris `sessions`, menghapus cookie, redirect `/login` dengan toast |
| AC-1.11 | Setelah logout, tombol Back browser lalu memuat halaman `(app)` mengarahkan kembali ke `/login` (tidak menampilkan data) |
| AC-1.12 | Staff membuka `/kelola-sistem` atau `/kelola-contact-person` langsung lewat URL → halaman `/403` |
| AC-1.13 | Dropdown avatar Admin berisi Pengaturan, Kelola Sistem, Kelola Contact Person, Keluar; Staff hanya Pengaturan dan Keluar |
| AC-1.14 | Memanggil rute yang dilindungi `requireRole(ROLE_ID.ADMIN)` sebagai Staff → 403 `FORBIDDEN`; tanpa token → 401; dengan token kedaluwarsa → 401 `TOKEN_EXPIRED` (diuji otomatis dengan rute uji sementara) |
| AC-1.15 | `GET /api/auth/me` tanpa cookie → 401; dengan cookie valid → 200 dan tidak memuat `hashed_password` |
| AC-1.16 | `?next=//evil.com` dan `?next=https://evil.com` setelah login tetap mendarat di `/dashboard` |
| AC-1.17 | `node scripts/create-admin.js` membuat/menyetel Admin dan login dengan kredensial itu berhasil |
| AC-1.18 | Tombol primer memakai `#805534` + teks putih (kontras 6.43:1, ≥ 4.5:1) dan semua field login punya label terhubung |
| AC-1.19 | Percobaan login ke-11 dalam 15 menit dari IP yang sama → 429 (**Should**) |
| AC-1.20 | `/pengaturan` menampilkan Nama Lengkap, Email, Divisi, dan Peran milik pengguna yang login; tidak ada tombol/form; Admin dan Staff sama-sama dapat membukanya |
| AC-1.21 | Ikon notifikasi tidak muncul di navbar; ikon cari tampil dan nonaktif |

### 4.10 Test case Black Box Modul 1

Format mengikuti Tabel 3.3 skripsi (kondisi, aksi, output diharapkan, aktual, kesimpulan). Kolom *Aktual* dan *Kesimpulan* diisi saat pengujian.

| ID | Peta v0.1 | Skenario | Langkah | Output diharapkan |
|---|---|---|---|---|
| TC-AUTH-01 | #1 | Login Admin valid | Isi email+sandi Admin → Masuk | Masuk `/dashboard`, dropdown memuat Kelola Sistem & Kelola Contact Person |
| TC-AUTH-02 | #1 | Login Staff valid | Isi kredensial Staff → Masuk | Masuk `/dashboard`, dropdown hanya Pengaturan & Keluar |
| TC-AUTH-03 | #2 | Kata sandi salah | Email valid, sandi salah | Banner "Email atau kata sandi salah." |
| TC-AUTH-04 | #2 | Email tidak terdaftar | Email acak, sandi apa saja | Pesan identik dengan TC-AUTH-03 |
| TC-AUTH-05 | — | Email kosong / sandi kosong | Kosongkan field → Masuk | Pesan "…wajib diisi." di field, tanpa request |
| TC-AUTH-06 | — | Format email salah | `abc` di field email | "Format email tidak valid." |
| TC-AUTH-07 | — | Akun nonaktif | Set `is_active=0`, login benar | "Akun Anda tidak aktif. Hubungi Admin IT." |
| TC-AUTH-08 | — | Sudah login buka `/login` | Setelah login, buka `/login` | Redirect `/dashboard` |
| TC-AUTH-09 | — | Akses tanpa login | Buka `/program` tanpa sesi | Redirect `/login?next=/program`; setelah login mendarat di `/program` |
| TC-AUTH-10 | #12 | Staff buka fitur Admin | Login Staff → URL `/kelola-sistem` | Halaman "Akses ditolak" |
| TC-AUTH-11 | #15 | Logout dikonfirmasi | Avatar → Keluar → Ya, Keluar | Baris `sessions` terhapus, halaman login + toast |
| TC-AUTH-12 | — | Logout dibatalkan | Avatar → Keluar → Batal | Dialog tertutup, tetap login |
| TC-AUTH-13 | — | Pemulihan sesi | Tunggu/ubah masa access token habis, klik menu | Halaman tetap terbuka tanpa diminta login |
| TC-AUTH-14 | — | Sesi habis | Hapus baris `sessions`, lalu navigasi | `/login?reason=expired` + banner |
| TC-AUTH-15 | — | Redirect aman | Login dengan `?next=//evil.com` | Mendarat di `/dashboard` |
| TC-AUTH-16 | — | Toggle kata sandi | Klik ikon mata | Teks sandi tampil/tersembunyi |
| TC-AUTH-17 | — | Pembatasan percobaan (Should) | 11 login salah beruntun | Percobaan ke-11 → pesan rate limit |
| TC-AUTH-18 | — | Halaman Pengaturan | Login → avatar → Pengaturan | Menampilkan nama, email, divisi, peran sendiri; tanpa tombol aksi |

Pengujian otomatis (backend, `jest` + `supertest`): login sukses/gagal/nonaktif/validasi, refresh sukses/ditolak, logout idempoten, `authenticate` (tanpa/rusak/kedaluwarsa), `requireRole`, tidak ada `hashed_password` pada respons.

### 4.11 Di luar Modul 1

Login Google/SSO, reset kata sandi otomatis, "ingat saya", rotasi refresh token, enkripsi tingkat lanjut, CRUD user (Modul 5), ubah profil / ganti kata sandi dari halaman Pengaturan, notifikasi.

---

## 5. Roadmap modul (tidak berubah dari v0.1, status diperbarui)

| # | Modul | Prioritas | Spesifikasi detail |
|---|---|---|---|
| 0 | Fondasi | Must | **Selesai (bagian 3)** |
| 1 | Auth | Must | **Selesai (bagian 4)** |
| 2 | Unggah dokumen — modul Program | Must | belum |
| 3 | Search Service + integrasi | Must | belum |
| 4 | Knowledge Center dan SOP & Guidelines | Must | belum |
| 5 | Admin: Kelola User & Role, Kategori & Tag | Must | belum |
| 6 | Edit dokumen milik sendiri | Should | belum |
| 7 | Weekly Meeting (widget "What's up Madani") | Should | belum |
| 8 | Contact Person | Should | belum |
| 9 | Pencarian global dari beranda | Must | belum |
| 10 | Generate deskripsi otomatis | Could | belum |
| 11 | Polish UI, Black Box Testing penuh, migrasi data, deployment | Must | belum |

---

## 6. Perubahan terhadap v0.1

| # | Perubahan | Alasan |
|---|---|---|
| 1 | Tambah endpoint `GET /api/auth/me` | Frontend perlu memuat identitas saat aplikasi dibuka |
| 2 | Token ditaruh di cookie `HttpOnly`, bukan body/JS | Mengurangi risiko pencurian token lewat XSS; tanpa kerja ekstra di klien |
| 3 | Access token 15 menit, refresh 7 hari absolut, tanpa rotasi | Mengisi "berumur singkat" yang belum bernilai; rotasi di luar scope |
| 4 | `sessions.token_hash` = SHA-256 refresh token | Pencarian by-hash tidak mungkin dengan bcrypt |
| 5 | Login hanya email | Skema tak punya `username` |
| 6 | Dialog konfirmasi logout | Skripsi Tabel 4.4 memuatnya; v0.1 tidak |
| 7 | Google login dan "Lupa kata sandi" otomatis tidak dikerjakan; lonceng notifikasi disembunyikan | Di luar scope / tanpa dukungan data |
| 8 | Guard role pakai `role_id` | `role_name` dapat diedit di Kelola Sistem |
| 9 | Rute frontend dibakukan (1.4) | Dibutuhkan guard dan tes |
| 10 | Tombol primer memakai `brand-brown` `#805534` (Q-01) | Kontras 2.85:1 pada mockup lama; `#805534` memberi 6.43:1 |
| 11 | Konvensi API (envelope, kode error, snake_case, UTC) ditetapkan | Satu bentuk untuk semua modul |

---

## 7. Keputusan atas pertanyaan terbuka (dijawab 5 Okt 2026)

Semua Q-01 sampai Q-10 sudah dijawab; tidak ada pertanyaan terbuka yang memblokir Modul 0 atau 1.

| # | Pertanyaan | Keputusan |
|---|---|---|
| Q-01 | Warna tombol primer | **`#805534`** (`brand-brown`), teks putih, kontras 6.43:1 |
| Q-02 | Font heading/body | Sesuai default: variabel `--font-heading` / `--font-body`, sementara Nobile + Open Sans; verifikasi dari Figma bisa menyusul tanpa mengubah komponen |
| Q-03 | Lonceng notifikasi | **Disembunyikan** (tidak dirender) karena fiturnya belum ada |
| Q-04 | Isi halaman Pengaturan | **Data diri pengguna, hanya-baca, tanpa tombol aksi** (spesifikasi S5, AC-1.20) |
| Q-05 | Email Admin IT untuk tautan bantuan | Sesuai default: dibaca dari `NEXT_PUBLIC_ADMIN_CONTACT_EMAIL`; bila belum diisi, "Hubungi Admin IT" tampil sebagai teks tanpa tautan |
| Q-06 | Privacy Policy / Terms / Help Center | Sesuai default: teks non-tautan; isi halaman diurus setelah seluruh modul selesai |
| Q-07 | Layar ponsel | **Future improvement** |
| Q-08 | Redaksi Batasan 1.5 poin 3 | Sesuai default: "manajemen sesi tingkat lanjut (enkripsi, rotasi token)" di luar scope |
| Q-09 | Kalender Madani | **Future improvement**, dikerjakan di akhir |
| Q-10 | Indeks `sessions(token_hash)` (SC-1) | Sesuai default: **belum diterapkan** |

### 7.1 Daftar future improvement

| Item | Asal |
|---|---|
| Tampilan ponsel (responsif < 768 px) | Q-07 |
| Widget Kalender Madani di dashboard (butuh tabel dan modul baru) | Q-09 |
| Halaman Privacy Policy, Terms of Service, Help Center | Q-06 |
| Notifikasi (lonceng) | Q-03, v0.1 §2 |
| Login Google / SSO | 4.3-S1 |
| Reset kata sandi otomatis; ganti kata sandi dari Pengaturan | 4.3-S1, S5 |
| Rotasi refresh token dan keamanan tingkat lanjut | BR-1.7, Q-08 |
| Indeks `sessions(token_hash)` | SC-1 / Q-10 |

---

## 8. Dampak ke naskah skripsi

| Bagian | Penyesuaian |
|---|---|
| Gambar 4.14 (Sequence Login) | Endpoint `POST /api/login` → `POST /api/auth/login`; tambahkan langkah INSERT `sessions` dan pengaturan cookie |
| Gambar 4.15 (Sequence Logout) | `POST /api/logout` → `POST /api/auth/logout`; tambahkan DELETE pada `sessions` (konsisten dengan activity diagram) |
| Tabel 4.3 | "username/email" → email; tambahkan alur alternatif akun nonaktif |
| Bab 1.5 poin 3 | Redaksi seperti Q-08 ("manajemen sesi tingkat lanjut (enkripsi, rotasi token)") |
| Desain antarmuka 4.4.1 (Login) | Tanpa tombol Google; label "Email"; tombol "Masuk" berwarna cokelat `#805534` |
| Desain antarmuka 4.4.3 (Dashboard) | Ikon lonceng dihapus; widget Kalender Madani ditunda (future improvement); bagian lain dibangun bertahap per modul |
| **CDM/PDM (Gambar 4.24–4.25)** | Gambar yang diunggah **belum sinkron dengan `schema.sql`**: belum ada relasi `divisions.section_id` ("Menangani"), kolom `documents.file_name`, `file_type`, `file_size`, `index_status`; `documents.year` pada gambar bertipe tanggal/timestamp sedangkan skema memakai `YEAR`; PDM menulis `role-id` (tanda hubung) pada `User`. Perbarui kedua diagram dari skema terakhir |
| Tabel 3.3 | Perluas dengan TC-AUTH (4.10) |

---

## 9. Aset yang perlu disiapkan dari Figma

| Aset | Berkas yang diharapkan | Catatan |
|---|---|---|
| Logo MADANI (cokelat + daun) | `frontend/public/images/logo-madani.svg` | Dipakai di login |
| Latar panel login | `frontend/public/images/login-bg.jpg` (atau `.webp`) | Ekspor **tanpa** kartu "Terra Climate Fund" |
| Foto hero dashboard | `frontend/public/images/hero-dashboard.jpg` | Pastikan hak pakai foto jelas |
| Ikon (cari, amplop, mata, panah) | Pustaka ikon (mis. `lucide-react`) atau SVG | Samakan dengan mockup |
