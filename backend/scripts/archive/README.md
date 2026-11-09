# Arsip Skrip Pengujian Legacy — Madani Infosphere

Direktori ini (`backend/scripts/archive/`) menyimpan skrip pengujian historis yang digunakan pada tahapan pengembangan terdahulu (seperti Milestone Phase 2 dan Modul 3B), namun sudah tidak relevan dengan kontrak arsitektur dan perilaku aplikasi saat ini.

> [!IMPORTANT]
> **Seluruh file di dalam direktori ini BUKAN bagian dari test suite aktif.**
> File-file ini tidak boleh dijalankan oleh test runner aktif (`backend/scripts/run-tests.js`, `npm test`, `npm run test:unit`, maupun `npm run test:db`) dan dipertahankan semata-mata untuk dokumentasi, audit, dan referensi historis skripsi.

---

## 1. Daftar dan Alasan Pengarsipan Skrip

Berikut adalah rincian 6 skrip pengujian yang diarsipkan beserta alasan teknis dan status penggantian cakupannya:

### 1. `test-contact-persons.js`
- **Tujuan Historis:** Verifikasi endpoint Direktori Contact Person pada Modul 3B (awal implementasi).
- **Alasan Pengarsipan:** Pada Modul 3B, modul Contact Person hanya bersifat *read-only* (daftar dan detail), sehingga Test 7 pada skrip ini secara eksplisit menguji bahwa request mutasi (`POST /api/contact-persons` dan `DELETE /api/contact-persons/1`) harus ditolak dengan status HTTP `404` atau `405` (*Not Implemented*). Pada arsitektur terkini, Contact Person telah mendukung **Full CRUD** untuk seluruh peran (`Staff`, `Admin`, `Super Admin`), sehingga assertion pada skrip ini bertentangan dengan fungsionalitas produksi dan berbahaya jika dieksekusi (dapat menghapus data kontak ID 1 pada database pengujian).
- **Status Penggantian:** **Tergantikan Penuh** oleh `backend/scripts/test-rbac-meetings-contacts.js` (pengujian Full CRUD, validasi data, dan isolasi kreator) serta `backend/scripts/test-modul-8.js` (validasi format nomor telepon E.164 dan pagination).

### 2. `test_phase_2_2b.js`
- **Tujuan Historis:** Verifikasi fungsionalitas inti Activity Log Repository & Service pada Milestone Phase 2.2B.
- **Alasan Pengarsipan:** Skrip ini memverifikasi kontrak lama yang mencakup 20 event aktivitas sistem dan 6 tipe entitas (`USER_CREATED`, `LOGIN_FAILED`, `PASSWORD_CHANGED`, `LOGOUT`, `CATEGORY_CREATED`, `DOCUMENT_SOFT_DELETED`, dll.). Pada arsitektur terkini, `activity-log.service.js` telah disederhanakan secara terfokus menjadi **5 event siklus hidup dokumen & foto** dengan `entity_type = 'document'`, sehingga aksi-aksi non-dokumen tersebut kini langsung ditolak `400 VALIDATION_ERROR`. Selain itu, skrip ini memiliki bug urutan inisialisasi environment yang berpotensi menyentuh database utama jika dieksekusi tanpa parameter koneksi.
- **Status Penggantian:** **Tergantikan Sebagian (Khusus Dokumen)** oleh `backend/test_phase_3b_photo_audit.js` dan `backend/test_phase_2_4b.js`. Pengujian untuk event otentikasi, pengguna, kategori, dan tag **tidak digantikan** karena fitur pencatatan event-event tersebut memang telah secara sengaja dihentikan pada kode produksi.

### 3. `test_phase_2_3b.js`
- **Tujuan Historis:** Verifikasi integrasi pencatatan Activity Log pada modul Dokumen pada Milestone Phase 2.3B.
- **Alasan Pengarsipan:** Skrip ini menguji event `DOCUMENT_UPDATED`, `DOCUMENT_SOFT_DELETED`, dan `DOCUMENT_DOWNLOADED`. Pada implementasi produksi saat ini, pembaruan metadata dan pengunduhan dokumen tidak lagi dicatat ke tabel `activity_logs`, dan aksi penghapusan dokumen mencatat event `DOCUMENT_DELETED` (bukan `DOCUMENT_SOFT_DELETED`). Skrip ini juga memiliki ketidakkonsistenan inisialisasi environment yang menulis file sementara ke direktori upload development `./uploads` alih-alih `./uploads_test`.
- **Status Penggantian:** **Tergantikan Penuh** untuk siklus hidup dokumen aktif (`DOCUMENT_UPLOADED`, `DOCUMENT_DELETED`, `DOCUMENT_RESTORED`) oleh `backend/test_phase_3b_photo_audit.js`.

### 4. `test_phase_2_3c.js`
- **Tujuan Historis:** Verifikasi integrasi pencatatan Activity Log pada modul Autentikasi dan Manajemen Pengguna pada Milestone Phase 2.3C.
- **Alasan Pengarsipan:** Skrip menguji pencatatan aktivitas untuk 8 event: `LOGIN_SUCCESS`, `LOGIN_FAILED`, `PASSWORD_CHANGED`, `USER_CREATED`, `USER_UPDATED`, `USER_ROLE_CHANGED`, `USER_STATUS_CHANGED`, dan `USER_PASSWORD_RESET`. Seluruh logika pemanggilan `activityLogService` pada `auth.service.js`, `account.service.js`, dan `user.service.js` telah ditiadakan dari kode produksi.
- **Status Penggantian:** **Tidak Digantikan (Intentional Deprecation)**, karena pencatatan aktivitas otentikasi dan user management di luar ruang lingkup kebutuhan sistem saat ini. Fungsionalitas bisnis autentikasi dan user management sendiri tetap diuji secara terpisah tanpa ekspektasi pencatatan activity log.

### 5. `test_phase_2_3d.js`
- **Tujuan Historis:** Verifikasi integrasi pencatatan Activity Log pada modul Kategori dan Tag pada Milestone Phase 2.3D.
- **Alasan Pengarsipan:** Skrip menguji pencatatan 6 event: `CATEGORY_CREATED`, `CATEGORY_UPDATED`, `CATEGORY_DELETED`, `TAG_CREATED`, `TAG_UPDATED`, `TAG_DELETED`. Logika pencatatan aktivitas pada `category.service.js` dan `tag.service.js` telah ditiadakan dari kode produksi.
- **Status Penggantian:** **Tidak Digantikan (Intentional Deprecation)**. Operasi CRUD kategori dan tag diuji secara fungsional melalui `backend/scripts/test-modul-5a.js`.

### 6. `test_phase_2_5b_4b_e2e.js`
- **Tujuan Historis:** Verifikasi menyeluruh Runtime & E2E pada Milestone Phase 2.5B-4E.
- **Alasan Pengarsipan:** Skrip ini merupakan tes E2E langsung yang mewajibkan 4 proses server eksternal berjalan bersamaan secara simultan (`localhost:4001`, `localhost:3001`, `localhost:4000`, `localhost:3000`). Selain itu, skrip ini masih memverifikasi pencatatan `LOGIN_SUCCESS` dan filter `?action=LOGIN_SUCCESS&entity_type=auth` yang sudah tidak didukung oleh API `activity-logs`.
- **Status Penggantian:** **Tidak Digantikan secara Otomatis**; skrip ini merupakan suite verifikasi live server historis dan tidak memenuhi syarat otomasi CI/runner lokal yang mandiri dan terisolasi.

---

## 2. Integritas Berkas Arsip

Seluruh berkas dipindahkan tanpa modifikasi satu karakter pun. Nilai ringkasan hash SHA-256 berkas arsip:

| Nama Berkas | Ukuran (Bytes) | SHA-256 Hash |
|---|---:|---|
| `test-contact-persons.js` | 8,086 | `70152A5534B75EA41879BE69D689ABC790C6B6C45B95C2F4947A51597B6B26D7` |
| `test_phase_2_2b.js` | 20,783 | `48A049B90E0EF88B0B9FEEE5F70AD2653EFE21C2D8FCCB25966A2B1F61B23F33` |
| `test_phase_2_3b.js` | 25,864 | `E100B22E0FCBA50FA80C55EABE1576254A2DFC400AF64C2EFF7419443A5475A2` |
| `test_phase_2_3c.js` | 41,724 | `FF3DCF2ADACBC336D30F3D377A2C1545D89B555F441852E955CD8E5FBC243888` |
| `test_phase_2_3d.js` | 35,624 | `EAF39DC1B699AC288BC320983044DB846FE13EF6C4F20651536CAFB2287BF5A9` |
| `test_phase_2_5b_4b_e2e.js` | 39,855 | `4217A44BF6FAFD54443279612C6E2C0F559C4EE7E1361A5885632F206CBCBF21` |

