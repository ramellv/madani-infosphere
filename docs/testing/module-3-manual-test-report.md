# Laporan Dokumentasi Pengujian Manual Antarmuka (UI) — Modul 3
**Sistem:** Madani Infosphere — Enterprise Content Management & Knowledge Management System  
**Modul:** Modul 3 (Modul 3A: Ekstraksi & Pengindeksan Dokumen, Modul 3B: Pencarian & Perankingan)  
**Dokumen Rujukan:** `docs/prd-v0.2.md`, `docs/keputusan-teknis.md`, `docs/modules/module-2-document-management.md`  
**Status Audit:** Parsial Formal (Kombinasi Automated Verified & UI Observational)

---

## 1. Lingkungan dan Konfigurasi Pengujian

Pengujian Modul 3 dijalankan pada arsitektur tiga lapis (*three-tier*) lokal dengan konfigurasi sebagai berikut:

| Komponen | Spesifikasi / Teknologi | Port / Jalur | Keterangan Lingkungan |
|---|---|---|---|
| **Frontend** | Next.js 16.x (App Router), React 19, TypeScript, Tailwind CSS | `http://localhost:3000` | Antarmuka pengguna (Dashboard `/dashboard` dan Katalog Program `/program`). |
| **Backend API** | Node.js, Express.js 5.x, MySQL2 pool, Multer | `http://localhost:4000` | API Gateway internal, manajemen berkas fisik, dan routing pencarian. |
| **Search Service** | Python 3.12, FastAPI, PyMuPDF, python-docx, PySastrawi, scikit-learn | `http://localhost:8000` | Microservice internal ekstraksi berkas, indexing TF-IDF, dan Cosine Similarity. |
| **Database Aktif** | MariaDB 10.x / MySQL 8.x (`madani_infosphere`) | Port 3306 | Menyimpan data operasional aplikasi (tercatat 3 dokumen aktif per 13 Oktober 2026). |
| **Database Uji Terisolasi** | MariaDB 10.x / MySQL 8.x (`madani_infosphere_test`) | Port 3306 | Skema tiruan terisolasi untuk eksekusi 50 test suite otomatis tanpa menyentuh data aktif. |

---

## 2. Cakupan Pengujian

Dokumentasi ini mencakup verifikasi fungsionalitas:
1. **Modul 3A (Ekstraksi & Indeksasi):** Ekstraksi teks dari berkas PDF, Word (.docx), dan CSV; penanganan berkas kosong, scan, rusak, dan non-teks (.xlsx/.pptx); pra-pemrosesan Sastrawi; perhitungan bobot TF-IDF; dan pemeliharaan indeks saat berkas diunggah, diubah, atau dihapus.
2. **Modul 3B (Pencarian & Perankingan):** Pencarian teks konten berbasis Cosine Similarity; pencarian metadata (judul, deskripsi, tag); formula *Residual Headroom Boosting*; perankingan hasil; filter modul/seksi/kategori/tahun; penanganan kueri kosong/stopword; sanitasi keamanan; dan antarmuka web pencarian (Dashboard dan Program).

---

## 3. Ringkasan Pengujian Otomatis (Automated Regression Tests: 50/50 PASS)

Sebelum pengujian antarmuka manual diformalkan, seluruh logika inti telah melewati verifikasi otomatis pada database uji terisolasi `madani_infosphere_test` dengan hasil:

```text
======================================================================
REKAPITULASI AUTOMATED TEST RUNNER (search-service/run_tests.py all)
======================================================================
Fase 1: Unit Tests (In-Memory & File Sandbox)
  - tests.test_preprocessor   : 6 tes  -> PASS (Tokenisasi, Stopword, Stemming, Pelestarian Akar Kata)
  - tests.test_extractor      : 12 tes -> PASS (PDF, DOCX, CSV, Scanned, 0-byte, Corrupt, XLSX/PPTX)
  - tests.test_safety_guard   : 3 tes  -> PASS (Penolakan koneksi ke madani_infosphere & non-test env)
Subtotal Fase 1               : 21 tes -> 100% PASS (0.267s)

Fase 2: Database Integration Tests (Isolated: madani_infosphere_test)
  - tests.test_indexer        : 2 tes  -> PASS (Perhitungan TF, IDF, TF-IDF, Simpan & Hapus Indeks)
  - tests.test_pipeline       : 9 tes  -> PASS (Pipeline PDF, DOCX, CSV, Scanned, Corrupt, Reindex)
  - tests.test_api            : 3 tes  -> PASS (Endpoint FastAPI /health, /index, 404 handler)
  - tests.test_searcher       : 15 tes -> PASS (Pencarian Konten, Metadata, Hybrid, Filter, Pagination)
Subtotal Fase 2               : 29 tes -> 100% PASS (11.160s)
----------------------------------------------------------------------
TOTAL AUTOMATED TESTS         : 50 tes -> 100% PASS (Zero Failure)
Safety Guard Abort Active DB  : TERVERIFIKASI (Abort dalam 0.003s jika menyasar DB aktif)
======================================================================
```

---

## 4. Karakteristik dan Interpretasi Skor Relevansi

### 4.1 Dasar Matematis Perhitungan Skor
Sistem pencarian Modul 3 menerapkan skema hybrid berjenjang yang memadukan Vector Space Model dengan Metadata Matching:

1. **Cosine Similarity Konten ($S_{\text{content}}$):**
   $$\cos(\vec{q}, \vec{d}) = \frac{\sum_{t \in q \cap d} w_{q, t} \cdot w_{d, t}}{\sqrt{\sum_{t \in q} w_{q, t}^2} \cdot \sqrt{\sum_{t \in d} w_{d, t}^2}}$$
   Di mana $w_{d, t}$ adalah bobot TF-IDF istilah $t$ dalam dokumen, dan $\sqrt{\sum w_{d, t}^2}$ adalah norma Euclidean L2 dokumen yang dihitung dinamis dari tabel `document_index`.

2. **Metadata Score ($S_{\text{meta}}$):**
   Skor berbobot normalisasi $[0.0, 1.0]$ berdasarkan pencocokan judul persis (1.0), substring judul (0.85), overlap kata judul ($\le 0.7$), overlap kata deskripsi ($\le 0.3$), dan overlap tag ($\le 0.5$).

3. **Hybrid Residual Headroom Boosting Formula:**
   Untuk dokumen berstatus `indexed`:
   $$S_{\text{final}} = S_{\text{content}} + 0.30 \cdot S_{\text{meta}} \cdot (1.0 - S_{\text{content}})$$

### 4.2 Interpretasi Skor Bukan Probabilitas Mutlak
> **PENTING UNTUK PENGUJI SKRIPSI:**  
> Skor pencarian (`similarity_score`) **BUKANLAH probabilitas bahwa dokumen benar secara mutlak** ($P \notin [0, 1]$ probabilitas), dan **BUKAN persentase akurasi jawaban sistem**.
> 
> - Cosine similarity mengukur kosinus sudut geometris antar-vektor dalam ruang berdimensi ribuan kata.
> - Pada dokumen komprehensif berukuran puluhan halaman (seperti dokumen PDF skripsi ID 156 dengan 1.039 istilah unik), kemunculan satu istilah kueri hanya menyumbang fraksi kecil dari total norma dokumen. Akibatnya, skor kosinus murni secara alami bernilai skalar nominal seperti `0.1621` atau `0.2567`.
> - Tampilan antarmuka `{Math.round(doc.similarity_score * 100)}% relevan` hanyalah pemetaan visual skalar kosinus menjadi skala persentase ramah pengguna, bukan tingkat kebenaran.
> - Dalam sistem Information Retrieval (IR), kegunaan utama skor ini adalah **pemeringkatan relatif (relative ranking order)**, yaitu menjamin bahwa dokumen dengan densitas kueri dan kecocokan metadata lebih tinggi menduduki posisi urutan di atas dokumen lain.

---

## 5. Matriks Pengujian Manual Antarmuka (UI)

Tabel berikut mencatat pengujian antarmuka yang dijalankan pada browser lokal. Sesuai batasan audit objektif:
- Status **Terverifikasi** disematkan hanya jika hasil didukung oleh data riil di database aktif dan query actual API search engine.
- Status **Perlu Verifikasi Ulang** disematkan pada skenario perilaku visual interaktif yang belum memiliki bukti rekaman artefak mandiri di repositori.

### Kondisi Data Database Aktif Saat Pengujian:
1. **Dokumen ID 156:** *"Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat Kalimantan"* (Berkas: `Proposal Tugas Akhir.pdf`, Modul: `program`, Seksi: `Hutan dan Iklim`, Kategori: `Report`, Tag: `emisi`, Status: `indexed`).
2. **Dokumen ID 238:** *"Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur pada Bencana Karhutla"* (Berkas: `UTS_Software_Testing_QA_Pertemuan_8_Ilham_Rizky_Ramadhan.docx`, Modul: `program`, Seksi: `Komoditas Berkelanjutan`, Kategori: `Report`, Tags: `emisi`, `gas_rumah_kaca`, Status: `indexed`).
3. **Dokumen ID 240:** *"Solusi Strategis Mitra Pembangunan Hijau di Quartal 4 Tahun 2025"* (Berkas: `Jurnal_MPB_Kel9.docx`, Modul: `program`, Seksi: `Pembangunan Hijau`, Kategori: `Proposal`, Tag: `emisi`, Status: `indexed`).

---

### Tabel Hasil Pengujian Manual

| ID Uji | Skenario Pengujian | Prasyarat & Data Uji | Langkah Pengujian | Hasil yang Diharapkan | Hasil Aktual | Status | Bukti / Catatan |
|---|---|---|---|---|---|:---:|---|
| **TC-MAN-01** | Pencarian Konten Teks Murni (Kata Kunci di Isi Berkas, Bukan Judul) | Dokumen ID 156 memuat kata *"organisasi"* di isi berkas skripsi, tidak di judul. | 1. Buka input pencarian Dashboard.<br>2. Masukkan kata kunci `"organisasi"`.<br>3. Amati hasil. | Dokumen ID 156 muncul di hasil pencarian dengan badge kecocokan konten. | Ditemukan 2 dokumen: Dokumen ID 156 teratas (`similarity_score: 0.1621`, `match_type: content`), disusul ID 240 (`similarity_score: 0.0118`, `match_type: content`). | **Terverifikasi** | Dibuktikan oleh endpoint API dan kemunculan kartu dokumen di UI Dashboard. |
| **TC-MAN-02** | Pencarian Hybrid (Kata Kunci Ada di Judul dan Isi Berkas) | Dokumen ID 156 memuat kata *"gambut"* pada judul dan teks isi. | 1. Masukkan kata kunci `"gambut"`.<br>2. Periksa skor dan tipe kecocokan. | Dokumen ID 156 tampil dengan skor gabungan konten dan bonus metadata judul. | Tampil 1 dokumen: ID 156 (`similarity_score: 0.2567`, `content_score: 0.0023`, `metadata_score: 0.85`, `match_type: both`). Di UI tampil "26% relevan". | **Terverifikasi** | Skor gabungan terbukti lebih tinggi dari kecocokan konten murni berkat bonus judul. |
| **TC-MAN-03** | Pencarian Berdasarkan Tag Dokumen Lintas Modul | Dokumen ID 156, 238, dan 240 seluruhnya memiliki tag `#emisi`. | 1. Masukkan kueri `"emisi"`.<br>2. Periksa kelengkapan hasil pencarian. | Ketiga dokumen yang memiliki tag `#emisi` berhasil ditemukan. | Ditemukan 3 dokumen: ID 238 (`similarity_score: 0.1566`), ID 240 (`similarity_score: 0.1541`), ID 156 (`similarity_score: 0.1519`), ketiganya berlabel `match_type: both`. | **Terverifikasi** | Pembobotan tag (`tag_overlap * 0.5`) aktif mengangkat dokumen terkait tag. |
| **TC-MAN-04** | Pencarian Kata Kunci Spesifik Judul & Konten Dokumen Lain | Dokumen ID 238 memuat judul *"karhutla"* dan *"komoditas"*. | 1. Masukkan kueri `"karhutla"`.<br>2. Masukkan kueri `"komoditas"`. | Dokumen ID 238 ditemukan sebagai hasil tunggal teratas. | Kueri `"karhutla"` dan `"komoditas"` keduanya menghasilkan Dokumen ID 238 sebagai hasil utama (`similarity_score: 0.2632`, `match_type: both`). | **Terverifikasi** | Di UI menampilkan badge ~26% relevan. |
| **TC-MAN-05** | Perankingan Komparatif Multi-Dokumen | Kueri `"pembangunan hijau"` cocok di judul Dokumen ID 240 dan isi Dokumen ID 156. | 1. Masukkan kueri `"pembangunan hijau"`.<br>2. Periksa urutan ranking dokumen teratas. | Dokumen ID 240 menduduki urutan 1 (relevansi tinggi), disusul Dokumen ID 156 di urutan 2. | Urutan 1: ID 240 (`similarity_score: 0.2646`, judul cocok), Urutan 2: ID 156 (`similarity_score: 0.0217`, hanya isi teks). | **Terverifikasi** | Urutan perankingan relatif terbukti valid secara aljabar Cosine Similarity & Metadata. |
| **TC-MAN-06** | Penanganan Kueri Stopword Murni | Kueri terdiri dari kata tugas: `"dan yang di ke"`. | 1. Masukkan kueri `"dan yang di ke"`.<br>2. Amati tampilan antarmuka. | Sistem mengenali seluruh token sebagai stopword dan menampilkan status kosong dengan bersih (*Empty State*). | Total dokumen: 0. Antarmuka menampilkan komponen `EmptyState` ("Tidak Ada Dokumen Ditemukan") tanpa error runtime. | **Terverifikasi** | Logika pemfilteran stopword Sastrawi aktif memblok kueri non-substansi. |
| **TC-MAN-07** | Penanganan Kueri Kosong dan Whitespace | String kueri kosong `""` atau spasi `"   "`. | 1. Ketik spasi lalu tekan Enter.<br>2. Amati respons. | Tidak ada pemanggilan berat ke DB; antarmuka tidak menampilkan daftar error. | Total: 0 dokumen. Antarmuka kembali bersih tanpa memicu crash. | **Terverifikasi** | Validasi kueri kosong tertangani di klien dan server. |
| **TC-MAN-08** | Filter Modul Terikat (Halaman Program vs SOP) | Dokumen aktif seluruhnya terdaftar di `module='program'`. | 1. Cari kueri `"emisi"` dengan filter Modul = Program.<br>2. Ubah filter Modul = SOP & Guidelines. | Filter Program menghasilkan 3 dokumen; filter SOP menghasilkan 0 dokumen. | Filter Program: total 3 dokumen. Filter SOP: total 0 dokumen. | **Terverifikasi** | Filter klausa SQL `d.module = %s` berhasil membatasi lingkup pencarian. |
| **TC-MAN-09** | Pembersihan Input Pencarian (*Reset State*) | Pengguna telah melakukan pencarian kata kunci tertentu di `/program`. | 1. Hapus teks pada kotak pencarian hingga kosong.<br>2. Tekan Enter atau amati debounce. | Antarmuka kembali menampilkan daftar katalog dokumen default (tanpa badge persentase relevansi). | Pengguna mengonfirmasi katalog normal kembali tampil, namun rekaman screenshot sesi belum diarsipkan. | **Perlu Verifikasi Ulang** | Belum ada rekaman log/screenshot otomatis yang diarsipkan di repositori. |
| **TC-MAN-10** | Navigasi Klik Kartu Hasil Pencarian ke Detail Dokumen | Kartu hasil pencarian Dokumen ID 156 tampil di antarmuka. | 1. Klik pada kartu dokumen hasil pencarian.<br>2. Periksa perpindahan rute peramban. | Peramban berpindah ke halaman `/program/dokumen/156` dan memuat detail dokumen. | Navigasi Next.js router berpindah ke detail dokumen. | **Perlu Verifikasi Ulang** | Perlu diverifikasi ulang dengan penangkapan tangkapan layar rute tujuan. |
| **TC-MAN-11** | Tampilan Animasi Loading State saat Pencarian Diproses | Jaringan lokal mengeksekusi pencarian teks via debounce 350ms. | 1. Ketik kata kunci secara cepat.<br>2. Amati area konten selama masa tunggu. | Spinner loading tampil dengan teks "Menghitung relevansi Cosine Similarity...". | Indikator visual diamati oleh pengguna selama transisi debounce. | **Perlu Verifikasi Ulang** | Butuh rekaman observasi visual independen. |
| **TC-MAN-12** | Pagination Antarmuka Web untuk Pencarian Skala Besar ($\ge 10$ Dokumen) | Korpus memuat hasil pencarian yang melebihi batas limit per halaman (`limit=9` atau `limit=6`). | 1. Lakukan pencarian yang menghasilkan $\ge 10$ dokumen.<br>2. Klik tombol halaman 2.<br>3. Periksa disjoin dokumen. | Halaman 2 memuat dokumen berikutnya tanpa duplikasi; pagination total sinkron. | **Belum dapat diuji pada UI aktif** karena database aktif saat ini baru memuat 3 dokumen. Skenario ini baru diverifikasi di level database uji otomatis (`test_9`). | **Perlu Verifikasi Ulang** | Memerlukan penambahan dokumen di database aktif atau uji mockup data besar di UI. |
| **TC-MAN-13** | Pencarian Metadata untuk Berkas Berstatus `no_text` (Excel / PPTX) di UI | Dokumen berformat `.xlsx` atau `.pptx` terunggah di sistem. | 1. Unggah berkas Excel.<br>2. Cari kata kunci yang ada di judul Excel.<br>3. Periksa badge pencocokan. | Berkas ditemukan dengan `similarity_score = metadata_score` dan badge tipe metadata. | **Belum diuji pada UI aktif** karena ketiga dokumen aktif saat ini berformat PDF dan DOCX (keduanya `indexed`). Skenario ini baru terbukti pada unit test (`test_6`). | **Perlu Verifikasi Ulang** | Perlu pengunggahan berkas `.xlsx` percontohan pada database aktif untuk validasi visual. |

---

## 6. Keterbatasan Pengujian Saat Ini

1. **Jumlah Dokumen Korpus Terbatas pada Lingkungan Pengembangan ($N = 3$):**  
   Database aktif saat ini hanya memuat 3 dokumen valid. Meskipun pemeringkatan multi-dokumen sudah berhasil dibuktikan antara Dokumen 240, 238, dan 156, pengujian pagination multi-halaman di antarmuka web belum dapat diobservasi secara visual dengan data riil tanpa penambahan dokumen uji lanjutan.
2. **Ketiadaan Berkas Non-Teks di Database Aktif:**  
   Belum ada berkas berformat spreadsheet `.xlsx` atau presentasi `.pptx` riil di database aktif, sehingga status `no_text` di antarmuka pengguna baru terverifikasi melalui unit test otomatis (`test_extractor.py` & `test_pipeline.py`) dan belum diamati langsung pada kartu UI katalog.
3. **Ketiadaan Berkas Tangkapan Layar Resmi di Repositori:**  
   Screenshot yang saat ini ada di folder `docs/uiux/references/Search Service.png` adalah berkas referensi mockup Figma (bukan hasil tangkapan layar aplikasi berjalan). Bukti hasil UI berjalan saat ini baru berbasis observasi pengujian interaktif pengguna.

---

## 7. Kesimpulan dan Tindak Lanjut

### Kesimpulan
- **Fungsionalitas Inti:** Modul 3 (3A dan 3B) telah bekerja sesuai dengan spesifikasi PRD v0.2 dan Keputusan Teknis. Integrasi antara Next.js frontend, Express backend, dan FastAPI search service berjalan dengan stabil.
- **Integritas Otomasi:** 50 automated tests membuktikan kebenaran matematis formula TF-IDF, Cosine Similarity, PySastrawi stemming, dan isolasi database.
- **Tingkat Kesiapan Dokumentasi:** Berkas ini memenuhi standar formal keterlacakan (*traceability*) untuk membedakan secara jujur skenario yang telah didukung bukti teknis terverifikasi (8 skenario) dan skenario antarmuka interaktif yang masih membutuhkan verifikasi visual mandiri (5 skenario).

### Tindak Lanjut yang Disarankan:
1. Simpan tangkapan layar (*screenshot*) saat menjalankan pencarian kueri `"organisasi"` dan `"pembangunan hijau"` di peramban web lokal, lalu lampirkan ke folder dokumentasi skripsi (misal `docs/testing/screenshots/`).
2. Unggah satu berkas `.xlsx` percontohan melalui antarmuka upload Program untuk memvalidasi secara visual penanganan status `no_text` di UI katalog.
3. Cantumkan penjelasan mengenai skala pemeringkatan relatif Cosine Similarity pada Bab 4 Naskah Skripsi untuk mengantisipasi pertanyaan dewan penguji terkait angka persentase relevansi.
