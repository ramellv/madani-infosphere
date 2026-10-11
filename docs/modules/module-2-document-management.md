# Modul 2 — Spesifikasi Teknis: Manajemen dan Unggah Dokumen (Halaman Program)

> **Versi:** 1.0 (Final Spesifikasi)
> **Status:** Siap Implementasi
> **Target Rute Frontend:** `/program`
> **Target Rute API Backend:** `/api/documents`, `/api/sections`, `/api/categories`, `/api/tags`
> **Prasyarat:** Modul 0 (Fondasi) & Modul 1 (Autentikasi & Guard)
> **Sumber Kebenaran:** `schema.sql`, `seed.sql`, `docs/keputusan-teknis.md`, `docs/prd-v0.2.md`

---

## 1. Tujuan, Batasan, dan Ruang Lingkup

### 1.1 Tujuan
1. Menyediakan antarmuka katalog dokumen program tematik pada Yayasan Madani Berkelanjutan.
2. Memfasilitasi pengunggahan berkas dokumen fisik dan pencatatan metadata lengkap secara aman.
3. Menegakkan kontrol akses berbasis role dan kewenangan divisi/section secara ketat di tingkat backend.
4. Menghubungkan dokumen dengan master kategori dan relasi many-to-many terhadap master tag yang sudah tersedia di database.
5. Menyediakan fitur detail, download aman, pembaruan metadata (edit), dan penghapusan dokumen (khusus Admin).
6. Menyiapkan status awal pengindeksan (`index_status`) sebagai landasan integrasi search service Modul 3.

### 1.2 Rekonsiliasi Roadmap (Modul 2 vs Modul 6)
- **Keputusan:** Fitur **Edit Metadata Dokumen** dan **Hapus Dokumen (Admin)** resmi dimasukkan ke dalam ruang lingkup **Modul 2**.
- **Dampak Roadmap:** Modul 6 (*Edit dokumen milik sendiri*) diserap (*merged*) ke dalam Modul 2 untuk menyelesaikan siklus hidup dokumen (*document lifecycle*) Program secara tuntas dalam satu vertical slice, mencegah pengerjaan ulang komponen UI dan routing di kemudian hari.

### 1.3 Batasan Ketat
- **Khusus Modul Program:** Seluruh data dokumen yang diproses dan ditampilkan pada modul ini memiliki nilai kolom `module = 'program'`. Section untuk SOP dan Knowledge Center diimplementasikan pada Modul 4.
- **Pencarian Katalog Metadata:** Pencarian dokumen pada katalog Modul 2 murni berbasis query SQL metadata (`title LIKE ?`), bukan pencarian isi berkas.
- **Tanpa Ekstraksi Konten:** Modul 2 tidak memanggil library ekstraksi teks (PyMuPDF, python-docx), PySastrawi, atau FastAPI. Berkas hanya divalidasi, disimpan ke filesystem, dan ditandai status awalnya.
- **Master Tag Read-Only:** Tidak ada pembuatan tag baru secara ad-hoc saat upload. Form upload hanya menampilkan pilihan tag yang sudah ada di tabel `tags`. Jika tabel `tags` kosong (seperti pada data seed saat ini), form upload tetap dapat berjalan lancar karena tag bersifat opsional.
- **Tanpa Auto-Admin Berdasarkan Divisi:** Setiap pengguna hanya memiliki satu role aktif (`users.role_id`). Divisi *Knowledge Management* atau divisi apa pun tidak otomatis mendapatkan hak Admin tanpa `role_id = 1`.

---

## 2. Matriks Hak Akses dan Kewenangan (Role, Divisi, dan Section)

Hak akses ditegakkan secara mutlak di sisi backend (API middleware dan service layer), bukan hanya dengan menyembunyikan elemen pada antarmuka pengguna (*defense-in-depth*).

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                              MATRIKS HAK AKSES MODUL 2                                 │
├───────────────────────┬────────────────────────────┬───────────────────────────────────┤
│ Fitur / Endpoint      │ Admin (`role_id = 1`)      │ Staff (`role_id = 2`)             │
├───────────────────────┼────────────────────────────┼───────────────────────────────────┤
│ Lihat Katalog Program │ Boleh (Semua 4 program)    │ Boleh (Semua 4 program)           │
│ (`GET /api/documents`)│ Transparansi lintas divisi │ Transparansi lintas divisi        │
├───────────────────────┼────────────────────────────┼───────────────────────────────────┤
│ Detail Dokumen        │ Boleh (Semua dokumen)      │ Boleh (Semua dokumen)             │
│ (`GET /documents/:id`)│                            │                                   │
├───────────────────────┼────────────────────────────┼───────────────────────────────────┤
│ Unduh Berkas          │ Boleh (Semua dokumen)      │ Boleh (Semua dokumen)             │
│ (`GET /download`)     │                            │                                   │
├───────────────────────┼────────────────────────────┼───────────────────────────────────┤
│ Unggah Dokumen        │ Boleh ke semua 4 program   │ HANYA ke section divisi miliknya: │
│ (`POST /documents`)   │ (`section_id: 1, 2, 3, 4`) │ `requested_section_id ===`        │
│                       │                            │ `user.division.section_id`        │
├───────────────────────┼────────────────────────────┼───────────────────────────────────┤
│ Edit Metadata         │ Boleh mengedit semua       │ HANYA jika:                       │
│ (`PATCH /documents/:id│ dokumen program            │ 1. `document.user_id === user.id` │
│                       │                            │ 2. `document.section_id ===`      │
│                       │                            │    `user.division.section_id`     │
├───────────────────────┼────────────────────────────┼───────────────────────────────────┤
│ Hapus Dokumen         │ Boleh menghapus semua      │ DILARANG MUTLAK                   │
│ (`DELETE /documents/:i│ dokumen program            │ (HTTP 403 Forbidden)              │
└───────────────────────┴────────────────────────────┴───────────────────────────────────┘
```

### Logika Verifikasi Divisi Backend untuk Staff:
1. Saat Staff melakukan request `POST /api/documents`:
   - Backend membaca identitas pengguna dari JWT (`req.user.user_id`).
   - Query DB mengambil `divisions.section_id` milik pengguna:
     ```sql
     SELECT d.section_id, d.division_name
     FROM users u
     JOIN divisions d ON u.division_id = d.division_id
     WHERE u.user_id = ?
     ```
   - Jika `d.section_id IS NULL` (pengguna divisi non-program, mis. Keuangan/HR): Tolak dengan **403 FORBIDDEN** (*"Divisi Anda tidak memiliki kewenangan mengunggah dokumen pada modul Program."*).
   - Jika `requested_section_id !== d.section_id`: Tolak dengan **403 FORBIDDEN** (*"Anda hanya memiliki kewenangan mengunggah dokumen pada program divisi Anda."*).
2. Saat Staff melakukan request `PATCH /api/documents/:id`:
   - Dokumen dicari berdasarkan ID. Jika tidak ada $\rightarrow$ **404 NOT_FOUND**.
   - Periksa kepemilikan: `document.user_id === req.user.user_id`. Jika bukan $\rightarrow$ **403 FORBIDDEN** (*"Anda hanya dapat mengedit dokumen milik Anda sendiri."*).
   - Periksa kewenangan divisi: `document.section_id === d.section_id`. Jika dokumen berada di section lain $\rightarrow$ **403 FORBIDDEN** (*"Anda tidak memiliki kewenangan mengedit dokumen di luar program divisi Anda."*).

---

## 3. Strategi Berkas, Validasi, dan Keamanan Filesystem

### 3.1 Validasi Berkas Dua Lapis (MIME & Ekstensi)
Validasi Multer bertindak sebagai garis pertahanan pertama sebelum data ditulis secara permanen:
1. **Batas Ukuran:** Dibatasi oleh `limits: { fileSize: env.upload.maxMb * 1024 * 1024 }` (default 25 MB). Jika terlampaui, Multer melempar error `LIMIT_FILE_SIZE` yang ditangkap dan diterjemahkan menjadi respons ramah pengguna `400 VALIDATION_ERROR` (*"Ukuran berkas melebihi batas maksimum 25 MB."*).
2. **Validasi Kombinasi Ekstensi dan MIME:**

| Format Berkas | Ekstensi Diterima | MIME Type yang Divalidasi | Initial `index_status` |
|---|---|---|---|
| PDF | `.pdf` | `application/pdf` | `'pending'` |
| Word | `.docx` | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` | `'pending'` |
| CSV | `.csv` | `text/csv`, `application/csv`, `text/plain` | `'pending'` |
| Excel | `.xlsx` | `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` | `'no_text'` |
| PowerPoint | `.pptx` | `application/vnd.openxmlformats-officedocument.presentationml.presentation` | `'no_text'` |

*Seluruh berkas berbahaya atau executable (`.exe`, `.bat`, `.sh`, `.php`, `.js`, `.py`, `.html`, `.svg`) ditolak seketika dengan `400 VALIDATION_ERROR`.*

### 3.2 Penamaan dan Penyimpanan Fisik di Server
- **Struktur Direktori:** `backend/uploads/documents/YYYY/` (dibuat secara rekursif via `fs.promises.mkdir` jika belum ada).
- **Penamaan di Disk:** Nama acak aman berbasis **UUID v4** + ekstensi berkas sanitasi (contoh: `f47ac10b-58cc-4372-a567-0e02b2c3d479.pdf`). Mengeliminasi risiko *directory traversal*, benturan nama (*file collision*), dan eksekusi file berbahaya.
- **Nama Asli Dokumen:** Nama asli dari perangkat pengguna disanitasi dari karakter `..`, `/`, `\` dan disimpan di kolom database `documents.file_name` untuk kebutuhan tampilan dan download.

### 3.3 Penanganan Transaksi Non-Atomik dan Berkas Yatim (*Orphan Files*)
> **Pernyataan Arsitektur Penting:** Sistem berkas lokal (*filesystem*) dan MariaDB adalah dua subsistem independen. Tidak ada jaminan transaksi atomik bawaan antara keduanya. Oleh karena itu, diterapkan strategi penanganan kegagalan terstruktur:

1. **Alur Upload Gagal (Rollback DB + File Cleanup):**
   - Multer menulis berkas fisik ke disk.
   - Server memulai transaksi database (`conn.beginTransaction()`).
   - Jika query database gagal (validasi schema, disk full, atau foreign key gagal):
     - `await conn.rollback()`.
     - `conn.release()`.
     - Panggil `fs.promises.unlink(savedFilePath)` untuk menghapus berkas fisik.
     - *Jika `unlink` gagal (misal file dikunci oleh sistem):* Catat log terstruktur:
       `[CLEANUP_FAILED][ORPHAN_FILE] Path: ${savedFilePath}, Error: ${err.message}`. Log ini memuat penanda eksplisit `ORPHAN_FILE` sehingga dapat dilacak atau dibersihkan via skrip pemeliharaan berkala tanpa menyebabkan server *crash*.
   - Jika query database sukses:
     - `await conn.commit()`.
     - `conn.release()`.
2. **Alur Hapus Dokumen Gagal:**
   - Server memulai transaksi database $\rightarrow$ Hapus relasi di `document_tags` $\rightarrow$ Hapus baris di `documents` $\rightarrow$ `await conn.commit()`.
   - Setelah database terhapus bersih, server mencoba menghapus berkas fisik via `fs.promises.unlink(filePath)`.
   - *Jika berkas fisik gagal dihapus atau tidak ditemukan di disk:* Catat peringatan `[FILE_DELETE_FAILED] Path: ${filePath}`, namun operasi API tetap mengembalikan respons **200 OK** karena integritas data aplikasi (database) sudah bersih dan pengguna tidak lagi dapat mengakses dokumen tersebut.
3. **Download Aman:**
   - Server memvalidasi path relatif dengan `path.resolve(UPLOAD_DIR, document.file_path)` dan memverifikasi bahwa hasilnya tetap berada di dalam direktori `UPLOAD_DIR` (mencegah *directory traversal*).
   - Memeriksa keberadaan berkas fisik via `fs.promises.access`. Jika berkas fisik tidak ada di disk $\rightarrow$ **404 NOT_FOUND** (*"Berkas fisik tidak ditemukan di server."*).
   - Mengatur header respons:
     - `Content-Disposition: attachment; filename="<sanitized_file_name>"; filename*=UTF-8''<url_encoded_file_name>`
     - `Content-Type: <file_type>`
     - `Content-Length: <file_size>`

---

## 4. Penyesuaian Klien Frontend (`frontend/lib/api-client.ts`)

Fungsi pembungkus `apiRequest` dimodifikasi agar secara fleksibel mendukung `FormData` multipart tanpa merusak request JSON:

```typescript
// frontend/lib/api-client.ts
const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

const headers: Record<string, string> = {
  // Hanya pasang Content-Type: application/json jika payload BUKAN FormData
  ...(isFormData ? {} : { "Content-Type": "application/json" }),
  ...(options.headers as Record<string, string>),
};
```
*Dengan logika ini, saat `options.body` berupa `FormData`, header `Content-Type` tidak disetel manual, sehingga browser secara otomatis menyertakan `Content-Type: multipart/form-data; boundary=----WebKitFormBoundary...` yang valid untuk Multer.*

---

## 5. Kontrak Endpoint API

### 5.1 Endpoint Master Data (Mendukung Form & Filter)

#### `GET /api/sections?module=program`
- **Autentikasi:** Wajib (Admin & Staff)
- **Respons (200 OK):**
```json
{
  "data": [
    { "section_id": 1, "section_name": "Hutan dan Iklim", "module": "program" },
    { "section_id": 2, "section_name": "Komoditas Berkelanjutan", "module": "program" },
    { "section_id": 3, "section_name": "Pembangunan Hijau", "module": "program" },
    { "section_id": 4, "section_name": "Bio Energi", "module": "program" }
  ]
}
```

#### `GET /api/categories`
- **Autentikasi:** Wajib (Admin & Staff)
- **Respons (200 OK):**
```json
{
  "data": [
    { "category_id": 1, "category_name": "Workplan" },
    { "category_id": 2, "category_name": "Proposal" },
    { "category_id": 3, "category_name": "Report" },
    { "category_id": 4, "category_name": "Publikasi" }
  ]
}
```

#### `GET /api/tags`
- **Autentikasi:** Wajib (Admin & Staff)
- **Respons (200 OK):**
```json
{
  "data": [
    { "tag_id": 1, "tag_name": "Kebijakan" },
    { "tag_id": 2, "tag_name": "Sawit" }
  ]
}
```
*(Jika database belum memiliki tag, mengembalikan `{"data": []}`).*

---

### 5.2 Endpoint Inti Dokumen

#### `GET /api/documents`
Mengambil katalog dokumen program dengan filter dan paginasi.
- **Autentikasi:** Wajib (Admin & Staff)
- **Query Parameters:**
  - `module`: default `'program'` (hanya dokumen program)
  - `section_id`: integer (opsional, filter section spesifik 1–4)
  - `category_id`: integer (opsional, filter kategori)
  - `year`: integer 4 digit (opsional, filter tahun)
  - `search`: string (opsional, filter judul `title LIKE ?`)
  - `page`: integer $\ge 1$ (default: 1)
  - `limit`: integer antara 1 sampai **50** (default: 10, batas maksimum: 50)
- **Respons Sukses (200 OK):**
```json
{
  "data": {
    "items": [
      {
        "document_id": 1,
        "title": "Rencana Kerja Advokasi Iklim 2026",
        "description": "Panduan implementasi kerja advokasi kebijakan iklim.",
        "file_name": "Workplan_Iklim_2026.pdf",
        "file_type": "application/pdf",
        "file_size": 2451230,
        "year": 2026,
        "references_link": "https://example.com/ref",
        "index_status": "pending",
        "created_at": "2026-10-10T08:00:00.000Z",
        "section": {
          "section_id": 1,
          "section_name": "Hutan dan Iklim"
        },
        "category": {
          "category_id": 1,
          "category_name": "Workplan"
        },
        "uploader": {
          "user_id": 1,
          "full_name": "Admin Madani",
          "division_name": "Knowledge Management"
        },
        "tags": [
          { "tag_id": 1, "tag_name": "Kebijakan" }
        ]
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 10,
      "total_items": 1,
      "total_pages": 1
    }
  }
}
```

#### `POST /api/documents`
Mengunggah berkas dokumen baru beserta metadata.
- **Autentikasi:** Wajib (Admin & Staff)
- **Content-Type:** `multipart/form-data`
- **Form Data Fields:**
  - `file`: binary berkas (wajib, max 25 MB)
  - `title`: string (wajib, min 3, max 255 karakter)
  - `section_id`: integer (wajib, harus valid, ber-module 'program', dan sesuai kewenangan divisi jika Staff)
  - `category_id`: integer (wajib, FK `categories`)
  - `year`: integer (wajib, 1901–2155)
  - `description`: string (opsional, max 2000 karakter)
  - `references_link`: string (opsional, URL valid, max 255 karakter)
  - `tag_ids`: array of integer atau string JSON array (opsional, contoh `[1, 2]`)
- **Validasi Master Data & Tag:**
  - `section_id`: Diperiksa ke tabel `sections`. Jika tidak ditemukan atau `module !== 'program'` $\rightarrow$ **400 VALIDATION_ERROR** (*"Section program tidak valid."*).
  - `category_id`: Diperiksa ke tabel `categories`. Jika tidak ditemukan $\rightarrow$ **400 VALIDATION_ERROR** (*"Kategori dokumen tidak valid."*).
  - `tag_ids`: Setiap ID yang dikirim diperiksa ke tabel `tags`. Jika terdapat ID yang tidak ada di database $\rightarrow$ **400 VALIDATION_ERROR** dengan detail *`{"field": "tag_ids", "message": "Tag dengan ID <id> tidak ditemukan di sistem."}`*.
- **Otorisasi Divisi:**
  - Jika Staff: Periksa apakah `section_id === user.division.section_id`. Jika tidak sama $\rightarrow$ **403 FORBIDDEN** (*"Anda hanya memiliki kewenangan mengunggah dokumen pada program divisi Anda."*).
- **Penetapan `index_status`:**
  - Ekstensi `.xlsx` atau `.pptx` $\rightarrow$ `'no_text'`
  - Ekstensi `.pdf`, `.docx`, atau `.csv` $\rightarrow$ `'pending'`
- **Respons Sukses (201 Created):**
```json
{
  "data": {
    "document_id": 1,
    "title": "Rencana Kerja Advokasi Iklim 2026",
    "file_name": "Workplan_Iklim_2026.pdf",
    "file_size": 2451230,
    "index_status": "pending",
    "created_at": "2026-10-10T08:00:00.000Z"
  }
}
```

#### `GET /api/documents/:id`
Mendapatkan detail metadata lengkap dokumen.
- **Autentikasi:** Wajib (Admin & Staff)
- **Respons Sukses (200 OK):** Objek dokumen lengkap beserta `section`, `category`, `uploader`, dan `tags`.
- **Error:** `404 NOT_FOUND` jika dokumen tidak ditemukan atau bukan milik modul program.

#### `GET /api/documents/:id/download`
Mengunduh berkas fisik dokumen.
- **Autentikasi:** Wajib (Admin & Staff)
- **Headers:** `Content-Disposition`, `Content-Type`, `Content-Length`.
- **Error:** `404 NOT_FOUND` jika data di DB tidak ada atau berkas fisik hilang di disk.

#### `PATCH /api/documents/:id`
Memperbarui metadata dokumen yang sudah ada.
- **Autentikasi:** Wajib (Admin & Staff)
- **Field yang Boleh Diperbarui:**
  - `title`: string (opsional, min 3, max 255)
  - `description`: string / null (opsional, max 2000)
  - `category_id`: integer (opsional, harus valid FK categories)
  - `year`: integer (opsional, 1901–2155)
  - `references_link`: string / null (opsional, valid URL, max 255)
  - `tag_ids`: array of integer (opsional, validasi seluruh tag ID)
- **Field yang DILARANG Diubah:**
  - `file` / `file_path` / `file_name` / `file_size` / `file_type`: Berkas fisik tidak diganti melalui endpoint ini.
  - `section_id` / `module`: Dokumen tidak dapat dipindahkan antar program atau modul.
  - `index_status`: Status indeks tidak dapat dimanipulasi manual.
- **Otorisasi:**
  - Admin: Boleh mengedit semua dokumen program.
  - Staff: Hanya boleh jika `documents.user_id === req.user.user_id` DAN `documents.section_id === user.division.section_id`. Jika tidak $\rightarrow$ **403 FORBIDDEN**.
- **Respons Sukses (200 OK):**
```json
{
  "data": {
    "document_id": 1,
    "updated": true,
    "message": "Metadata dokumen berhasil diperbarui."
  }
}
```

#### `DELETE /api/documents/:id`
Menghapus dokumen dan berkas fisik secara permanen.
- **Autentikasi:** Wajib.
- **Otorisasi:** Hanya Admin (`requireRole(ROLE_ID.ADMIN)`). Staff $\rightarrow$ **403 FORBIDDEN**.
- **Respons Sukses (200 OK):**
```json
{
  "data": {
    "document_id": 1,
    "message": "Dokumen berhasil dihapus."
  }
}
```

---

## 6. Acceptance Criteria & Test Cases Modul 2

### 6.1 Acceptance Criteria
| ID | Kriteria Penerimaan |
|---|---|
| AC-2.1 | Halaman `/program` menampilkan 4 tab program dan memuat daftar dokumen dari database sesuai tab yang aktif. |
| AC-2.2 | Kotak pencarian judul menyaring daftar dokumen dengan query SQL `title LIKE ?`. |
| AC-2.3 | Modal upload memuat data pilihan Section Program, Kategori, dan Tag dari database master data. Form tetap dapat disimpan meskipun master tag kosong. |
| AC-2.4 | Form upload menolak berkas dengan ukuran > 25 MB dengan pesan error validasi `400 VALIDATION_ERROR`. |
| AC-2.5 | Form upload menolak berkas selain PDF, DOCX, CSV, XLSX, dan PPTX dengan pesan error validasi `400 VALIDATION_ERROR`. |
| AC-2.6 | Berkas berhasil diunggah tersimpan di `backend/uploads/documents/YYYY/` dengan nama acak UUID, dan metadata tercatat lengkap di tabel `documents`. |
| AC-2.7 | Berkas PDF, DOCX, dan CSV otomatis mendapatkan nilai `index_status = 'pending'`. |
| AC-2.8 | Berkas XLSX dan PPTX otomatis mendapatkan nilai `index_status = 'no_text'`. |
| AC-2.9 | Jika terjadi error database saat upload, berkas fisik yang sempat tersimpan otomatis dihapus dari disk, dan log peringatan dicatat jika penghapusan gagal. |
| AC-2.10 | Staff ditolak dengan HTTP 403 jika mencoba mengunggah dokumen ke section di luar kewenangan divisinya. |
| AC-2.11 | Tombol unduh menyajikan berkas dengan nama asli (`file_name`) dan tipe MIME yang tepat. |
| AC-2.12 | Staff dapat mengedit metadata dokumen miliknya sendiri pada program divisinya; Staff ditolak (HTTP 403) jika mencoba mengedit dokumen milik staf lain atau program lain. |
| AC-2.13 | Admin dapat mengedit metadata seluruh dokumen program dan dapat menghapus dokumen mana pun. Staff ditolak (HTTP 403) jika memanggil endpoint hapus. |
| AC-2.14 | Menghapus dokumen menghapus relasi di `document_tags`, baris di `documents`, dan berkas fisik dari filesystem. |
| AC-2.15 | Request `GET /api/documents` dengan `limit > 50` secara otomatis dibatasi maksimal 50 item. |
| AC-2.16 | Request dengan `tag_ids` yang tidak valid/tidak ada di database ditolak dengan HTTP 400 `VALIDATION_ERROR`. |

### 6.2 Test Cases Black Box
| ID | Skenario | Langkah Pengujian | Hasil yang Diharapkan |
|---|---|---|---|
| TC-DOC-01 | Upload PDF valid oleh Staff Divisi Terkait | Login Staff Hutan Iklim $\rightarrow$ Upload PDF ke section Hutan Iklim $\rightarrow$ Submit | Sukses 201, `index_status: 'pending'`, berkas tersimpan di disk, muncul di tabel |
| TC-DOC-02 | Upload XLSX valid | Upload file Excel $\rightarrow$ Submit | Sukses 201, `index_status: 'no_text'` |
| TC-DOC-03 | Staff upload ke section di luar divisi | Login Staff Hutan Iklim $\rightarrow$ Coba kirim POST ke section Komoditas Berkelanjutan | Ditolak HTTP 403 FORBIDDEN |
| TC-DOC-04 | Upload file terlarang (.exe/.php) | Pilih file `script.php` $\rightarrow$ Submit | Ditolak HTTP 400 VALIDATION_ERROR, berkas tidak disimpan di disk |
| TC-DOC-05 | Upload file > 25 MB | Pilih file 26 MB $\rightarrow$ Submit | Ditolak HTTP 400 VALIDATION_ERROR, pesan batas 25 MB tampil |
| TC-DOC-06 | Upload dengan tag_id tidak valid | Kirim POST dengan `tag_ids: [9999]` yang tidak ada di DB | Ditolak HTTP 400 VALIDATION_ERROR |
| TC-DOC-07 | Unduh berkas dokumen | Klik tombol Unduh pada baris dokumen | Berkas terunduh dengan nama asli file |
| TC-DOC-08 | Filter tab program | Klik tab "Pembangunan Hijau" | Hanya dokumen dari section tersebut yang tampil |
| TC-DOC-09 | Pencarian judul dokumen | Masukkan kata kunci pencarian di kotak cari | Daftar dokumen terfilter secara reaktif sesuai judul |
| TC-DOC-10 | Staff edit dokumen orang lain | Login Staff A $\rightarrow$ Kirim PATCH pada dokumen Staff B | Ditolak HTTP 403 FORBIDDEN |
| TC-DOC-11 | Staff edit dokumen sendiri | Login Staff A $\rightarrow$ Kirim PATCH pada dokumen sendiri di program divisinya | Sukses 200, metadata terbarui di database |
| TC-DOC-12 | Admin hapus dokumen | Login Admin $\rightarrow$ Konfirmasi hapus dokumen | Sukses 200, data DB terhapus, berkas fisik di disk terhapus |
| TC-DOC-13 | Staff coba hapus dokumen | Login Staff $\rightarrow$ Panggil DELETE `/api/documents/:id` | Ditolak HTTP 403 FORBIDDEN |
| TC-DOC-14 | Paginasi melebihi batas | Panggil `GET /api/documents?limit=100` | Server membatasi dan mengembalikan maksimal 50 dokumen |
