# Laporan Hasil Evaluasi Information Retrieval (IR) Madani Infosphere
**Proyek:** Pengembangan Sistem Informasi Madani Infosphere Berbasis Rapid Application Development (RAD) pada Yayasan Madani Berkelanjutan  
**Status Pengujian:** Evaluasi Eksperimental Aktual (Sistem Berjalan)  
**Metode:** Pembobotan TF-IDF, Cosine Similarity, dan Residual Headroom Boosting (Hybrid Scoring)  
**Lingkungan:** Database Terisolasi (`madani_infosphere_ir_eval_test`), Service Port 8001  
**Tanggal Eksekusi:** 21 November 2026  

---

## 1. Ringkasan Lingkungan Pengujian dan Keamanan Operasional

Sesuai persetujuan metodologis (Alternatif 1), eksperimen Information Retrieval dijalankan menggunakan lingkungan terisolasi untuk memastikan pengujian murni terbatas pada 6 dokumen fisik unik tanpa menyentuh atau memodifikasi database operasional.

### Parameter Lingkungan Evaluasi:
- **Database Evaluasi:** `madani_infosphere_ir_eval_test` (MariaDB/MySQL port 3306).
- **Service Endpoint:** `http://127.0.0.1:8001/api/search` (FastAPI Search Service berjalan independen melalui virtual environment `.venv`).
- **Konfigurasi Environment:** `DB_NAME=madani_infosphere_ir_eval_test` diteruskan secara runtime tanpa mengubah file `.env` produksi.
- **Integritas Database Operasional (`madani_infosphere`):**
  - Status sebelum pengujian: 15 dokumen aktif, 11.738 baris indeks `document_index`.
  - Status setelah pengujian: 15 dokumen aktif, 11.738 baris indeks `document_index` (**100% UNTOUCHED, zero alteration**).

---

## 2. Korpus Dokumen Pengujian ($N = 6$)

Korpus terdiri dari 6 dokumen fisik biner unik yang telah dibersihkan dari duplikasi biner dan dokumen Google Drive bertipe `no_text`:

| Doc ID | Judul Dokumen (Metadata DB) | Format Fisik | Ukuran Teks | Jumlah Term TF-IDF | Topik Aktual Berkas Fisik |
|:---:|:---|:---:|:---:|:---:|:---|
| **156** | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat Kalimantan | PDF (50 hlm) | 79.378 char | 1.039 | Proposal Skripsi Madani Infosphere (ECM, RAD, TF-IDF, Cosine, SUS) |
| **238** | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian Timur pada Bencana Karhutla | DOCX | 14.415 char | 424 | Kasus SIMKLINIK (Etika Data Medis, Use Case Pendaftaran, Risk-Based Testing) |
| **240** | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4 Tahun 2025 | DOCX | 30.356 char | 807 | Jurnal BPM JNE Express (BPMN AS-IS/TO-BE, Real-time Tracking, SUS Skor 84,17) |
| **297** | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan Acara Non-Formal 2026 | PDF (32 hlm) | 50.361 char | 587 | Capstone Elevenplay.id (Platform Komunitas & E-Katalog Game eFootball, WBS) |
| **364** | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat Adat Sumatera | PDF (14 hlm) | 15.772 char | 138 | Checklist Validitas Black Box Testing Admin (TC-ADM-01 s.d. selesai) |
| **369** | Hasil Analisis dan Pengembangan | PDF (13 hlm) | 75.926 char | 2.135 | Jurnal Internasional F-SUS (Psikometrik, Validitas Konstruk, Cronbach's Alpha) |

Indeks TF-IDF telah dibangun ulang (*reindexed*) pada database evaluasi dengan $N = 6$ dokumen koleksi global menggunakan implementasi produksi `app.pipeline.reindex_corpus()`, menghasilkan 5.130 entri indeks dengan bobot IDF global yang seimbang.

---

## 3. Query dan Ground Truth Final

Penilaian relevansi dilakukan secara independen berbasis isi aktual dokumen (*content-based ground truth*) sebagaimana ditetapkan pada dokumen persiapan:
- **12 Query Utama (Q01–Q12):** Menguji variasi kebutuhan informasi tunggal dan irisan multi-dokumen.
- **1 Query Negatif (Q13):** Menguji kemampuan diskriminasi sistem terhadap topik nirrelevan.
- **Status Uncertain (U):** Seluruh pasangan *uncertain* telah diputuskan secara konsisten sebagai **Tidak Relevan (0)** untuk menjaga objektivitas evaluasi.

### Matriks Ground Truth Biner:
- **Q01** (`pengembangan sistem informasi rapid application development`): ID 156 (R=1).
- **Q02** (`tata kelola dan etika pelindungan data pribadi pasien`): ID 238 (R=1).
- **Q03** (`perbaikan proses bisnis pengiriman logistik bpmn`): ID 240 (R=1).
- **Q04** (`katalog informasi akun komunitas game efootball`): ID 297 (R=1).
- **Q05** (`skenario pengujian validitas black box testing admin`): ID 156, ID 364 (R=2).
- **Q06** (`pengukuran kemudahan penggunaan system usability scale`): ID 156, ID 240, ID 369 (R=3).
- **Q07** (`algoritma tf-idf dan cosine similarity pencarian dokumen`): ID 156 (R=1).
- **Q08** (`use case diagram dan perancangan skenario pendaftaran`): ID 156, ID 238 (R=2).
- **Q09** (`analisis risiko pengujian perangkat lunak risk based testing`): ID 238 (R=1).
- **Q10** (`dashboard kpi dan pelacakan status pengiriman barang real time`): ID 240 (R=1).
- **Q11** (`analisis kelayakan proyek sistem informasi dan work breakdown structure`): ID 297 (R=1).
- **Q12** (`validitas psikometrik reliabilitas cronbach alpha kuesioner`): ID 369 (R=1).
- **Q13** (`konservasi keanekaragaman hayati dan restorasi lahan gambut`): Tidak ada dokumen relevan (R=0).

---

## 4. Hasil Pencarian Top-5 Setiap Query

Berikut data mentah hasil pencarian Top-5 aktual yang dikembalikan oleh Search Service pada port 8001:

| QID | Rank | Doc ID | Status | Skor Sim | Skor Konten | Skor Meta | Tipe Match | Judul Dokumen |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---|
| **Q01** | 1 | **156** | **RELEVAN** | **0.3157** | 0.2945 | 0.1000 | both | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 2 | 297 | TIDAK | 0.2652 | 0.2652 | 0.0000 | content | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 3 | 364 | TIDAK | 0.0985 | 0.0706 | 0.1000 | both | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 4 | 240 | TIDAK | 0.0754 | 0.0754 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| | 5 | 238 | TIDAK | 0.0521 | 0.0521 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| **Q02** | 1 | **238** | **RELEVAN** | **0.3500** | 0.3500 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| | 2 | 297 | TIDAK | 0.0599 | 0.0375 | 0.0778 | both | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 3 | 364 | TIDAK | 0.0392 | 0.0163 | 0.0778 | both | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 4 | 240 | TIDAK | 0.0363 | 0.0363 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| | 5 | 156 | TIDAK | 0.0329 | 0.0329 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| **Q03** | 1 | **240** | **RELEVAN** | **0.2783** | 0.2783 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| | 2 | 156 | TIDAK | 0.0581 | 0.0581 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 3 | 238 | TIDAK | 0.0467 | 0.0467 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| | 4 | 297 | TIDAK | 0.0369 | 0.0369 | 0.0000 | content | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 5 | 364 | TIDAK | 0.0051 | 0.0051 | 0.0000 | content | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| **Q04** | 1 | **297** | **RELEVAN** | **0.4000** | 0.4000 | 0.0000 | content | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 2 | 156 | TIDAK | 0.0279 | 0.0279 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 3 | 364 | TIDAK | 0.0197 | 0.0197 | 0.0000 | content | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 4 | 238 | TIDAK | 0.0160 | 0.0160 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| | 5 | 240 | TIDAK | 0.0073 | 0.0073 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| **Q05** | 1 | **364** | **RELEVAN** | **0.0928** | 0.0928 | 0.0000 | content | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 2 | 238 | TIDAK | 0.0849 | 0.0849 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| | 3 | **156** | **RELEVAN** | **0.0716** | 0.0716 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 4 | 297 | TIDAK | 0.0496 | 0.0496 | 0.0000 | content | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 5 | 240 | TIDAK | 0.0122 | 0.0122 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| **Q06** | 1 | **369** | **RELEVAN** | **0.2279** | 0.2279 | 0.0000 | content | Hasil Analisis dan Pengembangan |
| | 2 | **156** | **RELEVAN** | **0.1292** | 0.1292 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 3 | 297 | TIDAK | 0.0755 | 0.0755 | 0.0000 | content | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 4 | **240** | **RELEVAN** | **0.0625** | 0.0625 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| | 5 | 238 | TIDAK | 0.0424 | 0.0424 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| **Q07** | 1 | **156** | **RELEVAN** | **0.2645** | 0.2571 | 0.0333 | both | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 2 | 364 | TIDAK | 0.1392 | 0.1187 | 0.0778 | both | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 3 | 297 | TIDAK | 0.0405 | 0.0075 | 0.1111 | both | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 4 | 238 | TIDAK | 0.0019 | 0.0019 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| | 5 | - | - | - | - | - | - | *(Hanya 4 dokumen ditemukan dengan skor > 0)* |
| **Q08** | 1 | **238** | **RELEVAN** | **0.1216** | 0.1216 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| | 2 | **156** | **RELEVAN** | **0.0987** | 0.0987 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 3 | 297 | TIDAK | 0.0687 | 0.0464 | 0.0778 | both | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 4 | 364 | TIDAK | 0.0627 | 0.0403 | 0.0778 | both | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 5 | 240 | TIDAK | 0.0513 | 0.0513 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| **Q09** | 1 | **238** | **RELEVAN** | **0.1280** | 0.1280 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| | 2 | 297 | TIDAK | 0.0521 | 0.0521 | 0.0000 | content | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 3 | 156 | TIDAK | 0.0489 | 0.0489 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 4 | 369 | TIDAK | 0.0399 | 0.0170 | 0.0778 | both | Hasil Analisis dan Pengembangan |
| | 5 | 240 | TIDAK | 0.0303 | 0.0303 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| **Q10** | 1 | **240** | **RELEVAN** | **0.2537** | 0.2537 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| | 2 | 364 | TIDAK | 0.0316 | 0.0128 | 0.0636 | both | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 3 | 238 | TIDAK | 0.0293 | 0.0293 | 0.0000 | content | Ringkasan Jumlah Komoditas di Wilayah Indonesia Bagian... |
| | 4 | 297 | TIDAK | 0.0253 | 0.0063 | 0.0636 | both | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 5 | 369 | TIDAK | 0.0215 | 0.0024 | 0.0636 | both | Hasil Analisis dan Pengembangan |
| **Q11** | 1 | **297** | **RELEVAN** | **0.2544** | 0.2384 | 0.0700 | both | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 2 | 156 | TIDAK | 0.1554 | 0.1554 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |
| | 3 | 364 | TIDAK | 0.0692 | 0.0493 | 0.0700 | both | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 4 | 369 | TIDAK | 0.0650 | 0.0240 | 0.1400 | both | Hasil Analisis dan Pengembangan |
| | 5 | 240 | TIDAK | 0.0581 | 0.0581 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| **Q12** | 1 | **369** | **RELEVAN** | **0.0114** | 0.0114 | 0.0000 | content | Hasil Analisis dan Pengembangan |
| | 2 | 364 | TIDAK | 0.0056 | 0.0056 | 0.0000 | content | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat... |
| | 3 | 297 | TIDAK | 0.0042 | 0.0042 | 0.0000 | content | [SOP] Pengeluaran dan Template Budgeting untuk Pelaksanaan... |
| | 4 | 240 | TIDAK | 0.0025 | 0.0025 | 0.0000 | content | Solusi Strategis Mitra Pembangunan Hijau di Quartal 4... |
| | 5 | 156 | TIDAK | 0.0017 | 0.0017 | 0.0000 | content | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat... |

---

## 5. Perhitungan Metrik Evaluasi per Query

Metrik dihitung menggunakan konvensi baku evaluasi Information Retrieval:
- $\text{Precision}@5 = \frac{\text{TP}}{5}$ (menggunakan pembagi konstan 5).
- $\text{Recall}@5 = \frac{\text{TP}}{R}$, di mana $R$ adalah jumlah total dokumen relevan dalam korpus.
- $\text{F1}@5 = \frac{2 \times \text{P}@5 \times \text{R}@5}{\text{P}@5 + \text{R}@5}$.
- $\text{AP}@5 = \frac{1}{\min(R, 5)} \sum_{k=1}^{5} (\text{P}@k \times \text{rel}(k))$.
- $\text{RR}@5 = \frac{1}{\text{rank}_{\text{pertama relevan}}}$.

| Query ID | Kategori Topik | $R$ | Hasil Top-5 | TP | Precision@5 | Recall@5 | F1-Score@5 | AP@5 | Reciprocal Rank | Latency |
|:---:|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Q01** | Metodologi RAD (ID 156) | 1 | 5 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 18.3 ms |
| **Q02** | Etika Data Medis (ID 238) | 1 | 5 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 15.6 ms |
| **Q03** | BPMN Logistik JNE (ID 240) | 1 | 5 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 16.4 ms |
| **Q04** | Katalog eFootball (ID 297) | 1 | 5 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 16.1 ms |
| **Q05** | Black Box Testing (ID 156, 364) | 2 | 5 | 2 | 0.4000 | 1.0000 | 0.5714 | 0.8333 | 1.0000 | 15.2 ms |
| **Q06** | Usability SUS (ID 156, 240, 369)| 3 | 5 | 3 | 0.6000 | 1.0000 | 0.7500 | 0.9167 | 1.0000 | 17.5 ms |
| **Q07** | TF-IDF & Cosine (ID 156) | 1 | 4 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 13.9 ms |
| **Q08** | Use Case UML (ID 156, 238) | 2 | 5 | 2 | 0.4000 | 1.0000 | 0.5714 | 1.0000 | 1.0000 | 16.8 ms |
| **Q09** | Risk-Based Testing (ID 238) | 1 | 5 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 15.7 ms |
| **Q10** | Dashboard KPI JNE (ID 240) | 1 | 5 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 17.2 ms |
| **Q11** | Kelayakan & WBS (ID 297) | 1 | 5 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 19.5 ms |
| **Q12** | Psikometrik Alpha (ID 369) | 1 | 5 | 1 | 0.2000 | 1.0000 | 0.3333 | 1.0000 | 1.0000 | 18.1 ms |

---

## 6. Nilai Agregat Metrik Evaluasi

Ringkasan agregasi makro (*Macro Averages*) terhadap **12 query utama**:

| Metrik Agregat | Nilai Evaluasi Aktual | Nilai Maksimum Teoretis pada Korpus Ini | Keterangan Akademis |
|:---|:---:|:---:|:---|
| **Mean Precision@5** | **0.2667** (26.67%) | **0.2667** (100% dari batas batas atas) | Seluruh dokumen relevan berhasil dijaring di Top-5. Karena 9 query memiliki $R=1$, batas teoretis maksimum presisi pada pemotongan $k=5$ adalah $1/5 = 0,20$. |
| **Mean Recall@5** | **1.0000** (100.0%) | 1.0000 | **Sempurna.** Seluruh dokumen yang relevan dalam ground truth berhasil ditemukan oleh sistem di Top-5 tanpa ada dokumen relevan yang terlewat (*zero false negatives*). |
| **Mean F1-Score@5** | **0.4077** (40.77%) | 0.4077 | Harmonic mean dari Precision@5 dan Recall@5. |
| **Mean Average Precision (MAP@5)** | **0.9792** (97.92%) | 1.0000 | **Sangat Tinggi.** 10 dari 12 query mencapai skor AP sempurna (1,0000). Hanya Q05 (0,8333) dan Q06 (0,9167) yang terinterupsi dokumen non-relevan di antara ranking dokumen relevan. |
| **Mean Reciprocal Rank (MRR@5)** | **1.0000** (100.0%) | 1.0000 | **Sempurna.** Pada seluruh 12 query, peringkat pertama (Rank 1) selalu diduduki oleh dokumen yang benar-benar relevan. |
| **Rata-rata Latensi Pencarian** | **16.7 ms** | - | Pengambilan kandidat, penghitungan Cosine Similarity, dan perankingan berjalan sangat responsif. |

---

## 7. Hasil Pengujian Negatif (Q13)

- **Kueri:** `"konservasi keanekaragaman hayati dan restorasi lahan gambut"`
- **Jumlah Dokumen Relevan ($R$):** 0 dokumen (topik konservasi lingkungan riil tidak ada dalam korpus pengujian).
- **Hasil yang Dikembalikan Sistem:**
  - **Rank 1: Dokumen ID 364** — Skor Sim: `0.0977` (Skor Konten: `0.0085`, Skor Metadata: `0.3000`, Match: `both`)
  - **Rank 2: Dokumen ID 156** — Skor Sim: `0.0632` (Skor Konten: `0.0034`, Skor Metadata: `0.2000`, Match: `both`)
  - **Rank 3–5:** Tidak ada dokumen lain yang dikembalikan (skor nol).

### Analisis Ilmiah Hasil Q13:
Hasil pengujian negatif ini memberikan bukti empiris yang sangat menarik untuk pembahasan Bab IV/V skripsi:
1. Kemunculan ID 364 dan ID 156 merupakan **False Positives** yang didorong oleh *Metadata Matching* (Residual Headroom Boosting).
2. Judul metadata kedua dokumen pada database masih menggunakan judul dummy lama:
   - ID 364: *"Pengembangan **Lahan** Hutan dan **Lahan Gambut** untuk Masyarakat Adat Sumatera"*
   - ID 156: *"Pengembangan **Lahan** Hutan **Gambut** untuk Masyarakat Adat Kalimantan"*
3. Karena judul mengandung kata *"lahan"* dan *"gambut"*, fungsi `calculate_metadata_score()` memberikan skor metadata yang cukup besar (0,3000 dan 0,2000), mengangkat kedua dokumen ini ke hasil pencarian meskipun skor kemiripan isi konten fisik (*content score*) mendekati nol (0,0085 dan 0,0034).
4. Temuan ini membuktikan secara nyata bagaimana mekanisme *hybrid ranking* bekerja dan mengapa integritas keselarasan metadata terhadap isi fisik sangat memengaruhi presisi sistem temu balik.

---

## 8. Keterbatasan Eksperimen

1. **Ukuran Korpus Sangat Kecil ($N = 6$):**  
   Pengujian ini memvalidasi kebenaran matematis dan fungsionalitas algoritma (*proof-of-concept / functional verification*), bukan menguji efisiensi penanganan *big data* koleksi puluhan ribu dokumen.
2. **Efek Denominator 5 terhadap Presisi:**  
   Metrik Precision@k dengan $k=5$ pada korpus kecil di mana $R < 5$ memiliki batas atas matematis sebesar $\frac{R}{5}$. Rendahnya nilai presisi mutlak (0,2667) bukan disebabkan oleh kegagalan sistem, melainkan karena jumlah dokumen relevan yang memang hanya 1 hingga 3 dokumen dalam seluruh korpus.
3. **Kerahasiaan Dokumen Organisasi:**  
   Karena dokumen kerja Yayasan Madani Berkelanjutan bersifat rahasia, pengujian menggunakan korpus dokumen akademik yang heterogen (tugas kuliah, capstone, pengujian klinik, paper SUS).

---

## 9. Bukti Keterlacakan Data Mentah

Seluruh data hasil evaluasi telah disimpan ke dalam format terstruktur yang dapat diverifikasi dan diaudit kembali:
1. **JSON Lengkap:** [search-service/data/ir_evaluation_raw_results.json](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/data/ir_evaluation_raw_results.json)
2. **CSV Hasil Top-5 per Query:** [search-service/data/ir_evaluation_raw_results.csv](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/data/ir_evaluation_raw_results.csv)
3. **CSV Ringkasan Metrik:** [search-service/data/ir_evaluation_metrics_summary.csv](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/search-service/data/ir_evaluation_metrics_summary.csv)
4. **Log Layanan Evaluasi:** `search-service` berjalan pada PID terpisah mendengarkan port 8001 dengan koneksi database `madani_infosphere_ir_eval_test`.
