# DATABASE & SKEMA DATA — MADANI INFOSPHERE

Dokumen ini merupakan referensi resmi struktur basis data relasional **Madani Infosphere**. Seluruh tabel, kolom, constraint, dan indeks disusun berdasarkan kode skema aktual [schema.sql](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/schema.sql) dan migrasi lanjutan di `backend/migrations/`.

---

## 1. Konfigurasi Basis Data

- **Database Engine:** MariaDB `10.4+` / MySQL `8.0+`
- **Nama Basis Data:** `madani_infosphere`
- **Character Set Default:** `utf8mb4`
- **Collation Default:** `utf8mb4_unicode_ci`
- **Zona Waktu Penyimpanan:** `UTC` (`+00:00`) pada seluruh kolom `TIMESTAMP` dan `DATETIME`. Konversi zona waktu tampilan lokal (`Asia/Jakarta` / `WIB`) dilakukan pada antarmuka frontend.

---

## 2. Diagram Relasi Entitas (Entity-Relationship Diagram)

Berikut adalah diagram relasi antar-entitas inti sistem Madani Infosphere (16 tabel):

```mermaid
erDiagram
    ROLES ||--o{ USERS : "diberikan kepada"
    DIVISIONS ||--o{ USERS : "memiliki anggota"
    SECTIONS ||--o| DIVISIONS : "terhubung ke divisi program"
    
    USERS ||--o{ SESSIONS : "memiliki sesi aktif"
    USERS ||--o{ DOCUMENTS : "mengunggah / menghapus berkas"
    USERS ||--o{ ACTIVITY_LOGS : "melakukan aksi"
    USERS ||--o{ CONTACT_PERSONS : "mengelola kontak"
    USERS ||--o{ WEEKLY_MEETINGS : "mencatat rapat"
    USERS ||--o{ MEETING_DOCUMENTS : "mengunggah berkas rapat"
    
    SECTIONS ||--o{ DOCUMENTS : "mengelompokkan"
    CATEGORIES ||--o{ DOCUMENTS : "mengklasifikasikan"
    
    DOCUMENTS ||--o{ DOCUMENT_TAGS : "memiliki relasi tag"
    TAGS ||--o{ DOCUMENT_TAGS : "diasosiasikan ke"
    
    DOCUMENTS ||--o{ DOCUMENT_PHOTOS : "memiliki lampiran foto"
    DOCUMENTS ||--o{ DOCUMENT_INDEX : "memiliki indeks term TF-IDF"
    
    WEEKLY_MEETINGS ||--o{ MEETING_PHOTOS : "memiliki foto rapat"
    WEEKLY_MEETINGS ||--o| MEETING_DOCUMENTS : "memiliki 1 berkas rapat"
```

---

## 3. Kamus Data Entitas Utama (Data Dictionary)

### 3.1 Tabel `roles`
Menyimpan peran pengguna sistem untuk otorisasi hak akses (RBAC).
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `role_id` | INT AUTO_INCREMENT | NO | PK | ID unik peran (1: Admin, 2: Staff, 3: Super Admin). |
| `role_name` | VARCHAR(100) | NO | UNIQUE (`uq_roles_role_name`) | Nama peran sistem. |
| `description` | TEXT | YES | - | Penjelasan cakupan wewenang peran. |
| `created_at` | TIMESTAMP | NO | - | Waktu pembuatan baris (`DEFAULT CURRENT_TIMESTAMP`). |
| `updated_at` | TIMESTAMP | NO | - | Waktu pembaruan terakhir (`ON UPDATE CURRENT_TIMESTAMP`). |

### 3.2 Tabel `divisions`
Menyimpan struktur divisi kerja dan tim operasional Yayasan Madani Berkelanjutan.
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `division_id` | INT AUTO_INCREMENT | NO | PK | ID unik divisi. |
| `division_name` | VARCHAR(100) | NO | - | Nama divisi (misal: Keuangan, Tim Hutan dan Iklim, Direksi). |
| `section_id` | INT | YES | FK (`fk_division_menangani_section`) | Tautan ke `sections.section_id` (`ON DELETE SET NULL ON UPDATE CASCADE`). |
| `created_at` | TIMESTAMP | NO | - | Waktu pembuatan baris (`DEFAULT CURRENT_TIMESTAMP`). |
| `updated_at` | TIMESTAMP | NO | - | Waktu pembaruan terakhir (`ON UPDATE CURRENT_TIMESTAMP`). |

### 3.3 Tabel `sections`
Menyimpan bagian/seksi modul katalog dokumen (Program, Knowledge Center, SOP).
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `section_id` | INT AUTO_INCREMENT | NO | PK | ID unik seksi. |
| `section_name` | VARCHAR(150) | NO | - | Nama bagian (misal: Hutan dan Iklim, Keuangan, Publikasi Internal). |
| `description` | TEXT | YES | - | Deskripsi lingkup berkas pada seksi. |
| `module` | ENUM('program', 'knowledge_center', 'sop') | NO | - | Modul induk pemilik seksi. |
| `created_at` | TIMESTAMP | NO | - | Waktu pembuatan baris (`DEFAULT CURRENT_TIMESTAMP`). |
| `updated_at` | TIMESTAMP | NO | - | Waktu pembaruan terakhir (`ON UPDATE CURRENT_TIMESTAMP`). |

### 3.4 Tabel `categories`, `tags`, `document_tags`, dan `document_index`
Tabel master klasifikasi dan pengindeksan pencarian dokumen:
- **`categories`:** `category_id` (`INT AUTO_INCREMENT`, PK), `category_name` (`VARCHAR(100) NOT NULL`), `description` (`TEXT NULL`), `created_at` (`TIMESTAMP`), `updated_at` (`TIMESTAMP`).
- **`tags`:** `tag_id` (`INT AUTO_INCREMENT`, PK), `tag_name` (`VARCHAR(100) NOT NULL UNIQUE`), `created_at` (`TIMESTAMP`), `updated_at` (`TIMESTAMP`).
- **`document_tags`:** `document_id` (`INT NOT NULL`, FK $\rightarrow$ `documents.document_id` `ON DELETE CASCADE`), `tag_id` (`INT NOT NULL`, FK $\rightarrow$ `tags.tag_id` `ON DELETE CASCADE`), Composite Primary Key `(document_id, tag_id)`.
- **`document_index`:** `index_id` (`INT AUTO_INCREMENT`, PK), `document_id` (`INT NOT NULL`, FK $\rightarrow$ `documents.document_id` `ON DELETE CASCADE`), `term` (`VARCHAR(255) NOT NULL`, INDEX `idx_document_index_term`), `tf` (`DECIMAL(10,6) NOT NULL`), `idf` (`DECIMAL(10,6) NOT NULL`), `tf_idf_score` (`DECIMAL(10,6) NOT NULL`).

### 3.5 Tabel `users`
Menyimpan akun pengguna, kredensial terenkripsi bcrypt, dan status aktif.
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `user_id` | INT AUTO_INCREMENT | NO | PK | ID unik pengguna. |
| `division_id` | INT | NO | FK (`fk_user_menaungi_division`) | Kunci asing ke `divisions.division_id` (`ON DELETE RESTRICT`). |
| `role_id` | INT | NO | FK (`fk_user_memiliki_role`) | Kunci asing ke `roles.role_id` (`ON DELETE RESTRICT`). |
| `full_name` | VARCHAR(150) | NO | - | Nama lengkap pengguna. |
| `email` | VARCHAR(255) | NO | UNIQUE | Alamat email unik login. |
| `hashed_password`| VARCHAR(255) | NO | - | Hash kata sandi menggunakan bcrypt (cost factor 10). |
| `is_active` | TINYINT(1) | NO | - | Status aktif akun (`DEFAULT 1`: aktif, `0`: dinonaktifkan). |
| `created_at` | TIMESTAMP | NO | - | Waktu pendaftaran akun (UTC). |
| `updated_at` | TIMESTAMP | NO | - | Waktu pembaruan profil terakhir (UTC). |

### 3.6 Tabel `sessions`
Menyimpan sesi login aktif, hash token, dan pelacakan ketidakaktifan (*idle timeout*).
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `session_id` | INT AUTO_INCREMENT | NO | PK | ID unik sesi. |
| `user_id` | INT | NO | FK (`fk_session_mendapatk_user`) | Kunci asing ke `users.user_id` (`ON DELETE CASCADE`). |
| `token_hash` | VARCHAR(255) | NO | INDEX (`idx_sessions_token_hash`) | SHA-256 hash dari token sesi untuk pencarian cepat. |
| `created_at` | TIMESTAMP | NO | - | Waktu pembuatan sesi (`DEFAULT CURRENT_TIMESTAMP`). |
| `last_activity_at` | DATETIME | NO | - | Waktu aktivitas HTTP terakhir (evaluasi idle timeout 30 menit, `DEFAULT CURRENT_TIMESTAMP`). |
| `expires_at` | DATETIME | NO | - | Batas waktu kedaluwarsa absolut sesi. |
| `user_agent` | VARCHAR(255) | YES | - | Informasi peramban/perangkat pengguna. |

### 3.7 Tabel `documents`
Tabel utama penyimpanan metadata seluruh berkas dokumen (SOP, Program, Knowledge Center).
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `document_id` | INT AUTO_INCREMENT | NO | PK | ID unik dokumen. |
| `user_id` | INT | NO | FK (`fk_document_mengungga_user`) | Pengunggah berkas (`users.user_id`, `ON DELETE RESTRICT`). |
| `section_id` | INT | NO | FK (`fk_document_menghasil_sections`) | Seksi katalog (`sections.section_id`, `ON DELETE RESTRICT`). |
| `category_id` | INT | NO | FK (`fk_document_mengelomp_category`) | Kategori dokumen (`categories.category_id`, `ON DELETE RESTRICT`). |
| `source_type` | ENUM('file', 'google_drive') | NO | INDEX (`idx_documents_source_type`) | Sumber berkas: `'file'` (`DEFAULT`) atau `'google_drive'`. |
| `title` | VARCHAR(255) | NO | - | Judul dokumen. |
| `description` | TEXT | YES | - | Deskripsi/ringkasan isi dokumen. |
| `file_path` | VARCHAR(500) | YES | - | Lokasi penyimpanan fisik di folder `uploads/` (`NULL` jika `'google_drive'`). |
| `external_url`| VARCHAR(1000)| YES | - | URL Google Docs/Sheets/Slides (bila `source_type='google_drive'`). |
| `file_name` | VARCHAR(255) | YES | - | Nama berkas asli saat diunggah (`NULL` jika `'google_drive'`). |
| `file_type` | VARCHAR(100) | YES | - | MIME type berkas, mis. `application/pdf` (`NULL` jika `'google_drive'`). |
| `file_size` | INT UNSIGNED | YES | - | Ukuran berkas fisik dalam bytes (`NULL` jika `'google_drive'`). |
| `index_status`| ENUM('pending', 'indexed', 'failed', 'no_text') | NO | - | Status indeks search service (`DEFAULT 'pending'`). |
| `module` | ENUM('program', 'knowledge_center', 'sop') | NO | INDEX (`idx_documents_module`) | Modul pemilik dokumen. |
| `year` | YEAR | NO | INDEX (`idx_documents_year`) | Tahun publikasi dokumen (4 digit). |
| `references_link`| VARCHAR(255)| YES | - | Tautan rujukan eksternal tambahan. |
| `created_at` | TIMESTAMP | NO | - | Tanggal unggah berkas (UTC). |
| `updated_at` | TIMESTAMP | NO | - | Tanggal pembaruan metadata terakhir (UTC). |
| `deleted_at` | DATETIME | YES | INDEX (`idx_documents_deleted_at`) | Soft-delete flag: terisi waktu penghapusan (UTC) jika berkas masuk Trash. |
| `deleted_by` | INT(11) | YES | FK (`fk_documents_deleted_by`) | User ID pihak yang menghapus dokumen (`users.user_id`, `ON DELETE SET NULL`). |

### 3.8 Tabel `document_photos`
Menyimpan lampiran multi-foto kegiatan/evidence yang diasosiasikan dengan dokumen (7 kolom).
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `photo_id` | INT AUTO_INCREMENT | NO | PK | ID unik lampiran foto. |
| `document_id` | INT | NO | FK (`fk_documentphoto_document`), INDEX (`idx_documentphotos_document_id`) | Kunci asing ke `documents.document_id` (`ON DELETE CASCADE ON UPDATE CASCADE`). |
| `file_path` | VARCHAR(500) | NO | - | Path penyimpanan fisik foto di disk. |
| `file_name` | VARCHAR(255) | NO | - | Nama berkas asli foto saat diunggah. |
| `file_type` | VARCHAR(100) | NO | - | MIME type foto (`image/jpeg`, `image/png`, `image/webp`). |
| `file_size` | INT UNSIGNED | NO | - | Ukuran berkas foto dalam bytes (maks 5 MB). |
| `created_at` | TIMESTAMP | NO | - | Waktu unggah foto (`DEFAULT CURRENT_TIMESTAMP`). |

### 3.9 Tabel `activity_logs`
Menyimpan riwayat jejak audit (*audit trail*) bersifat *append-only* atas setiap operasi data kritis (13 kolom).
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `activity_log_id` | BIGINT AUTO_INCREMENT | NO | PK | ID unik catatan audit. |
| `user_id` | INT(11) | YES | FK (`fk_activity_logs_user`), INDEX (`idx_activity_logs_user_created`) | Pengguna yang melakukan aksi (`users.user_id`, `ON DELETE SET NULL`). |
| `actor_name_snapshot` | VARCHAR(150) | YES | - | Snapshot nama lengkap aktor saat aksi terjadi. |
| `actor_email_snapshot` | VARCHAR(255) | YES | - | Snapshot alamat email aktor saat aksi terjadi. |
| `actor_role_snapshot` | VARCHAR(50) | YES | - | Snapshot nama peran aktor saat aksi terjadi. |
| `action` | VARCHAR(50) | NO | INDEX (`idx_activity_logs_action_created`) | Jenis aksi: `'DOCUMENT_UPLOADED'`, `'DOCUMENT_DELETED'`, `'DOCUMENT_RESTORED'`, `'DOCUMENT_PHOTOS_ADDED'`, dll. |
| `entity_type` | VARCHAR(50) | NO | INDEX (`idx_activity_logs_entity`) | Tipe entitas yang dimutasi (misal: `'document'`, `'user'`). |
| `entity_id` | INT(11) | YES | INDEX (`idx_activity_logs_entity`) | Primary key entitas terkait. |
| `description` | VARCHAR(255) | NO | - | Deskripsi ringkas tindakan yang dilakukan. |
| `metadata` | JSON | YES | - | Objek JSON rincian perubahan (nama berkas, jumlah foto, dll.). |
| `ip_address` | VARCHAR(45) | YES | - | Alamat IP pengguna pemanggil API. |
| `user_agent` | VARCHAR(255) | YES | - | Peramban/agen pemanggil API. |
| `created_at` | TIMESTAMP | NO | INDEX (`idx_activity_logs_created_at`) | Waktu kejadian aktivitas (`DEFAULT CURRENT_TIMESTAMP`). |

### 3.10 Tabel `weekly_meetings`, `meeting_photos`, `meeting_documents`
Menyimpan catatan rapat mingguan yayasan pada modul Whats Up Madani:
- **`weekly_meetings`:** `meeting_id` (`INT AUTO_INCREMENT`, PK), `user_id` (`INT NOT NULL`, FK $\rightarrow$ `users.user_id` `ON DELETE RESTRICT`), `meeting_date` (`DATE NOT NULL`), `agenda` (`TEXT NULL`), `summary` (`TEXT NULL`), `created_at` (`TIMESTAMP`), `updated_at` (`TIMESTAMP`).
- **`meeting_photos`:** `photo_id` (`INT AUTO_INCREMENT`, PK), `meeting_id` (`INT NOT NULL`, FK $\rightarrow$ `weekly_meetings.meeting_id` `ON DELETE CASCADE`), `file_path` (`VARCHAR(500) NOT NULL`).
- **`meeting_documents`:** `document_id` (`INT AUTO_INCREMENT`, PK), `meeting_id` (`INT NOT NULL`, UNIQUE `uq_meetingdocument_meeting`, FK $\rightarrow$ `weekly_meetings.meeting_id` `ON DELETE CASCADE`), `user_id` (`INT NOT NULL`, FK $\rightarrow$ `users.user_id` `ON DELETE RESTRICT`), `file_name` (`VARCHAR(255) NOT NULL`), `file_path` (`VARCHAR(500) NOT NULL`), `file_type` (`VARCHAR(100) NOT NULL`), `file_size` (`INT UNSIGNED NOT NULL`), `created_at` (`TIMESTAMP`), `updated_at` (`TIMESTAMP`).

### 3.11 Tabel `contact_persons`
Menyimpan direktori kontak narahubung eksternal yayasan (12 kolom).
| Kolom | Tipe Data | Nullable | Key | Keterangan |
|---|---|---|---|---|
| `contact_id` | INT AUTO_INCREMENT | NO | PK | ID unik kontak. |
| `user_id` | INT | NO | FK (`fk_contactperson_mengelola_user`) | Pembuat/pengelola kontak (`users.user_id`, `ON DELETE RESTRICT`). |
| `name` | VARCHAR(255) | NO | - | Nama lengkap narahubung. |
| `organization` | VARCHAR(255) | YES | - | Nama institusi/lembaga kerja sama. |
| `position` | VARCHAR(255) | YES | - | Jabatan narahubung di lembaganya. |
| `category` | VARCHAR(30) | YES | - | Kategori peran kontak. |
| `classification` | VARCHAR(30) | YES | - | Klasifikasi lembaga (Pemerintah, NGO, Donor, Akademisi, Media, dll.). |
| `email` | VARCHAR(255) | YES | - | Alamat email narahubung. |
| `country` | CHAR(2) | YES | - | Kode negara ISO 2-huruf (misal: `'ID'`). |
| `phone` | VARCHAR(16) | YES | - | Nomor telepon/WhatsApp narahubung. |
| `created_at` | TIMESTAMP | NO | - | Waktu pencatatan kontak (UTC). |
| `updated_at` | TIMESTAMP | NO | - | Waktu pembaruan data kontak (UTC). |

---

## 4. Konvensi Penghapusan Aman (Soft Delete)

Sistem menerapkan standar *Soft Delete* pada tabel `documents`:
1. **Tidak Ada `DELETE FROM documents`:** Operasi penghapusan dokumen oleh pengguna hanya memperbarui kolom:
   ```sql
   UPDATE documents 
   SET deleted_at = UTC_TIMESTAMP(), deleted_by = ? 
   WHERE document_id = ?;
   ```
2. **Kueri Katalog Standar:** Semua repositori katalog publik wajib menyertakan filter:
   ```sql
   WHERE d.deleted_at IS NULL
   ```
3. **Kueri Tempat Sampah (Trash):**
   ```sql
   SELECT * FROM documents WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC;
   ```
4. **Pemulihan Dokumen (Restore):**
   ```sql
   UPDATE documents SET deleted_at = NULL, deleted_by = NULL WHERE document_id = ?;
   ```

---

## 5. Tata Kelola Skrip Migrasi (`backend/migrations/`)

File [schema.sql](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/schema.sql) telah dikonsolidasikan untuk memuat seluruh 16 tabel dalam kondisi struktur akhir terbaru untuk instalasi database baru (*fresh install*), diikuti dengan eksekusi satu kali [seed.sql](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/seed.sql). Untuk lingkungan database yang sudah berjalan sebelumnya (*existing database upgrade*), riwayat perubahan struktur disimpan secara idempoten dalam folder `backend/migrations/` dengan urutan kronologis:

1. `20261024_001_alter_contact_persons_v2.sql` — Perluasan `phone VARCHAR(16)` serta penambahan kolom `category`, `classification`, dan `country` pada tabel `contact_persons`.
2. `20261029_001_tahap1_roles_and_session_activity.sql` — Penambahan constraint `uq_roles_role_name`, role `Super Admin` (`role_id = 3`), kolom `sessions.last_activity_at`, dan indeks `idx_sessions_token_hash`.
3. `20261031_001_add_soft_delete_to_documents.sql` — Penambahan kolom `deleted_at`, `deleted_by`, foreign key `fk_documents_deleted_by`, dan indeks `idx_documents_deleted_at` pada tabel `documents`.
4. `20261101_001_create_activity_logs.sql` — Pembuatan tabel jejak audit `activity_logs` (13 kolom, FK `fk_activity_logs_user`, dan 4 indeks).
5. `20261101_002_add_google_drive_source_to_documents.sql` — Penambahan kolom `source_type` (`ENUM('file', 'google_drive')`), `external_url`, relaksasi `NULL` pada `file_path`, `file_name`, `file_type`, `file_size`, serta indeks `idx_documents_source_type` pada tabel `documents`.
6. `20261102_001_create_document_photos.sql` — Pembuatan tabel lampiran multi-foto `document_photos` (7 kolom, FK `fk_documentphoto_document`, dan indeks `idx_documentphotos_document_id`).

