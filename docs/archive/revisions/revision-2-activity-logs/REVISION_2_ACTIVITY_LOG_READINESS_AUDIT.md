# REVISION 2 — ACTIVITY LOG READINESS AUDIT
## AUDIT KESIAPAN SISTEM PENCATATAN LOG AKTIVITAS (AUDIT TRAIL)

**Tanggal Audit:** 1 November 2026  
**Proyek:** Madani Infosphere — Enterprise Content Management & Knowledge Management System  
**Institusi:** Yayasan Madani Berkelanjutan  
**Metodologi:** Rapid Application Development (RAD)  
**Branch Git Aktif:** `feat/modul-10-auto-description`  
**Status Audit:** **READ-ONLY AUDIT SELESAI**  
**Dokumen Induk:**  
- `docs/prd-v0.2.md` (Product Requirements Document)  
- `docs/REVISION_ROADMAP_AUDIT.md` (Spesifikasi Kebutuhan Revisi REQ-02)  
- `docs/REVISION_1_COMPLETION_CHECKPOINT.md` (Checkpoint Resmi Revision 1)  

---

## 1. EXECUTIVE SUMMARY

Audit ini merupakan evaluasi kesiapan teknis menyeluruh (*technical readiness audit*) yang bersifat **READ-ONLY** untuk mempersiapkan perancangan dan implementasi **Revision 2 — Activity Log (Log Aktivitas / Audit Trail)** pada sistem Madani Infosphere.

Pencatatan log aktivitas diperlukan untuk memenuhi kebutuhan tata kelola sistem, transparansi operasional, dan kepatuhan akuntabilitas (*audit trail*), yaitu merekam siapa (*actor*), melakukan apa (*action*), terhadap objek apa (*entity*), kapan (*timestamp*), serta dari mana (*IP address & client context*).

### Temuan Kunci Audit:
1. **Ketiadaan Fitur Log Aktivitas:** Saat ini sistem Madani Infosphere **belum memiliki fitur Activity Log / Audit Log**. Tidak ditemukan tabel `activity_logs`, service pencatatan aktivitas, endpoint API log, maupun antarmuka visual riwayat aktivitas di frontend.
2. **Konteks Pengguna Sudah Tersedia Penuh di Backend:** Middleware `authenticate.js` telah memvalidasi sesi secara *stateful* dan menyematkan objek identitas lengkap pada `req.user` (`user_id`, `role_id`, `division_id`, `session_id`) dan `req.authSafeUser` (`user_id`, `full_name`, `email`, `role_name`, `division_name`). Informasi ini siap digunakan langsung oleh modul logging tanpa perlu merombak pipeline autentikasi.
3. **Arsitektur Service Siap Diintegrasikan:** Lapisan service (`document.service.js`, `auth.service.js`, `user.service.js`, `category.service.js`, `tag.service.js`, dsb.) memiliki titik integrasi modular yang terisolasi untuk disisipi pemanggilan fungsi pencatatan log (*audit hook*).
4. **Antarmuka Frontend Siap Diperluas:** Halaman [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx) telah menggunakan arsitektur tabulasi berbasis peran Super Admin. Menambahkan Tab ke-5 ("Log Aktivitas") merupakan pendekatan paling konsisten dengan desain yang sudah ada, didukung oleh komponen UI terstandarisasi (`Card`, `Badge`, `Button`, `Modal`, `Pagination`, `Select`, `TextField`, `InlineAlert`, `EmptyState`).
5. **Prinsip Imutabilitas Audit Trail:** Log aktivitas dirancang bersifat *append-only*. Tidak boleh ada endpoint atau fungsi untuk mengedit (`UPDATE`) atau menghapus (`DELETE`) entri log aktivitas, bahkan oleh Super Admin sekalipun.

---

## 2. EXISTING ACTIVITY LOGGING CAPABILITIES

Pemeriksaan kode sumber aktual membuktikan kondisi kapabilitas logging saat ini:

### 2.1. Log Aplikasi Server (Console / Ephemeral Logging)
- **Kondisi Aktual:** Kode backend hanya menggunakan pemanggilan standar `console.log` dan `console.error` (misalnya pada penanganan error dan bootstrap).
- **Keterbatasan:** Bersifat *ephemeral* (hilang saat restart terminal/server), tidak terstruktur, bercampur dengan log debugging teknis, tidak tersimpan dalam basis data, dan sama sekali tidak dapat diakses atau difilter oleh administrator sistem.
- **Kesimpulan:** Log aplikasi server **tidak setara** dan **tidak dapat menggantikan** fungsi Activity Log / Audit Trail.

### 2.2. Metadata Sesi pada Tabel `sessions`
- **Kondisi Aktual:** Tabel `sessions` memiliki kolom `created_at`, `last_activity_at`, `expires_at`, dan `user_agent`.
- **Keterbatasan:** Kolom `last_activity_at` hanya diperbarui secara *timestamp touch* setiap kali pengguna membuat request aktif untuk memelihara batas *idle timeout* 30 menit. Tabel ini tidak mencatat aksi apa yang dilakukan pengguna, endpoint mana yang dipanggil, dokumen apa yang diubah, dan baris sesi akan dihapus saat pengguna logout.
- **Kesimpulan:** Tabel `sessions` adalah mekanisme manajemen masa hidup token, bukan log aktivitas.

### 2.3. Audit Trail Parsial pada Tabel `documents`
- **Kondisi Aktual:** Tabel `documents` menyimpan `user_id` (pengunggah awal), `created_at`, `updated_at`, serta `deleted_at` dan `deleted_by` (hasil Revision 1).
- **Keterbatasan:** Tabel ini hanya merefleksikan kondisi akhir (*current state*). Sistem tidak mencatat riwayat perubahan (siapa yang mengedit judul dokumen dari versi A ke B, kapan dokumen diunduh, atau siapa saja yang telah melihat dokumen).
- **Kesimpulan:** Hanya menyediakan jejak kepemilikan dan penghapusan statis, bukan riwayat audit kronologis.

---

## 3. CURRENT ARCHITECTURE AND RELEVANT FILES

Arsitektur Madani Infosphere menggunakan pola 4-layer: `Route` $\rightarrow$ `Controller` $\rightarrow$ `Service` $\rightarrow$ `Repository`. Berikut berkas-berkas yang relevan untuk integrasi Revision 2:

```
madani-infosphere/
├── backend/
│   ├── src/
│   │   ├── app.js                          # Registrasi rute Express
│   │   ├── constants/
│   │   │   └── roles.js                    # ROLE_ID (Admin: 1, Staff: 2, Super Admin: 3)
│   │   ├── middleware/
│   │   │   ├── authenticate.js             # Menyediakan req.user & req.authSafeUser
│   │   │   └── requireRole.js              # Role authorization guard
│   │   ├── controllers/
│   │   │   ├── auth.controller.js          # Login & Logout handlers
│   │   │   ├── account.controller.js       # Self-service password change handler
│   │   │   ├── document.controller.js      # Document CRUD & restore handlers
│   │   │   ├── category.controller.js      # Category CRUD handlers
│   │   │   ├── tag.controller.js           # Tag CRUD handlers
│   │   │   └── user.controller.js          # User management handlers
│   │   ├── services/
│   │   │   ├── auth.service.js             # Logika otentikasi & sesi
│   │   │   ├── account.service.js          # Logika ganti kata sandi mandiri
│   │   │   ├── document.service.js         # Logika siklus hidup dokumen
│   │   │   ├── category.service.js         # Logika master kategori
│   │   │   ├── tag.service.js              # Logika master tag
│   │   │   └── user.service.js             # Logika master pengguna & reset sandi
│   │   ├── repositories/
│   │   │   ├── session.repository.js       # Manajemen sesi
│   │   │   ├── user.repository.js          # Akses tabel users
│   │   │   └── document.repository.js      # Akses tabel documents
│   │   └── utils/
│   │       └── testGuard.js                # Proteksi database pengujian
│   └── migrations/                         # Direktori skrip SQL DDL
├── frontend/
│   ├── app/
│   │   └── kelola-sistem/
│   │       └── page.tsx                    # Halaman Super Admin (Calon lokasi Tab Log Aktivitas)
│   ├── components/ui/                      # Komponen UI terstandarisasi
│   ├── lib/
│   │   └── api-client.ts                   # Klien API HTTP frontend
│   └── types/                              # Kontrak antarmuka TypeScript
└── docs/
    ├── schema.sql                          # Skema basis data acuan
    └── prd-v0.2.md                         # Spesifikasi produk
```

---

## 4. ACTIVITY LOGGING GAP ANALYSIS

Berdasarkan perbandingan antara kebutuhan audit trail standar dan kondisi aktual repository, ditemukan 6 gap fungsional utama:

| No | Area / Komponen | Kondisi Aktual di Repositori | Kebutuhan Revision 2 | Dampak / Risiko jika Tidak Diperbaiki |
|:---:|---|---|---|---|
| **GAP-01** | **Skema Basis Data** | Tidak ada tabel untuk mencatat aktivitas pengguna di `schema.sql`. | Tabel baru `activity_logs` dengan kolom aktor, aksi, target, deskripsi, metadata, dan timestamp. | Tindakan operasional tidak memiliki jejak rekam persisten. |
| **GAP-02** | **Repository & Service Log** | Tidak ada `activity.repository.js` dan `activity.service.js`. | Modul backend khusus untuk *insert* (append-only) dan *query* terpaginasi. | Tidak ada mekanisme terstruktur untuk menyimpan dan membaca log. |
| **GAP-03** | **Passing Konteks Aktor** | Pada `category.controller.js`, `tag.controller.js`, dan sebagian `user.controller.js`, `req.user` belum diteruskan ke service. | Controller harus meneruskan objek `user` (`user_id`, nama, role) ke service. | Log master data tidak mengetahui siapa administrator yang melakukan mutasi. |
| **GAP-04** | **Audit Hooks di Bisnis** | Service dokumen, auth, dan master data belum memanggil fungsi log saat aksi sukses dieksekusi. | Pemasangan hook `logActivity(...)` pada akhir operasi mutatif yang berhasil. | Aktivitas penting lewat begitu saja tanpa tercatat. |
| **GAP-05** | **API Endpoint Log** | Belum ada rute `GET /api/activity-logs`. | Endpoint terpaginasi dengan filter aktor, rentang tanggal, jenis aksi, dan entitas. | Frontend tidak memiliki sarana untuk mengambil riwayat aktivitas. |
| **GAP-06** | **Antarmuka Frontend** | Halaman `/kelola-sistem` baru memiliki 4 tab (Kategori, Tag, Akun, Trash). | Tab ke-5 ("Log Aktivitas") dengan tabel filterabel, paginasi, dan modal detail metadata. | Administrator tidak memiliki visibilitas atas aktivitas sistem. |

---

## 5. PROPOSED ACTIVITY SCOPE

Aktivitas sistem yang dievaluasi dibagi secara tegas menjadi **Aktivitas Wajib (Mandatory)**, **Aktivitas Opsional (Secondary)**, dan **Aktivitas Dikecualikan (Excluded)** guna menyeimbangkan kedalaman audit trail dengan efisiensi penyimpanan data:

### 5.1. Aktivitas Wajib (Mandatory Activities)

| Kategori | Nama Aksi | Kode Aksi (`action`) | Entitas Target | Metadata yang Disimpan (JSON) | Pertimbangan Keamanan & Privasi |
|---|---|---|---|---|---|
| **Auth** | Login Sukses | `LOGIN_SUCCESS` | `user` | `{ email, role_name, session_id }` | Catat IP dan User-Agent. DILARANG mencatat password. |
| **Auth** | Logout | `LOGOUT` | `session` | `{ session_id, reason: "user_logout" }` | Bukti terminasi sesi yang valid. |
| **Auth** | Ganti Sandi Mandiri | `PASSWORD_CHANGE` | `user` | `{ email, action_type: "self_service" }` | DILARANG mencatat kata sandi lama atau baru! |
| **Auth** | Gagal Login | `LOGIN_FAILED` | `auth` | `{ attempted_email, reason: "invalid_credentials" \| "account_inactive" \| "rate_limited" }` | Sanitasi input email. DILARANG mencatat input pada field password (mencegah typo password tersimpan di log). |
| **Dokumen** | Unggah Dokumen | `DOCUMENT_UPLOAD` | `document` | `{ title, module, section_id, section_name, category_id, category_name, file_name, file_size }` | Mengetahui dokumen apa yang baru masuk ke sistem. |
| **Dokumen** | Edit Metadata | `DOCUMENT_UPDATE` | `document` | `{ document_id, title, updated_fields: ["title", "category_id", ...] }` | Rekam field apa saja yang diubah tanpa menyimpan duplikasi konten biner. |
| **Dokumen** | Soft Delete Dokumen | `DOCUMENT_DELETE` | `document` | `{ document_id, title, module, section_name, file_name }` | Mengetahui siapa yang membuang dokumen ke Tempat Sampah. |
| **Dokumen** | Restore Dokumen | `DOCUMENT_RESTORE` | `document` | `{ document_id, title, module, section_name, file_name }` | Mengetahui siapa Super Admin yang memulihkan dokumen. |
| **Dokumen** | Unduh Berkas | `DOCUMENT_DOWNLOAD` | `document` | `{ document_id, title, module, file_name }` | Memantau eksfiltrasi atau akses terhadap berkas fisik dokumen. |
| **Master** | Tambah Kategori | `CATEGORY_CREATE` | `category` | `{ category_id, category_name }` | Pelacakan penambahan master jenis dokumen. |
| **Master** | Edit Kategori | `CATEGORY_UPDATE` | `category` | `{ category_id, old_name, new_name }` | Pelacakan perubahan nama jenis dokumen. |
| **Master** | Hapus Kategori | `CATEGORY_DELETE` | `category` | `{ category_id, category_name }` | Pelacakan pembersihan master kategori. |
| **Master** | Tambah Tag | `TAG_CREATE` | `tag` | `{ tag_id, tag_name }` | Pelacakan penambahan label dokumen. |
| **Master** | Edit Tag | `TAG_UPDATE` | `tag` | `{ tag_id, old_name, new_name }` | Pelacakan standardisasi label. |
| **Master** | Hapus Tag | `TAG_DELETE` | `tag` | `{ tag_id, tag_name }` | Pelacakan pembersihan label. |
| **User** | Buat Pengguna Baru | `USER_CREATE` | `user` | `{ target_user_id, target_name, target_email, target_role, target_division }` | DILARANG mencatat password default! |
| **User** | Ubah Profil / Peran | `USER_UPDATE` | `user` | `{ target_user_id, target_name, target_email, old_role, new_role, division }` | Pelacakan eskalasi hak akses (privilege escalation). |
| **User** | Aktivasi / Deaktivasi | `USER_STATUS_CHANGE` | `user` | `{ target_user_id, target_name, target_email, is_active }` | Pelacakan pemblokiran atau pembukaan akses akun. |
| **User** | Reset Kata Sandi | `USER_PASSWORD_RESET` | `user` | `{ target_user_id, target_name, target_email, reset_by_admin: true }` | DILARANG mencatat password hasil reset! |

### 5.2. Aktivitas Opsional (Secondary Priority)
- **Weekly Meetings:** `MEETING_CREATE`, `MEETING_UPDATE`, `MEETING_DELETE`, `MEETING_PHOTO_UPLOAD`.
- **Contact Persons:** `CONTACT_CREATE`, `CONTACT_UPDATE`, `CONTACT_DELETE`.
- *Analisis:* Dapat diintegrasikan pada sub-fase lanjutan setelah modul Dokumen, User, dan Master Data stabil.

### 5.3. Aktivitas yang Dikecualikan (Excluded from Logging)
- **Read / View Operations Biasa:** Membuka halaman dashboard, melihat katalog dokumen, melihat daftar kontak, atau melakukan pencarian teks biasa (`GET /api/documents`, `GET /api/documents/search`).
- *Alasan Pengecualian:* Menghasilkan volume data yang masif (*log bloat*) tanpa nilai audit keamanan yang signifikan bagi CMS internal skala yayasan (~ribuan baris per hari hanya dari aktivitas browsing biasa). Pengecualian ini menjaga performa database MariaDB tetap optimal.

---

## 6. PROPOSED DATABASE SCHEMA

Diusulkan pembuatan satu tabel baru bernama **`activity_logs`** pada MariaDB.

### 6.1. Definisi Skema Tabel (`activity_logs`)
```sql
CREATE TABLE activity_logs (
  log_id       INT AUTO_INCREMENT PRIMARY KEY,
  user_id      INT NULL,                          -- Aktor (NULL jika user terhapus atau unauthenticated)
  user_name    VARCHAR(150) NULL,                 -- Snapshot nama aktor saat aksi terjadi
  user_email   VARCHAR(255) NULL,                 -- Snapshot email aktor saat aksi terjadi
  user_role    VARCHAR(50) NULL,                  -- Snapshot peran aktor saat aksi terjadi (Super Admin/Admin/Staff)
  action       VARCHAR(50) NOT NULL,              -- Kode aksi terstandarisasi (mis. DOCUMENT_UPLOAD, LOGIN_SUCCESS)
  entity_type  VARCHAR(50) NOT NULL,              -- Jenis entitas (document, user, category, tag, auth, session)
  entity_id    INT NULL,                          -- ID entitas terkait (document_id, user_id, category_id, dll)
  description  VARCHAR(255) NOT NULL,             -- Ringkasan manusiawi (Bahasa Indonesia)
  metadata     LONGTEXT NULL,                     -- Detail payload kontekstual dalam format JSON
  ip_address   VARCHAR(45) NULL,                  -- Alamat IP v4 / v6
  user_agent   VARCHAR(255) NULL,                 -- String browser / sistem operasi (terpotong aman)
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  
  CONSTRAINT fk_activity_logs_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE SET NULL ON UPDATE CASCADE,
    
  INDEX idx_activity_logs_created_at (created_at DESC),
  INDEX idx_activity_logs_user_id (user_id),
  INDEX idx_activity_logs_action (action),
  INDEX idx_activity_logs_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

### 6.2. Evaluasi Desain Teknis Basis Data
1. **Perilaku Foreign Key & Kolom Snapshot:**
   - Menggunakan `user_id INT NULL` dengan klausul `ON DELETE SET NULL`.
   - **Fitur Khusus (Snapshot Columns):** Dilengkapi kolom denormalisasi `user_name`, `user_email`, dan `user_role` yang diisi saat *insert*. Jika akun pengguna dihapus di masa depan, `user_id` menjadi `NULL`, namun nama dan peran pelaku **tetap terbaca secara permanen pada riwayat audit**, mencegah hilangnya akuntabilitas (*non-repudiation*).
2. **Strategi Pengindeksan (Indexing):**
   - `idx_activity_logs_created_at (created_at DESC)`: Menjamin performa tinggi $O(\log n)$ saat memuat halaman pertama riwayat terbaru dan filter tanggal.
   - `idx_activity_logs_user_id`: Mempercepat pencarian seluruh aktivitas yang dilakukan pengguna tertentu.
   - `idx_activity_logs_action`: Mempercepat pemfilteran berdasarkan jenis aksi tertentu.
   - `idx_activity_logs_entity`: Mempercepat penarikan riwayat hidup dokumen atau pengguna tertentu (*"lihat riwayat dokumen ID 156"*).
3. **Penyimpanan Metadata JSON:**
   - Kolom `metadata` menyimpan struktur data fleksibel yang dapat berbeda-beda antar jenis aksi tanpa memerlukan modifikasi skema tabel di kemudian hari.
4. **Konsistensi Transaksi & Decoupling:**
   - **Prinsip Fail-Safe:** Kegagalan penulisan log aktivitas **tidak boleh membatalkan (rollback) operasi bisnis utama** kecuali untuk aksi yang secara regulasi mewajibkan audit atomik mutlak. Pemanggilan log dibungkus dalam blok *try-catch* defensif yang mencatat kegagalan ke server log jika database logging bermasalah.
5. **Kebijakan Retensi Data:**
   - Untuk organisasi skala Yayasan Madani Berkelanjutan (~20 akun, estimasi ~1.000–3.000 aktivitas penting per bulan), ukuran tabel diperkirakan hanya bertambah ~1–2 MB per tahun.
   - **Rekomendasi:** Data log dipertahankan tanpa batas waktu (*indefinite retention*) atau minimal 2 tahun masa retensi tanpa *auto-purge*.

---

## 7. ACCESS CONTROL MATRIX

Penentuan hak akses terhadap Activity Log memerlukan pertimbangan keamanan dan privasi yang cermat:

### 7.1. Evaluasi Opsi Hak Akses

| Opsi Model Akses | Deskripsi & Target Pengguna | Kelebihan | Kelemahan & Risiko | Keselarasan PRD |
|---|---|---|---|:---:|
| **Opsi A (Rekomendasi Utama)** | **Hanya Super Admin (`role_id: 3`)** | Keamanan maksimal. Log audit memuat data sensitif seluruh organisasi (siapa mendownload apa, IP address, perubahan peran, kegagalan login). Selaras penuh dengan penempatan menu di Kelola Sistem. | Admin operasional tidak dapat melihat riwayat tindakan staf di divisinya secara mandiri. | **SANGAT TINGGI** (Sesuai PRD §1.3 & D-02) |
| **Opsi B** | **Super Admin dan Admin (`role_id: 1`)** | Admin dapat memantau aktivitas timnya. | Berisiko membocorkan aktivitas administratif Super Admin (misalnya saat Super Admin memodifikasi akun Admin lain). Memerlukan pembagian permission yang rumit. | SEDANG |
| **Opsi C (Tiered Visibility)** | Super Admin lihat semua; Admin lihat non-user logs; Staff hanya lihat aktivitas miliknya sendiri di menu Pengaturan. | Transparansi penuh bagi setiap pengguna. | Kompleksitas kueri backend tinggi dan membutuhkan halaman terpisah di modul Pengaturan untuk Staff. | RENDAH (Over-engineering untuk RAD) |

### 7.2. Rekomendasi Kebijakan Otorisasi (RBAC)
- Mengadopsi **Opsi A (Eksklusif Super Admin)** untuk implementasi Revision 2.
- Endpoint API:
  - `GET /api/activity-logs`: Dilindungi oleh middleware `authenticate` dan `requireRole(ROLE_ID.SUPER_ADMIN)`. Pengguna Staff dan Admin ditolak dengan HTTP 403 FORBIDDEN.
- Mutasi Log:
  - **TIDAK ADA** rute `POST /api/activity-logs`, `PUT /api/activity-logs/:id`, atau `DELETE /api/activity-logs/:id`. Log hanya dapat ditulis oleh *internal backend service methods*.

---

## 8. FRONTEND PLACEMENT AND UX PROPOSAL

### 8.1. Penempatan Navigasi
Ditempatkan sebagai **Tab ke-5 pada halaman `/kelola-sistem`**:
```
[ Kategori Dokumen (5) ] [ Tag Dokumen (6) ] [ Manajemen Akun (5) ] [ Dokumen Terhapus (0) ] [ Log Aktivitas ]
```
- **Alasan:** Halaman `/kelola-sistem` sudah dilindungi oleh `ProtectedRoute allowedRoles={[ROLE_ID.SUPER_ADMIN]}`. Pengguna non-Super Admin tidak akan dapat melihat maupun mengakses tab ini.

### 8.2. Rancang Bangun Tampilan Antarmuka (UX)
1. **Header & Deskripsi Tab:**
   - Judul: *"Audit Trail & Log Aktivitas Sistem"*.
   - Deskripsi: *"Catatan riwayat aktivitas pengguna yang bersifat append-only untuk memantau keamanan, perubahan dokumen, dan administrasi sistem."*
2. **Bilah Filter & Pencarian Komprehensif:**
   - **Search Input:** Input pencarian bebas untuk mencocokkan nama pengguna, email, judul dokumen, atau deskripsi aksi.
   - **Filter Modul / Entitas:** Dropdown `Select` (Semua Entitas, Dokumen, Pengguna, Kategori/Tag, Autentikasi).
   - **Filter Jenis Aksi:** Dropdown `Select` (Semua Aksi, Login, Unggah, Edit, Hapus, Pulihkan, Unduh, Ganti Peran).
   - **Filter Tanggal:** Input rentang tanggal (*Dari Tanggal* s.d. *Sampai Tanggal*).
   - **Tombol Reset:** Mengembalikan seluruh filter ke kondisi bawaan.
3. **Tabel Log Aktivitas:**
   - Kolom 1: **Waktu** (Tanggal & jam WIB format `id-ID`, e.g. `1 Nov 2026, 09:15`).
   - Kolom 2: **Pelaku** (Nama lengkap, email, dan `Badge` peran).
   - Kolom 3: **Aksi** (`Badge` semantik: Hijau untuk Create/Restore/Login, Biru untuk Update, Merah untuk Delete/Inactive, Abu-abu untuk Download).
   - Kolom 4: **Objek / Entitas** (Tipe dan nama entitas target, e.g. `Dokumen: Renstra 2026`).
   - Kolom 5: **Deskripsi** (Ringkasan aktivitas yang mudah dipahami).
   - Kolom 6: **Aksi** (Tombol *"Detail"* untuk membuka modal JSON metadata).
4. **Modal Detail Aktivitas (`Modal`):**
   - Menampilkan detail teknis lengkap:
     - IP Address dan User-Agent client.
     - ID Entitas dan Tautan langsung ke dokumen terkait (jika dokumen masih aktif).
     - Payload Metadata terformat rapi (Key-Value pasangan, bukan raw string).
5. **State Feedback yang Kokoh:**
   - **Loading:** Skeleton shimmer tabel 10 baris saat data sedang dimuat.
   - **Error:** Kotak peringatan `InlineAlert variant="error"` disertai tombol *"Coba Lagi"*.
   - **Empty State:** `EmptyState` bernuansa netral saat tidak ada log atau saat filter pencarian menghasilkan 0 baris.

---

## 9. SECURITY AND PRIVACY CONSIDERATIONS

Implementasi Activity Log harus memenuhi standar perlindungan data dan keamanan informasi:

1. **Pencegahan Kebocoran Kredensial (Strict Password Redaction):**
   - Dilarang keras mencatat nilai kata sandi dalam bentuk apa pun (baik plaintext, hash bcrypt, maupun token refresh) pada kolom `description` maupun `metadata`.
   - Pada penanganan `LOGIN_FAILED`, sistem **hanya boleh mencatat email yang diinputkan**, dan **dilarang menyalin isi input password** ke dalam log (menghindari terekamnya kata sandi yang salah ketik pada kolom username).
2. **Imutabilitas Log Audit (Append-Only Guarantee):**
   - Skrip migrasi dan routing Express tidak boleh menyediakan API update atau delete untuk tabel `activity_logs`.
   - Hanya operasi `INSERT` dan `SELECT` yang diizinkan pada lapisan repository.
3. **Resolusi Alamat IP yang Aman:**
   - Mengambil IP melalui `req.ip` atau header `x-forwarded-for` jika berada di balik reverse proxy (mis. NGINX), dengan validasi string IPv4/IPv6 agar tidak terjadi *header injection*.
4. **Sanitasi User-Agent:**
   - String `user-agent` dipotong maksimal 255 karakter dan disanitasi dari karakter kontrol untuk mencegah *log injection* atau serangan XSS saat dirender di antarmuka web.

---

## 10. IMPLEMENTATION ROADMAP

Pengembangan Revision 2 direkomendasikan untuk dieksekusi secara bertahap melalui **7 fase vertikal terstruktur**:

```
┌────────────────────────────────────────────────────────────────────────┐
│               ROADMAP IMPLEMENTASI REVISION 2 — ACTIVITY LOG          │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2.0: Review & Persetujuan Arsitektur / Keputusan Teknis         │
│            (Persetujuan dokumen audit kesiapan ini oleh operator)      │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2.1: Migrasi Skema Basis Data (Tabel activity_logs)             │
│            (Pembuatan migration SQL, rehearsal DB test, eksekusi resmi)│
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2.2: Backend Core Logging Service & Repository                   │
│            (Implementasi activity.repository.js & activity.service.js) │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2.3: Service-Layer Instrumentation (Pemasangan Hooks)            │
│            (Integrasi hook log pada Auth, Document, User, Master Data) │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2.4: Backend API Controller & Role Authorization                 │
│            (Endpoint GET /api/activity-logs terpaginasi & terfilter)   │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2.5: Frontend Foundation, Types, API Client & UI Tab 5           │
│            (Implementasi tab Log Aktivitas pada Kelola Sistem)         │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2.6: Runtime Integration & Regression Testing                    │
│            (Pengujian otomatis seluruh skenario aksi & keselamatan)    │
├────────────────────────────────────────────────────────────────────────┤
│ PHASE 2.7: Final Completion Checkpoint Revision 2                      │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 11. ACCEPTANCE CRITERIA (AC-LOG-01 S.D. AC-LOG-08)

Rancangan kriteria penerimaan yang wajib dipenuhi saat implementasi:

- **AC-LOG-01 (Authentication Logging):** Login sukses, logout, perubahan kata sandi mandiri, dan kegagalan login tercatat dengan benar di `activity_logs` tanpa membocorkan kata sandi.
- **AC-LOG-02 (Document Lifecycle Logging):** Aksi upload dokumen baru, edit metadata, soft delete, restore, dan download dokumen menghasilkan baris log dengan `entity_type = 'document'` dan metadata yang akurat.
- **AC-LOG-03 (Master Data Logging):** Penambahan, perubahan, dan penghapusan Kategori serta Tag tercatat dengan identitas administrator yang mengeksekusinya.
- **AC-LOG-04 (User Management Logging):** Pembuatan user baru, pengubahan peran/divisi, aktivasi/deaktivasi akun, dan reset sandi oleh Super Admin tercatat lengkap.
- **AC-LOG-05 (Immutability & Integrity):** Log aktivitas bersifat append-only. Jika pengguna dihapus dari sistem, baris log historis miliknya tetap ada dengan nama snapshot dan `user_id = NULL`.
- **AC-LOG-06 (Strict Access Control):** Endpoint API dan Tab UI Log Aktivitas hanya dapat diakses oleh Super Admin (`role_id: 3`). Akses oleh Admin operasional, Staff, atau tamu menghasilkan HTTP 403 / 401.
- **AC-LOG-07 (Filtering & Pagination):** Log aktivitas dapat difilter berdasarkan rentang tanggal, jenis aksi, entitas target, dan kata kunci pencarian, dengan metadata paginasi yang konsisten.
- **AC-LOG-08 (Non-Breaking Decoupling & Regression):** Jika terjadi galat internal pada fungsi pencatatan log, operasi bisnis utama (mis. upload dokumen) tetap berhasil berjalan tanpa crash, dan fitur lama tidak mengalami regresi.

---

## 12. RISKS AND DEPENDENCIES

| ID Risiko | Deskripsi Risiko | Keparahan | Kemungkinan | Mitigasi yang Diusulkan |
|:---:|---|:---:|:---:|---|
| **RSK-LOG-01** | Kegagalan penulisan log menggagalkan transaksi bisnis | **HIGH** | **RENDAH** | Bungkus pemanggilan `logActivity` dalam blok defensif *try-catch* atau pisahkan dari transaksi DB utama (kecuali aksi yang mewajibkan audit atomik). |
| **RSK-LOG-02** | Kebocoran kata sandi pada log gagal login | **CRITICAL** | **SEDANG** | Terapkan sanitasi ketat: fungsi logging secara eksplisit membuang properti `password`, `current_password`, dan `token` dari objek metadata sebelum *insert*. |
| **RSK-LOG-03** | Lonjakan volume data (*Log Bloat*) | **MEDIUM** | **RENDAH** | Batasi cakupan logging hanya pada aksi mutatif dan unduhan; kecualikan pembacaan katalog dan pencarian biasa. |
| **RSK-LOG-04** | Degradasi performa query pada tabel log yang membesar | **MEDIUM** | **SEDANG** | Pasang indeks komposit pada `created_at DESC` dan batasi `limit` maksimal paginasi (maks 50 entri per halaman). |
| **RSK-LOG-05** | Inkonsistensi data aktor saat user terhapus | **HIGH** | **RENDAH** | Gunakan kolom snapshot (`user_name`, `user_email`, `user_role`) bersamaan dengan `ON DELETE SET NULL`. |

---

## 13. FINAL RECOMMENDATION & KEPUTUSAN YANG MEMBUTUHKAN PERSETUJUAN

### 13.1. Kesimpulan Kesiapan Sistem
Sistem Madani Infosphere dinyatakan **SIAP (READY)** untuk memasuki tahap implementasi **Revision 2 — Activity Log**. Seluruh dependensi fondasi (autentikasi sesi, context injection `req.user`, arsitektur 4-layer backend, dan tabulasi frontend) sudah tersedia dan stabil.

### 13.2. Keputusan Teknis yang Membutuhkan Persetujuan Operator Sebelum Phase 2.1:
Sebelum memulai penulisan skrip migrasi database (Phase 2.1), operator proyek diharapkan menyetujui 4 keputusan berikut:

1. **[DECISION-2A] Otorisasi Akses Log Aktivitas:**
   - *Rekomendasi:* **Eksklusif Super Admin (`role_id: 3`)** melalui Tab ke-5 di `/kelola-sistem`. Admin operasional dan Staff tidak diberi akses melihat log audit.
2. **[DECISION-2B] Pencatatan Aksi Unduh Dokumen (Document Download):**
   - *Rekomendasi:* **Wajib Dicatat**. Mengingat volume unduhan pada organisasi internal yayasan relatif terkontrol, pencatatan unduhan dokumen penting untuk mendeteksi eksfiltrasi data dokumen.
3. **[DECISION-2C] Pencatatan Percobaan Gagal Login (Failed Logins):**
   - *Rekomendasi:* **Wajib Dicatat dengan Redaksi Password Ketat**. Mencatat percobaan gagal dengan menyimpan email yang dicoba, alamat IP, dan User-Agent, tanpa pernah menyalin karakter password.
4. **[DECISION-2D] Kebijakan Retensi Data Log:**
   - *Rekomendasi:* **Retensi Permanen (Indefinite)** pada basis data MariaDB tanpa auto-purge pada fase ini, karena estimasi pertumbuhan data sangat kecil (< 2 MB/tahun).

---

*(Sesuai instruksi batasan kerja, proses dihentikan di sini. Tidak ada kode atau migrasi yang diimplementasikan sebelum hasil audit ini ditinjau dan disetujui).*

