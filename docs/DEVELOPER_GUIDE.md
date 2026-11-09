# PANDUAN PENGEMBANG (DEVELOPER GUIDE) — MADANI INFOSPHERE

Dokumen ini diperuntukkan bagi pengembang (*developer*), perekayasa perangkat lunak, dan penguji yang ingin berkontribusi, menjalankan pengujian, atau memelihara basis kode **Madani Infosphere**.

---

## 1. Struktur Direktori Repository

Repository dikelola dengan struktur bergaya monorepo multi-layanan:

```text
madani-infosphere/
├── backend/                       # Layanan API Express.js 5 (Node.js)
│   ├── migrations/                # Skrip migrasi SQL terurut kronologis
│   ├── scripts/                   # Utilitas administratif (bootstrap user, test runner)
│   ├── src/
│   │   ├── config/                # Validasi env.js & pool koneksi database
│   │   ├── constants/             # Definisi peran (roles) dan izin (permissions)
│   │   ├── controllers/           # Penanganan HTTP request/response
│   │   ├── middleware/            # Auth, requireRole, upload Multer, error handler
│   │   ├── repositories/          # Parameterized SQL queries (mysql2)
│   │   ├── routes/                # Definisi endpoint RESTful Express
│   │   ├── services/              # Logika bisnis, otentikasi, audit logging
│   │   ├── utils/                 # Token generator, safety guard pengujian
│   │   └── validations/           # Skema validasi input runtime berbasis Zod
│   ├── uploads/                   # Direktori penyimpanan fisik berkas lokal
│   ├── package.json
│   └── .env.example
│
├── frontend/                      # Aplikasi Web Next.js 16 (App Router)
│   ├── app/                       # Rute halaman Next.js App Router (dashboard, sop, dll.)
│   ├── components/                # Komponen antarmuka (ui, layout, documents, weekly-meeting)
│   ├── lib/                       # API client (lib/api-client.ts), auth context & guards
│   ├── types/                     # Definisi tipe TypeScript
│   ├── package.json
│   └── .env.example
│
├── search-service/                # Layanan Mikro Pencarian Cerdas FastAPI (Python)
│   ├── app/                       # Pipeline, indexer, searcher (TF-IDF), PySastrawi
│   ├── tests/                     # Unit test & safety guard search service
│   ├── requirements.txt           # Ketergantungan pustaka Python
│   ├── run_tests.py               # Skrip eksekusi test suite mandiri
│   └── .env.example
│
├── docs/                          # Dokumentasi arsitektur, panduan, dan arsip
│   ├── archive/                   # Arsip laporan historis revisi dan gladi resik
│   ├── modules/                   # Spesifikasi teknis per modul
│   ├── uiux/                      # Design system dan referensi visual
│   ├── SYSTEM_OVERVIEW.md         # Arsitektur sistem menyeluruh
│   ├── USER_GUIDE.md              # Buku panduan operasional pengguna
│   ├── DEVELOPER_GUIDE.md         # Panduan teknis pengembang (dokumen ini)
│   └── DATABASE.md                # Kamus data dan diagram entitas relasi
│
├── schema.sql                     # Skema basis data dasar MariaDB (Source of Truth)
├── seed.sql                       # Data benih dasar basis data (Source of Truth)
├── README.md                      # Titik awal pengenalan proyek
├── CHANGELOG.md                   # Catatan rilis dan riwayat perubahan
└── AGENTS.md                      # Aturan kerja agen AI coding
```

---

## 2. Tanggung Jawab & Arsitektur Layanan

| Layanan | Bahasa / Framework | Port Default | Tanggung Jawab Utama |
|---|---|---|---|
| **Frontend** | TypeScript / Next.js 16 (React 19) | `:3000` | Merender antarmuka pengguna, proteksi rute sisi klien, interaksi form, visualisasi dokumen. |
| **Backend API** | JavaScript / Express.js 5 (CommonJS) | `:4000` | Pintu gerbang utama API, otentikasi JWT/cookie, otorisasi RBAC, penyimpanan berkas, transaksi database, pemanggilan internal search service. |
| **Search Service** | Python 3.10+ / FastAPI | `:8000` | Layanan internal: ekstraksi teks berkas, tokenisasi PySastrawi, pembobotan TF-IDF, Cosine Similarity ranking. |
| **Database** | SQL / MariaDB 10.4+ | `:3306` | Penyimpanan persisten ACID relasional seluruh entitas aplikasi. |

---

## 3. Konfigurasi Environment

Setiap layanan menggunakan template `.env.example` yang wajib disalin ke `.env` lokal:

### 3.1 Backend Environment (`backend/.env`)
| Variabel | Tipe Data | Deskripsi / Nilai Contoh |
|---|---|---|
| `NODE_ENV` | String | `development` atau `production`. |
| `PORT` | Number | `4000` (port backend API). |
| `DB_HOST` | String | `localhost` (alamat host MariaDB). |
| `DB_PORT` | Number | `3306` (port basis data). |
| `DB_USER` | String | Akun user basis data (e.g. `root`). |
| `DB_PASSWORD` | String | Kata sandi basis data pengguna. |
| `DB_NAME` | String | `madani_infosphere`. |
| `JWT_ACCESS_SECRET` | String | String acak minimal 32 karakter untuk menandatangani JWT. |
| `JWT_ACCESS_EXPIRES_IN`| String | Durasi masa berlaku token (e.g. `15m` atau `30m`). |
| `COOKIE_SECURE` | Boolean | `false` (development) atau `true` (production HTTPS). |
| `COOKIE_SAMESITE` | String | `lax` (development/same-site) atau `none` (cross-site HTTPS). |
| `CORS_ORIGIN` | String | `http://localhost:3000` (URL frontend Next.js). |
| `UPLOAD_DIR` | String | `./uploads` (folder penyimpanan fisik berkas lokal). |
| `MAX_UPLOAD_MB` | Number | `25` (batas maksimum unggahan berkas dalam megabytes). |
| `SEARCH_SERVICE_URL` | String | `http://localhost:8000` (URL internal layanan FastAPI). |
| `REFRESH_TOKEN_TTL_DAYS` | Number | Durasi masa berlaku refresh token dalam hari (default: `7`). |
| `BCRYPT_COST` | Number | Cost factor salt hash password bcrypt (default: `10`). |

### 3.2 Frontend Environment (`frontend/.env`)
| Variabel | Tipe Data | Deskripsi |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | String | `http://localhost:4000` (URL endpoint Express Backend API). |

### 3.3 Search Service Environment (`search-service/.env`)
| Variabel | Tipe Data | Deskripsi |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | String/Num | Kredensial koneksi ke MariaDB `madani_infosphere`. |
| `PORT` | Number | `8000` (port layanan FastAPI). |
| `UPLOAD_DIR` | String | `../backend/uploads` (harus mengarah ke folder yang sama dengan backend). |

---

## 4. Panduan Menjalankan Layanan Lokal

### Langkah 1: Persiapan Basis Data
Pastikan MariaDB/MySQL berjalan, lalu inisialisasi skema awal:
```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS madani_infosphere CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root -p madani_infosphere < schema.sql
mysql -u root -p madani_infosphere < seed.sql
```

### Langkah 2: Menjalankan Backend API
```bash
cd backend
npm install
npm run dev
```

### Langkah 3: Menjalankan Search Service
```bash
cd search-service
python -m venv .venv

# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### Langkah 4: Menjalankan Frontend Next.js
```bash
cd frontend
npm install
npm run dev
```

---

## 5. Menjalankan Pengujian (Testing)

### 5.1 Pengujian Search Service (Python)
Layanan pencarian dilengkapi test runner mandiri untuk menguji pipeline ekstraksi, preprocessing, dan kemiripan kosinus:
```bash
cd search-service
.venv\Scripts\activate
python run_tests.py
```
Seluruh 29 unit test harus menghasilkan status **PASS**.

### 5.2 Pengujian Backend API (Node.js)
Backend menyediakan skrip verifikasi otomatis terisolasi:
```bash
cd backend

# Uji verifikasi hak akses RBAC Rapat & Kontak
node scripts/test-rbac-meetings-contacts.js

# Uji verifikasi integritas Batch 1 (Password, Lock Section, Evidence)
node scripts/test-batch-1-verification.js
```

### 5.3 Pengujian Frontend (Build & Lint)
Untuk memastikan tidak ada kesalahan tipe TypeScript atau impor komponen:
```bash
cd frontend
npm run lint
npm run build
```

### 5.4 Catatan Verifikasi Sesi & Idle Timeout (Tahap D2)
Verifikasi mekanisme autentikasi dual-cookie, *single-flight silent refresh*, penanganan `401 UNAUTHENTICATED` / `401 TOKEN_EXPIRED`, *activity tracker*, sinkronisasi multi-tab, serta *idle session timeout* 30 menit dilakukan melalui pemeriksaan kompilasi statis (`npm run lint` dan `npm run build` pada `frontend/`) serta pengujian E2E langsung pada peramban (*browser manual verification*). Skrip uji regresi terisolasi yang digunakan selama audit Tahap D2 merupakan artefak pengujian internal di luar pohon direktori repository dan tidak disertakan sebagai perintah CLI di dalam repository ini.

---

## 6. Konvensi Pengembangan (Development Conventions)

### 6.1 Pola Lapisan Backend (Layered Architecture)
Pengembangan backend Express wajib memisahkan tanggung jawab kode secara tegas:
1. **Routes (`src/routes/`):** Hanya mendefinisikan rute HTTP, middleware otentikasi/peran, dan mendelegasikan eksekusi ke controller.
2. **Controllers (`src/controllers/`):** Mengekstrak input (`req.params`, `req.query`, `req.body`, `req.file`), memvalidasi dengan Zod schema, memanggil service layer, dan memformat HTTP status code.
3. **Services (`src/services/`):** Tempat logika bisnis, transaksi multi-tabel, otorisasi kepemilikan data, dan pemanggilan `activityLogService.logAction()`.
4. **Repositories (`src/repositories/`):** Berinteraksi langsung dengan database menggunakan kueri SQL berparameter (*parameterized queries* via `db/pool.js`). **Tidak boleh menulis SQL di controller atau service.**

### 6.2 Standar Format Respons API
Semua endpoint RESTful backend wajib mematuhi standar format JSON:
- **Format Respons Sukses:**
  ```json
  {
    "data": { ... }
  }
  ```
- **Format Respons Error:**
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Deskripsi kesalahan yang mudah dipahami",
      "details": [ ... ]
    }
  }
  ```

### 6.3 Standar Desain Token Frontend
- Gunakan warna brand utama Yayasan Madani: `#805534` (Brown) untuk tombol primer dan aksen utama.
- Selalu gunakan komponen dasar bersama dari `components/ui` (`Button`, `Badge`, `Card`, `TextField`, `Select`, `Modal`, `InlineAlert`) alih-alih membuat elemen ad-hoc.
- Pertahankan struktur responsif desktop-first dengan pembungkus `PageContainer` padding standar (`px-4 sm:px-6 lg:px-8`).

### 6.4 Konvensi Commit Git
Gunakan gaya *Conventional Commits*:
- `feat: add document preview for csv format`
- `fix: resolve login cookie samesite attribute`
- `refactor: simplify user permission validation helper`
- `docs: update system overview architecture diagram`

---

## 7. Pemecahan Masalah Umum (Troubleshooting)

### A. Port Sudah Terpakai (`EADDRINUSE: port 4000/3000/8000`)
- **Penyebab:** Proses server sebelumnya belum berhenti sempurna di latar belakang.
- **Solusi Windows (PowerShell):**
  ```powershell
  # Cari PID proses yang memakai port 4000
  netstat -ano | findstr :4000
  # Hentikan proses berdasarkan PID
  taskkill /PID <PID_PROSES> /F
  ```

### B. Koneksi Database Ditolak (`ECONNREFUSED` / `Access denied`)
- **Penyebab:** Layanan MariaDB/MySQL belum aktif atau kredensial `DB_USER`/`DB_PASSWORD` di `.env` tidak cocok.
- **Solusi:** Periksa status service MariaDB/XAMPP, dan pastikan user database memiliki hak akses penuh ke database `madani_infosphere`.

### C. Search Service Lambat pada Indeks Pertama
- **Penyebab:** PySastrawi menginisialisasi kamus kata dasar bahasa Indonesia pada pemanggilan pertama.
- **Solusi:** Ini adalah perilaku normal inisialisasi memori (*in-memory dictionary loading*) dan kueri berikutnya akan berjalan cepat secara instan.

### D. CORS Error pada Pemanggilan API Frontend
- **Penyebab:** Nilai `CORS_ORIGIN` di `backend/.env` tidak cocok dengan URL peramban (misal browser mengakses `http://127.0.0.1:3000` sementara konfigurasi menyetel `http://localhost:3000`).
- **Solusi:** Pastikan alamat yang diakses di browser dan variabel `CORS_ORIGIN` sama persis.

