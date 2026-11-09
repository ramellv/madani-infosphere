# Keputusan Teknis — Madani Infosphere

> Ringkasan keputusan yang diambil selama sesi perancangan, sebagai pelengkap `docs/prd-v0.1.md` dan `docs/schema.sql`. Dokumen ini menjelaskan KENAPA skema terlihat seperti sekarang.

## Perjalanan desain data model

1. **Program → Section.** Entitas `Program` lama digeneralisasi jadi `Section` (section_id, section_name, description, module). Alasan: struktur Program, 3 section Knowledge Center, dan 3 section SOP identik secara atribut — semuanya "container" dokumen per modul. Satu tabel `sections` menaungi ketiganya, dibedakan kolom `module` (enum: program/knowledge_center/sop).

2. **Category tetap terpisah dari Section — jangan digabung lagi.** `categories` adalah tipe/jenis dokumen lintas modul (Workplan, Proposal, Report, dst), independen dari container-nya. Sempat ada usulan menambah kolom `module` ke `categories`, tapi itu keliru dan sudah dibatalkan — `categories` TIDAK boleh punya kolom `module`.

3. **Division terhubung ke Section (bukan ke Program secara langsung).** `divisions.section_id` nullable — divisi yang menangani satu program spesifik (mis. "Tim Hutan dan Iklim") diisi, divisi non-program (HR, Knowledge Management, Direksi) dibiarkan NULL. Relasi: `Division` → `Menangani` → `Section`.

4. **Tag via junction table, bukan FK langsung.** `document_tags` (document_id + tag_id) menggantikan kolom `tag_id` langsung di `documents`, karena relasinya many-to-many murni.

5. **Arah FK yang sempat terbalik di PowerDesigner (sudah diperbaiki):** Document↔Category, Document↔Section, Document↔DocumentIndex, User↔ContactPerson. Akar masalahnya konsisten: kardinalitas kedua sisi relasi tertukar di CDM. Aturan yang dipakai untuk mengecek: kardinalitas yang ditulis di DEKAT suatu entitas menjelaskan "berapa banyak instance entitas SEBERANGNYA yang bisa muncul", bukan entitas itu sendiri.

6. **File storage terpisah dari MySQL.** `documents.file_path` cuma menyimpan lokasi relatif file di filesystem server (`backend/uploads/`), bukan isi file (BLOB). MySQL menyimpan metadata saja: `file_name` (nama asli), `file_type` (MIME), `file_size` (bytes), `index_status`.

7. **Sessions: hybrid JWT.** Access token JWT berumur singkat, TIDAK disimpan di DB. Refresh token di-hash dan disimpan di tabel `sessions` (session_id, user_id, token_hash, created_at, expires_at, user_agent). Logout = hapus baris `sessions` terkait. Ini dipilih supaya tetap ringan sekaligus konsisten dengan activity diagram skripsi yang menyebut "menghapus sesi di Database" saat logout.
   > **[DIUBAH / SUPERSEDED PADA TAHAP D2]:**
   > Untuk menegakkan persyaratan keamanan *Idle Session Timeout 30 Menit*, arsitektur disempurnakan menjadi dual-cookie (`access_token` 15 menit & `refresh_token` 7 hari). Backend menjalankan validasi sesi ke MariaDB (`authenticate` middleware) untuk memeriksa bahwa selisih waktu `last_activity_at` tidak melampaui 30 menit. Saat pengguna aktif, frontend melakukan *single-flight silent refresh* otomatis di latar belakang tanpa rotasi refresh token.

## Keputusan bisnis/produk

- **Tag opsional** saat upload (bukan wajib).
- **xlsx dan pptx**: isi teks TIDAK diindeks untuk pencarian konten — hanya bisa ditemukan lewat metadata (judul, kategori, tag). Hanya pdf, docx, csv yang diekstrak teksnya untuk TF-IDF.
- **Dua mode pencarian**: per-modul (dalam halaman Program/KC/SOP, filter `module` otomatis) dan global (dari beranda/Dashboard, lintas semua modul).
- **OCR tidak dikerjakan** — PDF hasil scan (tanpa text layer) tetap tersimpan dengan `index_status = 'no_text'`, tetap bisa ditemukan lewat metadata saja.
- **Strategi performa pencarian**: skor TF-IDF dihitung SEKALI saat upload/indexing dan disimpan permanen di `document_index`. Saat user mencari, sistem HANYA memproses vektor kueri dan membandingkan ke index yang sudah ada — tidak menghitung ulang seluruh koleksi tiap pencarian.
- **Weekly Meeting bukan modul/halaman terpisah** — muncul sebagai widget "What's up Madani" di Dashboard saja (lihat PRD bagian 3.2).
  > **[DIUBAH / SUPERSEDED PADA TAHAP 6]:**
  > Dikembangkan menjadi halaman modul mandiri penuh (`/dashboard/whats-up-madani`) dengan notulensi, lampiran berkas, dokumentasi foto kegiatan, dan hak akses **Full CRUD** untuk seluruh Staf dan Admin.
- **Navigasi**: navbar atas dengan 4 menu (Dashboard, SOP & Guidelines, Program, Knowledge Center), sama untuk Admin dan Staff. Pembeda hak akses Admin ada di dropdown avatar profil: "Kelola Sistem" (Tag/Kategori/Role) dan "Kelola Contact Person" — keduanya tidak muncul untuk Staff.
  > **[DIUBAH / SUPERSEDED PADA BATCH 1 RBAC]:**
  > Modul Contact Person dibuka hak akses **Full CRUD** untuk seluruh Staf dan Admin, dapat diakses melalui tab di Knowledge Center maupun menu dropdown. Modul Kelola Sistem dikhususkan secara eksklusif untuk **Super Admin (Role 3)**.
- **Hak edit dokumen**: Staff hanya boleh edit dokumen miliknya sendiri (cek `documents.user_id` = pengguna login). Admin bisa edit semua. Hapus dokumen hanya Admin.
  > **[DIUBAH / SUPERSEDED PADA TAHAP 7 & 10]:**
  > Staf diperbolehkan menghapus secara aman (*soft delete*) dokumen miliknya sendiri. Dokumen yang terhapus masuk ke Tempat Sampah (*Trash*) dan hanya dapat dipulihkan (*restored*) oleh Super Admin.

## Status implementasi terkini (Pembaruan Pasca Tahap D2)

Seluruh modul dan penyempurnaan sistem telah selesai diimplementasikan dan diverifikasi secara komprehensif:
1. **Modul Fondasi & Autentikasi (Modul 0 - 1):** Backend health, error handling, CORS, RBAC (Staff, Admin, Super Admin), dan otorisasi fail-closed.
2. **Modul Bisnis (Modul 2 - 11):** SOP, Program Inisiatif, Knowledge Center, Whats Up Madani, Contact Person, Pengaturan Akun, Kelola Sistem, Trash & Restore, Multi-Photo Attachments, Google Docs viewer tersemat, dan Audit Trail.
3. **Penyempurnaan Antarmuka (Tahap C):** Konsistensi tata letak kontainer UI, modal detail dokumen dengan footer tersemat, dan dialog konfirmasi pemulihan trash.
4. **Dashboard Dokumen Terbaru (Tahap D1):** Widget 5 dokumen terbaru lintas modul dalam 30 hari terakhir dengan tombol aksi unduh langsung dan modal detail terintegrasi.
5. **Idle Session Timeout 30 Menit & Silent Refresh (Tahap D2):** Dual-cookie JWT, penanganan 401 UNAUTHENTICATED, eliminasi modal peringatan dan hitung mundur sesuai arahan UX, penyelesaian premature logout, dan sinkronisasi multi-tab via Web Locks API & BroadcastChannel. Status: **CLOSED**.

---

### Catatan Historis Desain Awal (Sebagai Arsip)

- `schema.sql` sudah dieksekusi sukses di MySQL lokal (13 tabel + seed data).
- Monorepo sudah di-scaffold: `/frontend` (Next.js + TypeScript + Tailwind), `/backend` (Express), `/search-service` (FastAPI venv).
- `backend` endpoint `/api/health-db` dan `search-service` endpoint `/health` sudah diverifikasi jalan.
- CDM/PDM final (PowerDesigner) dan mockup Login + Dashboard (Figma) tersimpan sebagai acuan desain.
- Standar token visual dan warna brand `#805534` terdokumentasi di `docs/uiux/design-system.md`.

## Belum diputuskan (lihat PRD bagian 8 untuk daftar resmi)

- Nama 3 section Knowledge Center dan 3 section SOP (masih placeholder di seed data)
- Target waktu respons pencarian pasti (default sementara: < 2 detik)
- Penyesuaian redaksi Batasan Masalah 1.5 di naskah skripsi (soal manajemen sesi)
- Penyesuaian narasi use case terkait edit dokumen (tidak ada di skenario use case asli)
