# SYSTEM OVERVIEW — MADANI INFOSPHERE

## 1. Latar Belakang & Tujuan Sistem

Yayasan Madani Berkelanjutan merupakan organisasi masyarakat sipil yang bergerak di bidang tata kelola lingkungan, hutan dan iklim, komoditas berkelanjutan, serta pembangunan hijau. Dalam operasional hariannya, yayasan menghasilkan berbagai aset pengetahuan dan dokumen bernilai tinggi, seperti Standar Operasional Prosedur (SOP), proposal kerja sama, laporan capaian program inisiatif, publikasi riset, catatan rapat mingguan, serta data jejaring mitra (*contact person*).

Sebelum dikembangkannya **Madani Infosphere**, organisasi menghadapi tantangan:
1. **Fragmentasi Penyimpanan Berkas:** Dokumen tersebar di perangkat staf, folder Google Drive personal, dan grup percakapan pesan instan, menyulitkan temu kembali dokumen saat pergantian personel (*knowledge loss*).
2. **Keterbatasan Pencarian Berkas:** Pencarian file tradisional umumnya hanya mencocokkan nama file atau judul, tanpa kemampuan mencari ke dalam substansi teks isi dokumen (*content-based retrieval*).
3. **Dokumentasi Notulensi & Jejak Kolaborasi:** Hasil rapat mingguan divisi belum terdokumentasi rapi bersama bukti foto dan berkas pendukung dalam satu sistem terpadu.

**Madani Infosphere** hadir sebagai solusi *Enterprise Content Management* (ECM) dan *Knowledge Management System* (KMS) terpusat yang menggabungkan kemudahan manajemen dokumen, mesin pencari berbasis konten cerdas (TF-IDF + PySastrawi), dokumentasi rapat mingguan, jejaring kontak mitra, serta jejak audit aktivitas yang transparan.

---

## 2. Ruang Lingkup & Modul Utama

Aplikasi Madani Infosphere terdiri dari 9 modul utama yang saling terintegrasi:

| Modul | Rute Frontend | Deskripsi Fungsi |
|---|---|---|
| **Otentikasi & Sesi** | `/login` | Otentikasi berbasis email terdaftar dan kata sandi menggunakan cookie HTTP-only terproteksi (dual-cookie: access_token 15m & refresh_token 7d). |
| **Dashboard Utama** | `/dashboard` | Menampilkan ringkasan metrik statistik dokumen, pencarian cerdas terpadu, 5 dokumen terbaru lintas modul, dan kalender kegiatan. |
| **SOP & Guidelines** | `/sop` | Katalog dan repositori dokumen SOP operasional untuk divisi Keuangan, HRGA, dan Komunikasi. |
| **Program Inisiatif** | `/program` | Repositori dokumen program tematik: Hutan dan Iklim, Komoditas Berkelanjutan, Pembangunan Hijau, dan Bio Energi. |
| **Knowledge Center** | `/knowledge-center` | Repositori publikasi internal, media & komunikasi, riset & laporan, publikasi eksternal, dan tab direktori kontak. |
| **Whats Up Madani** | `/dashboard/whats-up-madani` | Notulensi rapat mingguan yayasan, catatan hasil rapat, dokumentasi foto kegiatan, dan bukti berkas pendukung. |
| **Direktori Contact Person** | `/kelola-contact-person` | Direktori narahubung lembaga mitra kerja sama, kementerian, LSM, akademisi, dan media. |
| **Pengaturan Akun** | `/pengaturan` | Halaman pengaturan profil pengguna dan penggantian kata sandi akun mandiri. |
| **Kelola Sistem** | `/kelola-sistem` | Fasilitas khusus Super Admin untuk mengelola akun pengguna, master peran & divisi, kategori, tag, serta tempat sampah (*Trash*) dan pemulihan berkas (*Restoration*). |

---

## 3. Arsitektur Sistem

Madani Infosphere mengadopsi arsitektur tiga tingkat (*three-tier architecture*) dengan pemisahan mikro-layanan pencarian (*search microservice*):

```mermaid
flowchart TD
    subgraph Client Tier
        Browser["Web Browser (End User)"]
    end

    subgraph Frontend Tier
        NextJS["Next.js 16 (App Router)<br/>React 19 + Tailwind CSS 4<br/>Port :3000"]
    end

    subgraph Backend Tier
        Express["Express.js 5 API Server<br/>Node.js (CommonJS)<br/>Port :4000"]
        Storage["Local File Storage<br/>(./uploads/)"]
    end

    subgraph Microservice Tier
        FastAPI["Search Microservice<br/>FastAPI + Python 3.10+<br/>PySastrawi + TF-IDF<br/>Port :8000"]
    end

    subgraph Database Tier
        DB[("MariaDB / MySQL<br/>Database: madani_infosphere<br/>Port :3306")]
    end

    Browser -->|"HTTP Request / Cookie"| NextJS
    NextJS -->|"REST API /credentials: include"| Express
    Express -->|"Save & Read Files"| Storage
    Express -->|"Internal HTTP JSON"| FastAPI
    Express -->|"Parameterized SQL (mysql2)"| DB
    FastAPI -->|"Direct Read & Indexing SQL"| DB
    FastAPI -->|"Read File for Text Extraction"| Storage
```

### Tanggung Jawab Komponen Arsitektur:
1. **Frontend (Next.js 16 App Router):**
   - Menangani *presentation layer*, perutean halaman (*page routing*), *state management* otentikasi via `AuthContext`, serta proteksi halaman via `ProtectedRoute`.
   - Mengonsumsi backend API menggunakan `fetch` native dengan menyertakan cookie kredensial (`credentials: 'include'`).
2. **Backend (Express.js 5):**
   - Berperan sebagai pintu gerbang API tunggal bagi pengguna luar (*single entry point*).
   - Menjalankan otentikasi, validasi schema Zod, otorisasi RBAC, penyimpanan fisik berkas via Multer, dan orkestrasi transaksi basis data.
   - Mengisolasi Search Service agar tidak terpapar langsung ke jaringan publik.
3. **Search Service (FastAPI):**
   - Layanan mikro internal berperforma tinggi untuk memproses ekstraksi teks berkas dokumen (PDF, DOCX, TXT).
   - Menjalankan prapemrosesan teks bahasa Indonesia (PySastrawi), pembobotan vektor kata (TF-IDF), dan komputasi nilai kemiripan (Cosine Similarity).
4. **Database (MariaDB / MySQL):**
   - Menyimpan seluruh data relasional dengan integritas ACID, constraint kunci asing (*foreign keys*), indeks pencarian, dan data riwayat aktivitas.
5. **Penyimpanan Berkas (Local Storage):**
   - Berkas fisik dokumen tersimpan di folder `uploads/` yang dipisahkan dari database blob demi efisiensi I/O.

---

## 4. Alur Autentikasi & Keamanan Sesi

Sistem menerapkan protokol keamanan dual-cookie berbasis sesi dan token JWT yang aman dari serangan XSS dan CSRF, dilengkapi dengan *single-flight silent refresh*, *idle session timeout* 30 menit, dan sinkronisasi multi-tab:

```mermaid
sequenceDiagram
    autonumber
    actor Pengguna as Pengguna (Browser)
    participant Front as Frontend (Next.js)
    participant Back as Backend (Express.js)
    participant DB as MariaDB

    Note over Pengguna,DB: 1. Proses Login Utama
    Pengguna->>Front: Masukkan Email & Password
    Front->>Back: POST /api/auth/login { email, password }
    Back->>DB: Cari user aktif berdasarkan email
    DB-->>Back: Data user + hashed_password (bcrypt)
    Back->>Back: Verifikasi bcrypt.compare()
    Back->>DB: Catat sesi di tabel `sessions` (token_hash, last_activity_at = UTC_TIMESTAMP(), expires_at 7 hari)
    Back-->>Front: HTTP 200 OK + Set-Cookie: access_token (15m, Path=/) + Set-Cookie: refresh_token (7d, Path=/api/auth)
    Front->>Pengguna: Redirect ke /dashboard

    Note over Pengguna,DB: 2. Permintaan API Normal (Access Token Masih Berlaku)
    Pengguna->>Front: Navigasi / Unduh Dokumen
    Front->>Back: GET /api/documents/:id (Cookie access_token terlampir)
    Back->>Back: Verifikasi JWT access_token signature & expiry (< 15 menit)
    Back->>DB: Validasi status user & sesi aktif (last_activity_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 MINUTE)) + perbarui last_activity_at
    DB-->>Back: Sesi & User Valid
    Back-->>Front: HTTP 200 OK { data: ... }

    Note over Pengguna,DB: 3. Silent Refresh Otomatis (Access Token Kedaluwarsa > 15 Menit)
    Pengguna->>Front: Interaksi Pengguna (Tab Aktif & Fokus)
    Front->>Back: GET /api/documents/:id (access_token sudah habis)
    Back-->>Front: HTTP 401 Unauthorized (TOKEN_EXPIRED / UNAUTHENTICATED)
    Front->>Front: Tangkap 401 & Ambil Kunci Sinkronisasi (Web Locks API / Polling Lock)
    Front->>Back: POST /api/auth/refresh (Cookie refresh_token terlampir)
    Back->>DB: Validasi sesi aktif, unrevoked, dan tidak idle (last_activity_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 MINUTE))
    DB-->>Back: Sesi Masih Aktif & Tidak Idle
    Back->>DB: Update last_activity_at = UTC_TIMESTAMP() (Refresh token TIDAK dirotasi)
    Back-->>Front: HTTP 200 OK + Set-Cookie: access_token baru (15m, Path=/)
    Front->>Back: Retry GET /api/documents/:id (dengan access_token baru)
    Back-->>Front: HTTP 200 OK { data: ... }
```

### Ketentuan Keamanan Sesi & Token:
1. **Arsitektur Dual-Cookie HttpOnly:**
   - **`access_token` (Short-Lived):** Berumur 15 menit (`Max-Age=900`), disimpan dalam cookie dengan atribut `HttpOnly`, `SameSite=Lax`, dan `Path=/`. Digunakan untuk otorisasi setiap permintaan API terlindungi.
   - **`refresh_token` (Long-Lived):** Berumur 7 hari (`Max-Age=604800`), disimpan dalam cookie dengan atribut `HttpOnly`, `SameSite=Lax`, dan `Path=/api/auth`. Jalur cookie yang terisolasi ke `/api/auth` mencegah pengiriman token jangka panjang pada rute API bisnis lainnya.
2. **Kebijakan Refresh Token (Tanpa Rotasi Token):**
   - Saat rute `POST /api/auth/refresh` dipanggil, backend memvalidasi keberadaan sesi aktif yang belum dicabut (*unrevoked*), belum melewati `expires_at`, dan belum melampaui batas *idle timeout* 30 menit.
   - Backend menerbitkan cookie `access_token` baru dan memperbarui timestamp `last_activity_at = UTC_TIMESTAMP()` di database.
   - **PENTING:** Refresh token **TIDAK mengalami rotasi** (*no refresh token rotation*). Nilai `token_hash` pada tabel `sessions` tetap konsisten sepanjang umur sesi 7 hari atau hingga sesi berakhir/dicabut.
3. **Idle Session Timeout 30 Menit, Activity Tracker, & Keep-Alive:**
   - **Validasi Server-Side (`is_expired` & `is_idle`):** Backend mengevaluasi masa berlaku absolut `(expires_at <= UTC_TIMESTAMP()) AS is_expired` serta batas ketidakaktifan 30 menit `(last_activity_at <= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 MINUTE)) AS is_idle` (dan kondisi aktif `last_activity_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 MINUTE)`). Ketika sesi terdeteksi *idle* (`is_idle = 1`), backend menghapus baris sesi terkait dari tabel `sessions` dan mengembalikan respons **HTTP 401** dengan kode `SESSION_INVALID` serta pesan spesifik: `"Sesi telah berakhir karena tidak ada aktivitas selama 30 menit. Silakan masuk kembali."`
   - **Silent Background Activity Tracker:** Di sisi frontend, hook `useActivityTracker` hanya memantau 4 event interaksi fisik pengguna: **`pointerdown`**, **`keydown`**, **`scroll`**, dan **`touchstart`** (pergerakan kursor `mousemove` atau `mousedown` terpisah tidak dipantau). Pembaruan timestamp aktivitas lokal (`madani_last_active_at`) dan penyiaran ke tab lain menggunakan *throttle* **10 detik** (`LOCAL_ACTIVITY_THROTTLE_MS = 10_000`). Apabila pengguna berinteraksi kembali ketika waktu tidak aktif sudah mencapai `>= 30` menit, tracker menolak mencatat aktivitas baru dan langsung mengakhiri sesi.
   - **Kondisi Pemanggilan Keep-Alive & *Zero Background Keep-Alive*:** Loop evaluasi *heartbeat* berjalan setiap **5 detik** (`HEARTBEAT_TICK_MS = 5_000`). Sinyal *keep-alive* proaktif ke backend (`GET /api/auth/me`) hanya dikirimkan apabila **seluruh 6 syarat berikut terpenuhi secara bersamaan**:
     1. Baseline aktivitas fisik sudah tercatat (`effectiveLastActive > 0`).
     2. Tab peramban sedang terlihat (`document.visibilityState === "visible"`).
     3. Jendela peramban sedang memiliki fokus aktif (`document.hasFocus()`).
     4. Terdapat aktivitas fisik pengguna dalam **10 menit terakhir** (`inactivityDuration < 10 * 60 * 1000`).
     5. Waktu sejak kontak server terakhir telah mencapai **minimal 15 menit** (`serverContactDuration >= 15 * 60 * 1000`), atau baru terbangun dari *system sleep* (`now - lastTick > 10_000`) dengan aktivitas fisik `< 10` menit dan kontak server terakhir `>= 10` menit.
     6. Tidak sedang ada permintaan *keep-alive* lain yang berjalan (`!isSyncingKeepAliveRef.current`).
     Dengan demikian, tab yang berada di latar belakang (*background tab*) atau tidak fokus **sama sekali tidak mengirimkan permintaan keep-alive** (*zero background keep-alive*).
   - **Pengakhiran Senyap & Perilaku Redirect (`/login?reason=idle_timeout`):** Saat durasi tanpa aktivitas fisik mencapai 30 menit (baik terdeteksi oleh *activity tracker* di sisi klien maupun dari pesan error 30 menit pada respons `401 SESSION_INVALID` backend), sesi diakhiri secara senyap tanpa modal peringatan (*warning modal*) dan tanpa hitung mundur (*countdown*). Komponen `ProtectedRoute` mengalihkan pengguna ke URL `/login?reason=idle_timeout` (catatan: halaman `/login` pada implementasi saat ini tidak membaca parameter query `reason` untuk menampilkan banner atau pesan notifikasi khusus di layar login).
4. **Sinkronisasi Multi-Tab & Pencegahan Balapan (Cross-Tab Synchronization):**
   - Menggunakan **Web Locks API** (`navigator.locks.request`) dengan *fallback* polling lock untuk memastikan hanya 1 tab peramban yang mengeksekusi *refresh* ke backend dalam satu waktu (*single-flight refresh*).
   - Menggunakan **BroadcastChannel** (`madani_session_sync`) didukung oleh `StorageEvent` (`localStorage`) untuk menyiarkan status sesi secara instan ke seluruh tab yang terbuka. Ketika pengguna melakukan logout atau mengalami *idle timeout* di salah satu tab, seluruh tab lainnya otomatis keluar seketika.
5. **Fail-Closed Role Guard:**
   - Middleware backend `requireRole` memvalidasi kecocokan `role_id` pengguna pada setiap rute API terlindungi sebelum mengeksekusi kontroler.
   - Komponen frontend `ProtectedRoute` memastikan otorisasi tampilan sesuai peran dan mengarahkan pengguna tanpa hak akses ke halaman `/403`.

---

## 5. Matriks Hak Akses Peran (RBAC) Aktual

Berdasarkan implementasi kode terkini pada [backend/src/routes/](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/routes) dan [frontend/lib/auth/roles.ts](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/roles.ts), hak akses pengguna diatur sebagai berikut:

| Modul / Fitur | Staff (Role 2) | Admin (Role 1) | Super Admin (Role 3) | Catatan Kebijakan |
|---|---|---|---|---|
| **Melihat Dokumen Publik** | Read All | Read All | Read All | Seluruh pengguna aktif dapat membaca dokumen yang tidak terhapus. |
| **Unggah Dokumen (SOP/Program/KC)** | Sesuai Divisi | Lintas Divisi | Lintas Divisi | Staf mengunggah dokumen sesuai divisi kerjanya. |
| **Edit/Hapus Dokumen Milik Sendiri** | Yes | Yes | Yes | Pengunggah dokumen berhak memperbarui metadata dan lampiran. |
| **Edit/Hapus Dokumen Pengguna Lain** | No | Yes | Yes | Admin & Super Admin berhak memoderasi dokumen lintas pengguna. |
| **Whats Up Madani (Catatan Rapat)** | **Full CRUD** | **Full CRUD** | **Full CRUD** | Seluruh staf memiliki hak penuh membuat, mengedit, dan menghapus notulensi rapat mingguan. |
| **Direktori Contact Person** | **Full CRUD** | **Full CRUD** | **Full CRUD** | Seluruh staf berhak menambah, memperbarui, dan mengelola direktori narahubung mitra. |
| **Kelola Sistem — Master Users** | No | No | **Full CRUD** | Hanya Super Admin yang dapat membuat dan menonaktifkan akun staf/admin. |
| **Kelola Sistem — Master Divisi & Peran** | No | No | **Full CRUD** | Khusus Super Admin. |
| **Kelola Sistem — Kategori & Tag** | No | No | **Full CRUD** | Khusus Super Admin. |
| **Kelola Sistem — Trash & Pemulihan** | No | No | **Full CRUD** | Hanya Super Admin yang dapat melihat tempat sampah dan memulihkan dokumen terhapus. |
| **Melihat Riwayat Audit (Timeline)** | Read All | Read All | Read All | Transparan untuk seluruh pengguna pada halaman detail dokumen. |
| **Pengaturan Password Mandiri** | Yes | Yes | Yes | Setiap pengguna dapat memperbarui kata sandi pribadinya. |

> **Klarifikasi Penting mengenai "Direksi":**
> Di dalam skema basis data (`schema.sql` dan `seed.sql`), **Direksi** adalah entitas organisasi berbentuk **Divisi** (`divisions.division_name = 'Direksi'`), **bukan Peran (*Role*)**. Otorisasi hak akses sistem sepenuhnya digerakkan oleh `role_id` (1, 2, atau 3), bukan oleh nama divisi pengguna.

---

## 6. Siklus Hidup Dokumen (Document Lifecycle)

Pengelolaan dokumen di Madani Infosphere mengikuti alur hidup berkas yang ketat demi menjaga integritas data dan jejak audit:

```mermaid
stateDiagram-v2
    [*] --> Unggah: User Upload Berkas (Local / Google Docs)
    Unggah --> PendingIndex: Ekstraksi Metadata & Simpan File
    PendingIndex --> Indexed: Search Service Selesai Tokenisasi & TF-IDF
    PendingIndex --> NoText: Berkas Non-Teks / Gambar Murni
    PendingIndex --> IndexFailed: Kesalahan Parsing Berkas

    Indexed --> SoftDeleted: Pengguna / Admin Menghapus Dokumen
    NoText --> SoftDeleted: Dihapus
    IndexFailed --> SoftDeleted: Dihapus

    state SoftDeleted {
        [*] --> InTrash: deleted_at terisi, berkas hilang dari katalog publik
        InTrash --> Restored: Super Admin Klik 'Pulihkan' di Tab Trash
    }

    Restored --> Indexed: Dokumen kembali aktif di katalog publik & mesin pencari
```

### Langkah-Langkah Siklus Hidup:
1. **Unggah & Validasi (Upload):** Berkas divalidasi ukuran (maksimum 25 MB) dan format ekstensi (PDF, DOCX, XLSX, PPTX, CSV, TXT) atau URL eksternal Google Drive.
2. **Background Indexing:** Layanan FastAPI mengekstrak isi teks dokumen, menyaring stopwords, melakukan stemming kata dasar bahasa Indonesia, dan menyimpan representasi indeks ke tabel `document_index`.
3. **Penghapusan Aman (Soft Delete):** Saat dokumen dihapus, berkas fisik **tidak langsung dimusnahkan**. Kolom `deleted_at` dan `deleted_by` diperbarui. Dokumen otomatis disembunyikan dari katalog pengguna dan hasil pencarian.
4. **Pemulihan Dokumen (Restore):** Super Admin dapat memeriksa berkas di tab *Trash* modul Kelola Sistem dan memulihkannya kembali (`deleted_at = NULL`), mengembalikan dokumen ke katalog semula tanpa kehilangan metadata.
5. **Pencatatan Jejak Audit (Audit Trail):** Setiap perubahan siklus hidup dicatat secara otomatis ke tabel `activity_logs` beserta identitas pelaku (*actor*), timestamp UTC, dan metadata pelengkap.

---

## 7. Arsitektur Mesin Pencari Konten (Search Service)

Mesin pencari dirancang untuk memberikan hasil pencarian yang relevan berdasarkan kemiripan isi dokumen:

1. **Text Extraction:** Mengekstrak teks mentah dari berkas dokumen PDF (`pypdf`), DOCX (`python-docx`), atau teks murni.
2. **Indonesian Text Preprocessing:**
   - *Case folding:* Mengubah seluruh karakter ke huruf kecil.
   - *Stopwords removal:* Menghilangkan kata sambung/kata umum bahasa Indonesia.
   - *Morphological Stemming:* Mengembalikan kata berimbuhan ke kata dasarnya menggunakan algoritma **PySastrawi**.
3. **TF-IDF & Cosine Similarity:**
   - Membangun matriks bobot istilah (*Term Frequency - Inverse Document Frequency*).
   - Menghitung nilai kemiripan sudut kosinus (*Cosine Similarity*) antara vektor query pencarian dengan seluruh vektor dokumen korpus.
4. **Fallback Resilience (Database Search):**
   - Jika layanan mikro FastAPI tidak tersedia (*offline/error*), backend Express secara transparan mengalihkan kueri ke *Database Metadata Search* menggunakan SQL `LIKE` pada kolom `title`, `description`, dan `tags` sehingga fitur pencarian tidak pernah mengalami *deadlock*.

