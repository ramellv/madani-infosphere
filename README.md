# Madani Infosphere

> **Enterprise Content Management & Knowledge Management System (ECM/KMS)**
> Sistem Manajemen Pengetahuan dan Dokumentasi Internal Yayasan Madani Berkelanjutan.

Madani Infosphere adalah aplikasi internal berbasis web yang dirancang untuk mengintegrasikan repositori pengetahuan, berkas operasional, notulensi rapat mingguan, serta jejaring narahubung lembaga mitra Yayasan Madani Berkelanjutan ke dalam satu sistem terpusat, aman, dan mudah dicari. Proyek ini dikembangkan dalam rangka penelitian skripsi menggunakan metodologi *Rapid Application Development* (RAD).

---

## Fitur Utama

- **Katalog Dokumen Multi-Modul:**
  - **SOP & Guidelines:** Manajemen dokumen prosedur operasional standar divisi Keuangan, HRGA, dan Komunikasi.
  - **Program Inisiatif:** Pengelolaan dokumen inisiatif tematik (Hutan dan Iklim, Komoditas Berkelanjutan, Pembangunan Hijau, dan Bio Energi).
  - **Knowledge Center:** Repositori publikasi internal, riset, media/komunikasi, dan publikasi eksternal.
- **Pencarian Dokumen Berbasis Konten (Smart Search):**
  - Temu balik dokumen cerdas yang mengekstrak dan mencari hingga ke dalam isi berkas menggunakan tokenisasi dan *stemming* bahasa Indonesia (**PySastrawi**), pembobotan **TF-IDF**, dan pemeringkatan kemiripan **Cosine Similarity**.
  - Failover otomatis ke pencarian metadata SQL (*database fallback search*) untuk menjaga ketersediaan layanan.
- **Dukungan Dokumen Lokal & Google Docs/Drive:**
  - Pratinjau langsung berkas lokal (PDF native browser viewer, CSV viewer, serta fallback unduh untuk DOCX, XLSX, PPTX).
  - Integrasi tautan dokumen eksternal Google Drive / Google Docs dengan viewer tersemat (*embedded preview*).
- **Lampiran Multi-Foto & Galeri Visual:**
  - Dukungan penambahan multi-foto evidence/kegiatan pada dokumen dengan galeri interaktif dan viewer *lightbox*.
- **Whats Up Madani (Catatan Rapat Mingguan):**
  - Pencatatan hasil rapat mingguan divisi, ringkasan notulensi, dokumentasi foto kegiatan, serta lampiran berkas hasil rapat.
- **Direktori Narahubung (Contact Person):**
  - Pencatatan dan pencarian jejaring lembaga mitra, kementerian, akademisi, media, dan LSM kerja sama.
- **Jejak Audit & Riwayat Dokumen (Audit Trail):**
  - Pencatatan otomatis setiap aksi dokumen (unggah, sunting, hapus, pulihkan, tambah/hapus foto) yang ditampilkan melalui *interactive audit timeline*.
- **Soft Delete & Pemulihan Dokumen (Trash & Restore):**
  - Mekanisme penghapusan berkas aman (*soft delete*) dengan fasilitas pemulihan berkas oleh Super Admin.
- **Role-Based Access Control (RBAC):**
  - Otorisasi berbasis peran: **Super Admin** (Role 3), **Admin** (Role 1), dan **Staff** (Role 2) dengan hak akses granular pada setiap modul.
- **Dashboard Dokumen Terbaru (Tahap D1):**
  - Panel ringkasan dashboard yang menyajikan 5 berkas dokumen terbaru yang diunggah atau diperbarui dalam rentang 30 hari terakhir, lengkap dengan aksi pratinjau, detail dokumen, dan unduh langsung.
- **Keamanan Sesi & Idle Session Timeout 30 Menit (Tahap D2):**
  - Perlindungan autentikasi dual-cookie (`access_token` berumur pendek 15 menit dan `refresh_token` berumur panjang 7 hari).
  - Mekanisme *single-flight silent refresh* otomatis di latar belakang saat pengguna aktif berinteraksi.
  - Sinkronisasi status sesi multi-tab secara *real-time* via Web Locks API dan BroadcastChannel.
  - Pengakhiran sesi otomatis (*idle timeout*) setelah tepat 30 menit tanpa aktivitas fisik (klik pointer/keyboard/scroll/touch) yang berjalan senyap tanpa modal atau *countdown* yang mengganggu kenyamanan pengguna.

---

## Arsitektur & Teknologi

Aplikasi dibangun menggunakan arsitektur 3 tingkat (*three-tier vertical slice*):

| Komponen | Teknologi | Keterangan |
|---|---|---|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 | Aplikasi web responsif, client/server components, design tokens Yayasan Madani (`#805534`). |
| **Backend API** | Express.js 5, Node.js (CommonJS), MySQL2, JWT, bcryptjs, Zod | RESTful API berbasis pola berlapis (*routes, controllers, services, repositories*). |
| **Search Service** | Python 3.10+, FastAPI, PySastrawi, scikit-learn, Uvicorn | Layanan mikro internal untuk ekstraksi teks, TF-IDF, dan Cosine Similarity. |
| **Database** | MariaDB 10.4+ / MySQL 8.0+ (`madani_infosphere`) | Skema relasional ACID, parameterized queries, UTC timestamping. |
| **Penyimpanan Berkas** | Local File Storage (`uploads/`) | Penyimpanan fisik berkas dokumen dan foto terisolasi. |

---

## Prasyarat Instalasi

Pastikan perangkat pengembangan telah terpasang:
- **Node.js:** Versi `v20.x` atau lebih baru (disertai `npm`)
- **Python:** Versi `3.10` atau lebih baru
- **Database:** MariaDB `10.4+` atau MySQL `8.0+`
- **Git**

---

## Panduan Cepat Menjalankan Sistem (Quickstart)

### 1. Inisialisasi Basis Data
Buat basis data baru bernama `madani_infosphere` pada server MariaDB/MySQL lokal, kemudian impor skema dan data awal:

```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS madani_infosphere CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root -p madani_infosphere < schema.sql
mysql -u root -p madani_infosphere < seed.sql
```

### 2. Konfigurasi Environment
Salin template konfigurasi `.env.example` pada masing-masing layanan:

```bash
# Salin environment backend
cp backend/.env.example backend/.env

# Salin environment frontend
cp frontend/.env.example frontend/.env

# Salin environment search-service
cp search-service/.env.example search-service/.env
```

> **Catatan:** Sesuaikan kredensial basis data (`DB_HOST`, `DB_USER`, `DB_PASSWORD`) pada `backend/.env` dan `search-service/.env`.

### 3. Menjalankan Backend API (Port 4000)
```bash
cd backend
npm install
npm run dev
```
Backend API akan berjalan di: `http://localhost:4000` (Health check: `http://localhost:4000/api/health`).

### 4. Menjalankan Search Service (Port 8000)
Buka terminal baru:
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
Layanan pencarian internal akan aktif di: `http://localhost:8000` (Health check: `http://localhost:8000/health`).

### 5. Menjalankan Frontend Next.js (Port 3000)
Buka terminal baru:
```bash
cd frontend
npm install
npm run dev
```
Akses antarmuka web melalui peramban: `http://localhost:3000`.

---

## Akun Pengujian & Inisialisasi Akses

Data benih (`seed.sql`) hanya menyediakan satu akun awal (`superadmin@gmail.com`) dengan peran **Super Admin (`role_id = 3`)**, sementara akun **Admin (`role_id = 1`)** dan **Staff (`role_id = 2`)** belum dibuat secara bawaan di `seed.sql`:

| Peran (Role) | Akun di `seed.sql` | Pengaturan Kata Sandi / Pembuatan Akun | Lingkup Hak Akses |
|---|---|---|---|
| **Super Admin (Role 3)** | `superadmin@gmail.com` | Ganti nilai `hashed_password` di `seed.sql` / database menggunakan hash bcrypt sesuai petunjuk komentar `seed.sql` baris 46–47. | Akses penuh seluruh sistem, Kelola Sistem (User/Role/Divisi/Master), dan Trash & Restore. |
| **Admin (Role 1)** | *Tidak tersedia di `seed.sql`* | Dibuat baru melalui `node backend/scripts/create-admin.js` atau melalui menu **Kelola Sistem** oleh Super Admin. | Manajemen dokumen lintas divisi, Full CRUD Whats Up Madani, Full CRUD Kontak. |
| **Staff (Role 2)** | *Tidak tersedia di `seed.sql`* | Ditambahkan oleh Super Admin melalui menu **Kelola Sistem -> Pengguna** (`/kelola-sistem`). | Manajemen dokumen divisinya sendiri, Full CRUD Whats Up Madani, Full CRUD Kontak, Ganti Password mandiri. |

### Prosedur Inisialisasi Akun & Utilitas CLI Backend

1. **Mengatur Kata Sandi Akun Super Admin Awal (`seed.sql` baris 46–47):**
   Sebelum mengimpor `seed.sql` (atau melalui pembaruan kolom `hashed_password` di tabel `users`), buat hash bcrypt kata sandi pilihan Anda dari direktori `backend/`:
   ```bash
   cd backend
   node -e "console.log(require('bcryptjs').hashSync('password_anda', 10))"
   ```
   Gunakan hasil hash tersebut untuk menggantikan nilai `hashed_password` milik `superadmin@gmail.com` pada `seed.sql` sebelum diimpor ke database.

2. **Membuat Akun Admin Baru (`create-admin.js`):**
   Skrip `backend/scripts/create-admin.js` **hanya digunakan untuk membuat akun Admin baru (`role_id = 1`)**. Skrip ini **tidak dapat digunakan untuk mereset atau menimpa kata sandi akun yang sudah terdaftar**, serta secara tegas **menolak email `superadmin@gmail.com`**:
   ```bash
   # Mode interaktif
   node backend/scripts/create-admin.js

   # Mode argumen CLI (email wajib belum terdaftar, password minimal 8 karakter)
   node backend/scripts/create-admin.js --email admin.baru@madani.example --password <kata_sandi>
   ```

3. **Promosi Peran Super Admin (`bootstrap-super-admin.js`):**
   Skrip `backend/scripts/bootstrap-super-admin.js` berfungsi khusus untuk memeriksa (`--dry-run`) atau mempromosikan (`--apply`) akun `superadmin@gmail.com` dari peran Admin (`role_id = 1`) menjadi Super Admin (`role_id = 3`). **Skrip ini tidak membaca, mengatur, ataupun mengubah kata sandi akun:**
   ```bash
   # Pemeriksaan status read-only (default)
   node backend/scripts/bootstrap-super-admin.js --dry-run

   # Eksekusi promosi role_id = 1 menjadi role_id = 3 untuk superadmin@gmail.com
   node backend/scripts/bootstrap-super-admin.js --apply
   ```

Setelah masuk sebagai Super Admin, penambahan pengguna baru maupun pengaturan ulang kata sandi pengguna lain dilakukan melalui antarmuka **Kelola Sistem** (`/kelola-sistem`).

---

## Peta Dokumentasi Teknis

Untuk mempelajari sistem lebih mendalam, rujuk dokumen berikut pada folder `docs/`:

- [docs/SYSTEM_OVERVIEW.md](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/SYSTEM_OVERVIEW.md) — Arsitektur teknis lengkap, alur data end-to-end, dan matriks hak akses.
- [docs/USER_GUIDE.md](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/USER_GUIDE.md) — Panduan pengoperasian modul bagi pengguna per peran.
- [docs/DEVELOPER_GUIDE.md](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/DEVELOPER_GUIDE.md) — Panduan kontribusi developer, konvensi API, dan pengujian.
- [docs/DATABASE.md](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/DATABASE.md) — Kamus data, diagram relasi entitas (ERD), dan tata kelola migrasi.
- [docs/uiux/design-system.md](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/uiux/design-system.md) — Standar token visual, warna `#805534`, tipografi, dan spasi.
- [CHANGELOG.md](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/CHANGELOG.md) — Catatan riwayat versi, fitur baru, dan penyempurnaan sistem.

