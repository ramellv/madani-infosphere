# Laporan Finalisasi Korpus dan Kesiapan Evaluasi Information Retrieval (IR)
**Proyek:** Pengembangan Sistem Informasi Madani Infosphere Berbasis Rapid Application Development (RAD) pada Yayasan Madani Berkelanjutan  
**Tanggal Evaluasi:** 21 November 2026  
**Status Audit:** READ-ONLY (Tanpa modifikasi source code, tanpa migrasi database, tanpa perubahan korpus aktif)  

---

## 1. Eksekutif Ringkasan

Sesuai instruksi audit tahap finalisasi korpus, telah dilakukan pemeriksaan menyeluruh dan objektif terhadap **15 dokumen aktif** yang terdaftar di database operasional (`madani_infosphere`). Pemeriksaan mencakup kesesuaian metadata, ketersediaan dan integritas file fisik (analisis hash MD5), isi hasil ekstraksi teks, indeks kata kunci (*inverted index* TF-IDF), serta relevansi tematik terhadap domain Yayasan Madani Berkelanjutan.

Hasil audit menemukan bahwa kondisi korpus saat ini memiliki **anomali integritas akademis yang signifikan**:
1. Dari 15 dokumen aktif, **12 dokumen bertipe berkas lokal (`file`)** dan **3 dokumen bertipe tautan eksternal (`google_drive`)**.
2. Ketiga dokumen Google Drive berstatus **`no_text`** (0 kata terindeks), sehingga tidak memiliki representasi vektor TF-IDF dan tidak dapat dievaluasi menggunakan Cosine Similarity.
3. Dari 12 dokumen berkas fisik yang terindeks, hanya terdapat **6 berkas fisik biner unik**. Terjadi duplikasi fisik identik yang diberi judul dan modul berbeda (misalnya berkas evaluasi kuesioner SUS berbahasa Prancis digunakan untuk 3 dokumen berbeda).
4. Dari sisi domain organisasi, **hanya 1 berkas (2 dokumen: ID 156 dan ID 371)** yang benar-benar membahas Yayasan Madani Berkelanjutan (yaitu naskah Proposal Skripsi Madani Infosphere). Berkas fisik lainnya merupakan tugas kuliah pemrograman/testing kampus (SIMKLINIK, BPM JNE, Elevenplay, Blackbox Testing, dan Paper Jurnal SUS).

Laporan ini menyajikan fakta empiris apa adanya, menguraikan kelayakan korpus, menganalisis keterbatasan dataset untuk skripsi, serta memberikan rekomendasi metodologis yang dapat dipertanggungjawabkan secara ilmiah.

---

## 2. Status Ekstraksi dan Pengindeksan Korpus (15 Dokumen Aktif)

Berikut adalah rekapitulasi teknis ke-15 dokumen yang terdaftar pada tabel `documents` dan `document_index`:

| ID | Modul | Tipe | Judul Dokumen (Metadata DB) | Status Indeks | Jumlah Term TF-IDF | Hash MD5 Berkas Fisik | Isi Nyata Hasil Ekstraksi |
|:---:|:---|:---:|:---|:---:|:---:|:---:|:---|
| **156** | Program | file | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat Kalimantan | `indexed` | 1.039 | `d025022a3c38...` | Proposal Skripsi Madani Infosphere (Ilham Rizky Ramadhan, 50 hlm) |
| **238** | Program | file | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur pada Bencana Karhutla | `indexed` | 424 | `daeff20c7a19...` | UTS Software Testing & QA — Kasus SIMKLINIK Klinik Sehat Sentosa |
| **240** | Program | file | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4 Tahun 2025 | `indexed` | 807 | `83c14f427856...` | Jurnal BPM: Analisis Pengiriman Barang PT JNE Express |
| **297** | SOP | file | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan Acara Non-Formal 2026 | `indexed` | 587 | `d4704019ca1e...` | Capstone Project: Studi Kasus Elevenplay.id (E-commerce / Komunitas) |
| **298** | Knowledge Center | file | Dokumen Pelaksanaan Ramah Gambut untuk Masyarakat Wilayah Pesisir | `indexed` | 587 | `d4704019ca1e...` | Capstone Project: Studi Kasus Elevenplay.id (Duplikat ID 297) |
| **364** | SOP | file | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat Adat Sumatera | `indexed` | 138 | `d8d0da19714a...` | Validitas Black Box Testing Admin (Lembar Checklist Pengujian) |
| **365** | Program | google_drive | Deforestasi Hutan di Kalimantam Barat dengan Luas Lahan Terbakar 5ribu Hektar | `no_text` | 0 | *None* | Tidak ada ekstraksi fisik (Google Docs URL luar) |
| **366** | Knowledge Center | google_drive | Acara Debrief COP17 di Ascot Menteng 2026 | `no_text` | 0 | *None* | Tidak ada ekstraksi fisik (Google Sheets URL luar) |
| **367** | SOP | file | SOP Settlement Madani Berkelanjutan | `indexed` | 581 | `d4704019ca1e...` | Capstone Project: Studi Kasus Elevenplay.id (Duplikat ID 297/298) |
| **368** | SOP | file | dummy test validasi | `indexed` | 135 | `d8d0da19714a...` | Validitas Black Box Testing Admin (Duplikat ID 364) |
| **369** | Program | file | Hasil Analisis dan Pengembangan | `indexed` | 2.135 | `78388c72eb76...` | Jurnal Internasional: French System Usability Scale (F-SUS) |
| **370** | Program | file | Hasil Diskusi Publik Terhadap Pemangku Adat dan Pemerintah Kalimantan Selatan | `indexed` | 2.137 | `78388c72eb76...` | Jurnal Internasional: French System Usability Scale (Duplikat ID 369) |
| **371** | SOP | file | Aturan Resmi Terbaru Pengelolaan Sarana Yayasan Madani Berkelanjutan | `indexed` | 1.034 | `d025022a3c38...` | Proposal Skripsi Madani Infosphere (Duplikat ID 156) |
| **372** | Knowledge Center | google_drive | Pengembangan Strategi dan Pendekatan Media yang lebih Berkelanjutan | `no_text` | 0 | *None* | URL duplikat dari ID 366 (Google Sheets URL luar) |
| **373** | Knowledge Center | file | Pemberdayaan Lahan Masyarakat Adat serta Kebijakan yang lebih memadai | `indexed` | 2.134 | `78388c72eb76...` | Jurnal Internasional: French System Usability Scale (Duplikat ID 369/370) |

---

## 3. Klasifikasi Kelayakan Dokumen untuk Evaluasi Information Retrieval

Berdasarkan kapabilitas mesin pencari (*Search Engine Pipeline*: PyMuPDF/python-docx $\rightarrow$ Preprocessing $\rightarrow$ TF-IDF $\rightarrow$ Cosine Similarity) dan validitas ilmiah riset skripsi:

### A. Dokumen Layak Digunakan (Eligible Documents)

Untuk evaluasi algoritma **TF-IDF dan Cosine Similarity murni (Content-Based)**, dokumen yang memenuhi syarat teknis (memiliki teks terekstraksi dan vektor bobot di tabel `document_index`) adalah **12 dokumen file lokal**:

1. **ID 156** (`indexed`, 1.039 terms): *Proposal Skripsi Madani Infosphere* — **Satu-satunya dokumen yang relevan secara substansial** dengan nama dan ruang lingkup Yayasan Madani Berkelanjutan.
2. **ID 371** (`indexed`, 1.034 terms): Salinan proposal skripsi Madani Infosphere.
3. **ID 238** (`indexed`, 424 terms): *UTS Testing SIMKLINIK* (Relevan secara teknis IR untuk evaluasi query bertema pengujian perangkat lunak / sistem informasi kesehatan).
4. **ID 240** (`indexed`, 807 terms): *Jurnal BPM JNE Express* (Relevan secara teknis IR untuk evaluasi query rantai pasok / proses bisnis).
5. **ID 297, 298, 367** (`indexed`, 581–587 terms): *Capstone Elevenplay.id* (Relevan secara teknis IR untuk evaluasi query e-commerce / katalog game).
6. **ID 364, 368** (`indexed`, 135–138 terms): *Validitas Black Box Testing* (Relevan secara teknis IR untuk evaluasi query black box testing).
7. **ID 369, 370, 373** (`indexed`, 2.134–2.137 terms): *Jurnal F-SUS* (Relevan secara teknis IR untuk evaluasi query usability / System Usability Scale).

> **Catatan Akademis Kelayakan:**  
> Ke-12 dokumen ini **layak secara fungsional** untuk menguji apakah algoritma TF-IDF dan Cosine Similarity mampu menghitung kemiripan teks, melakukan perangkingan, dan mengembalikan dokumen yang cocok dengan kata dalam teks fisik. Namun, **hanya 6 kluster konten unik** yang diwakili oleh ke-12 dokumen tersebut.

### B. Dokumen Tidak Layak Digunakan (Ineligible Documents) Beserta Alasannya

Tiga dokumen berikut **TIDAK LAYAK** diikutsertakan dalam evaluasi algoritma TF-IDF dan Cosine Similarity:

1. **ID 365 (Google Docs - Deforestasi Hutan...)**
   - **Alasan:** `source_type = 'google_drive'`, file fisik tidak tersimpan di server lokal, `index_status = 'no_text'`.
   - **Dampak IR:** Tidak memiliki term di `document_index`. Algoritma TF-IDF dan Cosine Similarity tidak menghasilkan skor konten ($S_{\text{content}} = 0$). Dokumen ini hanya bisa ditemukan melalui mekanisme *fallback* SQL `LIKE` pada metadata judul/deskripsi, bukan melalui pemrosesan teks Information Retrieval.
2. **ID 366 (Google Sheets - Acara Debrief COP17...)**
   - **Alasan:** `source_type = 'google_drive'`, berkas tidak diunduh/diekstraksi, `index_status = 'no_text'`.
   - **Dampak IR:** Tidak memiliki vektor TF-IDF. Pencarian konten mengembalikan skor nol.
3. **ID 372 (Google Sheets - Pengembangan Strategi...)**
   - **Alasan:** Dokumen dummy duplikat dengan URL identik milik ID 366. Berstatus `no_text`, deskripsi berupa perulangan kata dummy, dan tidak memiliki representasi indeks teks.

---

## 4. Analisis Jumlah Korpus Valid

Dalam perspektif evaluasi sistem temu balik informasi (Information Retrieval), jumlah korpus valid bergantung pada sudut pandang evaluasi:

```
Total Dokumen Terdaftar di Database : 15 Dokumen
├── Google Drive (no_text / 0 terms) :  3 Dokumen (ID 365, 366, 372)  --> Gugur untuk TF-IDF
└── Berkas Fisik Terindeks          : 12 Dokumen
    ├── Kluster 1 (Proposal Madani) :  2 Dokumen (ID 156, 371)        [MD5: d025022a3c38...]
    ├── Kluster 2 (UTS SIMKLINIK)   :  1 Dokumen (ID 238)             [MD5: daeff20c7a19...]
    ├── Kluster 3 (BPM JNE Express) :  1 Dokumen (ID 240)             [MD5: 83c14f427856...]
    ├── Kluster 4 (Elevenplay.id)   :  3 Dokumen (ID 297, 298, 367)   [MD5: d4704019ca1e...]
    ├── Kluster 5 (Blackbox Testing):  2 Dokumen (ID 364, 368)        [MD5: d8d0da19714a...]
    └── Kluster 6 (F-SUS Paper)     :  3 Dokumen (ID 369, 370, 373)   [MD5: 78388c72eb76...]
```

- **Korpus Operasional Mesin Pencari ($N = 12$):**  
  Jika evaluasi menguji sistem apa adanya (*as-is* di database), korpus terdiri dari **12 dokumen**. Mesin pencari menghitung vektor bobot TF-IDF pada ke-12 dokumen ini.
- **Korpus Konten Unik ($N = 6$):**  
  Jika evaluasi mengharuskan setiap dokumen merepresentasikan naskah unik tanpa duplikasi biner, korpus efektif hanya berjumlah **6 berkas teks**.
- **Korpus Domain Yayasan Madani Berkelanjutan ($N = 1$ file / 2 ID):**  
  Hanya ada 1 file yang isinya mencerminkan dokumen Yayasan Madani Berkelanjutan (Proposal Skripsi Madani Infosphere).

---

## 5. Keterbatasan Dataset Saat Ini (Dataset Limitations)

Untuk penyusunan laporan skripsi Bab IV dan Bab V, beberapa keterbatasan mendasar pada dataset saat ini harus diungkapkan secara transparan:

1. **Efek Duplikasi Fisik terhadap Metrik Precision@5 dan Ranking:**  
   Karena terdapat 3 dokumen dengan isi biner persis sama (misalnya ID 297, 298, dan 367), ketika query seperti `"elevenplay e-commerce katalog"` dieksekusi, sistem akan memberikan skor Cosine Similarity yang identik untuk ketiga dokumen tersebut. Posisi peringkat 1, 2, dan 3 akan didominasi oleh dokumen kembar ini. Hal ini memengaruhi perhitungan Precision@k dan MRR karena dokumen yang relevan bersifat repetitif secara fisik.
2. **Mismatches Antara Metadata Judul dan Isi Fisik Dokumen:**  
   Contohnya Dokumen ID 156 berjudul *"Pengembangan Lahan Hutan Gambut..."*, namun isi berkas fisiknya adalah *"Proposal Skripsi Madani Infosphere"*. Sebaliknya, Dokumen ID 370 berjudul *"Hasil Diskusi Publik Pemangku Adat Kalsel"*, tetapi isi fisiknya adalah jurnal ilmiah berbahasa Prancis mengenai *System Usability Scale*.  
   *Dampak IR:* Pada pencarian berbasis teks (TF-IDF), query lingkungan tidak akan menemukan ID 370 karena isi teksnya tidak mengandung kata kunci lingkungan, melainkan istilah psikometrik usability.
3. **Keterbatasan Dokumen Google Drive:**  
   Pencarian terhadap dokumen Google Drive hanya mengandalkan pencocokan substring SQL `LIKE` pada judul dan deskripsi. Evaluasi Information Retrieval (TF-IDF, Cosine Similarity, tokenisasi, stemming Sastrawi) tidak dapat diuji pada ketiga dokumen tersebut.
4. **Ukuran Korpus yang Kecil ($N = 12$):**  
   Ukuran korpus sebanyak 12 dokumen merupakan skala pengujian fungsional/laboratorium (*proof-of-concept validation*), bukan korpus skala produksi (*large-scale benchmark* seperti TREC atau CACM). Evaluasi skripsi harus secara jujur menyatakan bahwa pengujian ini adalah verifikasi implementasi algoritma pada korpus internal sistem.

---

## 6. Rekomendasi Jumlah Query Evaluasi

Untuk menguji performa Information Retrieval secara objektif pada kondisi korpus saat ini ($N = 12$ dokumen terindeks, 6 variasi konten), direkomendasikan penggunaan **10 hingga 15 test queries**.

Distribusi variasi query yang disarankan:
- **3 Query Terkait Modul Sistem & Domain Madani (Target: ID 156, 371):**  
  Misal: `"sistem informasi madani infosphere"`, `"metode rapid application development"`, `"manajemen pengetahuan dokumen"`.
- **2 Query Terkait Pengujian SIMKLINIK (Target: ID 238):**  
  Misal: `"software testing simklinik pasien"`, `"pendaftaran antrean klinik sehat sentosa"`.
- **2 Query Terkait Proses Bisnis Logistik JNE (Target: ID 240):**  
  Misal: `"business process management pengiriman jne"`, `"analisis proses pengiriman barang"`.
- **2 Query Terkait E-commerce Elevenplay (Target: ID 297, 298, 367):**  
  Misal: `"katalog forum komunitas elevenplay"`, `"identifikasi kebutuhan organisasi"`.
- **2 Query Terkait Validitas Blackbox (Target: ID 364, 368):**  
  Misal: `"skenario validitas black box testing admin"`, `"pengujian valid dokumen program"`.
- **2 Query Terkait Evaluasi Usability F-SUS (Target: ID 369, 370, 373):**  
  Misal: `"psychometric evaluation system usability scale"`, `"validation french version f-sus"`.
- **2 Query Negatif / Zero-Hit (Target: Tidak ada dokumen relevan):**  
  Misal: `"satelit penginderaan radar antariksa"`, `"transisi energi nuklir terbarukan"`.

Jumlah 10–15 query ini mencakup seluruh kluster dokumen yang ada di sistem, memberikan data yang cukup untuk menghitung rata-rata:
- **Mean Precision@5**
- **Mean Recall@5**
- **Mean F1-Score@5**
- **Mean Reciprocal Rank (MRR)**
- **Mean Average Precision (MAP)**

---

## 7. Rekomendasi Langkah Menuju Pembuatan Ground Truth

Agar proses evaluasi skripsi memenuhi kaidah metodologi penelitian ilmiah tanpa bias sirkular (tidak mencocokkan query dengan hasil pencarian sistem):

```mermaid
flowchart TD
    A["1. Tetapkan Korpus Acuan (12 Dokumen Terindeks)"] --> B["2. Formulasi 10-15 Query Independen"]
    B --> C["3. Penilaian Relevansi Manual (Ground Truth)"]
    C --> D["4. Isi ir_ground_truth_template.csv"]
    D --> E["5. Eksekusi Script Evaluasi evaluate_ir.py"]
    E --> F["6. Analisis Metrik & Penyusunan Bab IV/V Skripsi"]
```

### Langkah Konkret:
1. **Gunakan 12 Dokumen Terindeks sebagai Universe Evaluasi:**  
   Keluarkan dokumen ID 365, 366, dan 372 dari ground truth IR berbasis konten karena statusnya `no_text`.
2. **Definisikan Ground Truth Berdasarkan Isi Teks Aktual (Bukan Judul Metadata):**  
   Peneliti (mahasiswa) membaca sekilas isi berkas fisik masing-masing ID (sebagaimana tercantum pada tabel Bab 2 di atas), kemudian secara objektif menentukan dokumen mana saja yang dinilai relevan (*Relevant = 1*) dan tidak relevan (*Relevant = 0*) untuk setiap query.
3. **Format Pengisian File Ground Truth:**  
   Buka file template `search-service/data/ir_ground_truth_template.csv` atau buat file final `ir_ground_truth.csv` dengan struktur:
   `query_id,query_text,document_id,is_relevant`
4. **Jalankan Evaluasi Menggunakan Engine Python:**  
   Setelah ground truth terisi secara independen, jalankan skrip evaluasi yang telah disiapkan di `search-service/scripts/evaluate_ir.py`. Skrip akan otomatis mengirimkan query ke API Search Service, membandingkan ranking hasil kembalian sistem terhadap ground truth, dan menghitung metrik evaluasi secara otomatis.
5. **Dokumentasikan Keterbatasan pada Skripsi:**  
   Cantumkan temuan duplikasi korpus dan perbedaan metadata sebagai bagian dari pembahasan *Threats to Validity* atau *Diskusi Hasil Pengujian* di Bab IV / Bab V, yang menunjukkan ketelitian audit akademik dalam riset.
