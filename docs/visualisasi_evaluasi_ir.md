# Visualisasi dan Analisis Kinerja Information Retrieval Madani Infosphere
**Proyek:** Pengembangan Sistem Informasi Madani Infosphere Berbasis Rapid Application Development (RAD) pada Yayasan Madani Berkelanjutan  
**Status Evaluasi:** Final Quality Check & Visualisasi Data Aktual  
**Korpus:** Database Terisolasi `madani_infosphere_ir_eval_test` ($N = 6$ Dokumen Fisik Unik)  
**Tanggal:** 21 November 2026  

---

## 1. Hasil Validasi Data Mentah (Tahap 1 Quality Check)

Sebelum pembuatan visualisasi, telah dilakukan validasi komputasional secara *READ-ONLY* terhadap ketiga berkas data mentah:
1. `search-service/data/ir_evaluation_raw_results.json`
2. `search-service/data/ir_evaluation_raw_results.csv`
3. `search-service/data/ir_evaluation_metrics_summary.csv`

### Hasil Uji Integritas Komputasional:
- **Jumlah Kueri Utama:** Tepat 12 kueri (Q01–Q12) $\rightarrow$ **VALID (PASS)**.
- **Pemisahan Kueri Negatif:** Q13 dipisahkan secara independen dari agregasi makro $\rightarrow$ **VALID (PASS)**.
- **Kesesuaian Ground Truth:** Matriks biner $R$ pada seluruh kueri sesuai 100% dengan dokumen acuan [persiapan_ground_truth_ir.md](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/persiapan_ground_truth_ir.md) $\rightarrow$ **VALID (PASS)**.
- **Kesesuaian Formula Hybrid Scoring:**  
  $$\text{Skor Sim} = \text{Skor Konten} + 0{,}30 \times \text{Skor Meta} \times (1{,}0 - \text{Skor Konten})$$  
  Seluruh nilai `similarity_score` pada raw data terverifikasi identik secara matematis hingga 4 desimal dengan formula produksi `search-service/app/searcher.py` $\rightarrow$ **VALID (PASS)**.
- **Penanganan Khusus Kueri Q07:** Kueri Q07 hanya mengembalikan 4 dokumen berskor $>0$. Perhitungan $\text{Precision}@5$ tetap menggunakan pembagi konstan 5 ($\text{P}@5 = 1/5 = 0{,}2000$) sesuai standar evaluasi IR $\rightarrow$ **VALID (PASS)**.
- **Rata-rata Latensi Aktual:**  
  Rata-rata latensi eksekusi kueri utama tercatat **81,65 ms** (rentang 50,02 ms s.d. 140,63 ms), membuktikan pencarian hybrid berjalan secara responsif $\rightarrow$ **VALID (PASS)**.
- **Rekalkulasi Metrik Agregat Makro:**  
  Seluruh metrik agregat ($\text{Mean P}@5 = 0{,}2667$, $\text{Mean R}@5 = 1{,}0000$, $\text{Mean F1} = 0{,}4077$, $\text{MAP}@5 = 0{,}9792$, $\text{MRR}@5 = 1{,}0000$) terverifikasi 100% presisi tanpa deviasi $\rightarrow$ **VALID (PASS)**.

---

## 2. Tabel Ringkasan Kinerja Metrik Agregat

Berikut adalah tabel rekapitulasi evaluasi sistem pencarian hybrid pada 12 kueri utama:

| No | Parameter Metrik | Nilai Aktual Sistem | Batas Maksimum Teoretis ($N=6$) | Keterangan Akademis |
|:---:|:---|:---:|:---:|:---|
| 1 | **Mean Precision@5** | **0.2667** (26.67%) | **0.2667** (100% dari batas atas) | Seluruh dokumen relevan berhasil dijaring di Top-5. Karena 9 kueri memiliki $R=1$, batas atas matematis presisi pada $k=5$ adalah $1/5 = 0{,}20$. |
| 2 | **Mean Recall@5** | **1.0000** (100.0%) | 1.0000 | **Sempurna.** Tidak ada satupun dokumen relevan yang tertinggal (*zero false negatives*). |
| 3 | **Mean F1-Score@5** | **0.4077** (40.77%) | 0.4077 | Rata-rata harmonic mean antara Precision@5 dan Recall@5. |
| 4 | **Mean Average Precision (MAP@5)** | **0.9792** (97.92%) | 1.0000 | **Sangat Tinggi.** 10 dari 12 kueri memperoleh AP@5 sempurna (1,0000). Hanya Q05 (0,8333) dan Q06 (0,9167) yang terinterupsi. |
| 5 | **Mean Reciprocal Rank (MRR@5)** | **1.0000** (100.0%) | 1.0000 | **Sempurna.** Pada seluruh 12 kueri, peringkat pertama (Rank 1) selalu diduduki oleh dokumen yang benar-benar relevan. |
| 6 | **Rata-rata Latensi Eksekusi** | **81.65 ms** | - | Pengambilan kandidat, kalkulasi vektor TF-IDF, Cosine Similarity, dan perangkingan. |

---

## 3. Katalog Visualisasi dan Interpretasi Akademis

Seluruh grafik dihasilkan langsung dari data aktual (bukan simulasi) beresolusi tinggi (300 DPI) dan tersimpan di direktori `docs/figures/ir-evaluation/`.

### Gambar 1: Perbandingan Precision@5 dan Recall@5 per Kueri
![Perbandingan Precision@5 dan Recall@5](figures/ir-evaluation/01_precision_recall_comparison.png)  
*Berkas:* [docs/figures/ir-evaluation/01_precision_recall_comparison.png](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/figures/ir-evaluation/01_precision_recall_comparison.png)

#### Interpretasi Grafik:
1. **Recall@5 Sempurna (1.00):**  
   Seluruh 12 kueri menunjukkan nilai Recall@5 sebesar 1,00 (100%), yang diwakili oleh diagram batang hijau. Hal ini membuktikan bahwa mekanisme temu balik berbasis TF-IDF dan Cosine Similarity pada Madani Infosphere memiliki sensitivitas temu kembali (*retrieval completeness*) yang sangat andal—seluruh dokumen yang relevan dalam korpus berhasil dihadirkan dalam daftar 5 dokumen teratas.
2. **Karakteristik Nilai Precision@5:**  
   Diagram batang coklat (`#805534`) menunjukkan pola nilai presisi yang bervariasi:
   - **0.20 (20%):** Terjadi pada 9 kueri (Q01–Q04, Q07, Q09–Q12). Hal ini terjadi karena ground truth untuk kesembilan kueri tersebut hanya memiliki 1 dokumen relevan ($R=1$). Sesuai rumus $\text{Precision}@5 = \text{TP} / 5$, nilai maksimum yang dapat dicapai secara matematis ketika hanya ada 1 dokumen relevan adalah $1/5 = 0{,}20$.
   - **0.40 (40%):** Terjadi pada Q05 dan Q08, di mana masing-masing kueri memiliki 2 dokumen relevan ($R=2$), sehingga presisi mencapai $2/5 = 0{,}40$.
   - **0.60 (60%):** Terjadi pada Q06 yang memiliki 3 dokumen relevan ($R=3$), sehingga presisi mencapai $3/5 = 0{,}60$.
3. **Kesimpulan Akademis:**  
   Rendahnya angka presisi mutlak (rata-rata 0,2667) **bukan merupakan kegagalan algoritma pencarian**, melainkan konsekuensi matematis dari penggunaan metrik $k=5$ pada korpus terbatas di mana jumlah dokumen relevan $R < 5$. Sistem berhasil mencapai 100% dari batas atas presisi yang mungkin dicapai (*theoretical ceiling*).

---

### Gambar 2: Distribusi F1-Score@5 per Kueri
![Distribusi F1-Score@5](figures/ir-evaluation/02_f1_score_per_query.png)  
*Berkas:* [docs/figures/ir-evaluation/02_f1_score_per_query.png](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/figures/ir-evaluation/02_f1_score_per_query.png)

#### Interpretasi Grafik:
1. **Pola Keseimbangan F1:**  
   Grafik F1-Score@5 memperlihatkan harmonic mean antara presisi dan recall. Garis putus-putus merah menandai rata-rata makro sebesar **0,4077**.
2. **Korelasi terhadap Jumlah Dokumen Relevan ($R$):**  
   - Kueri dengan $R=1$ menghasilkan F1-Score@5 konstan sebesar **0,3333** ($2 \times 0{,}2 \times 1{,}0 / (0{,}2 + 1{,}0)$).
   - Kueri dengan $R=2$ (Q05 dan Q08) menghasilkan F1-Score@5 sebesar **0,5714** ($2 \times 0{,}4 \times 1{,}0 / (0{,}4 + 1{,}0)$).
   - Kueri dengan $R=3$ (Q06) menghasilkan F1-Score@5 tertinggi sebesar **0,7500** ($2 \times 0{,}6 \times 1{,}0 / (0{,}6 + 1{,}0)$).
3. **Signifikansi:**  
   F1-Score meningkat secara linear seiring bertambahnya jumlah dokumen relevan yang tersedia di dalam korpus, membuktikan bahwa sistem stabil dalam mempertahankan recall penuh saat ukuran target relevansi membesar.

---

### Gambar 3: Average Precision (AP@5) per Kueri dan MAP@5
![Average Precision AP@5 per Kueri](figures/ir-evaluation/03_average_precision_per_query.png)  
*Berkas:* [docs/figures/ir-evaluation/03_average_precision_per_query.png](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/figures/ir-evaluation/03_average_precision_per_query.png)

#### Interpretasi Grafik:
1. **Kualitas Perangkingan (Mean Average Precision = 0.9792):**  
   Nilai MAP@5 sebesar **0,9792** (97,92%) menunjukkan bahwa sistem hampir sempurna dalam menempatkan dokumen-dokumen relevan pada posisi ranking tertinggi.
2. **Analisis Kueri Sempurna (AP = 1.0000):**  
   Sebanyak **10 dari 12 kueri (83,3%)** mencapai skor AP@5 sempurna yaitu 1,0000. Artinya, dokumen relevan langsung berada di peringkat teratas tanpa didahului dokumen non-relevan.
3. **Analisis Dua Kueri yang Mengalami Penurunan Kecil:**  
   - **Q05 (AP = 0.8333):** Memiliki 2 dokumen relevan (ID 364 dan ID 156). Sistem menempatkan ID 364 di Rank 1 ($P@1 = 1/1 = 1{,}0$) dan ID 156 di Rank 3 ($P@3 = 2/3 = 0{,}667$), terinterupsi oleh Dokumen ID 238 di Rank 2. Rata-rata AP = $(1{,}0 + 0{,}667)/2 = 0{,}8333$.
   - **Q06 (AP = 0.9167):** Memiliki 3 dokumen relevan (ID 369, 156, dan 240). Sistem menempatkan ID 369 di Rank 1 ($P@1 = 1/1$), ID 156 di Rank 2 ($P@2 = 2/2$), dan ID 240 di Rank 4 ($P@4 = 3/4 = 0{,}75$), terinterupsi oleh Dokumen ID 297 di Rank 3. Rata-rata AP = $(1{,}0 + 1{,}0 + 0{,}75)/3 = 0{,}9167$.

---

### Gambar 4: Ringkasan Metrik Agregat Makro
![Ringkasan Metrik Agregat Makro](figures/ir-evaluation/04_macro_metrics_summary.png)  
*Berkas:* [docs/figures/ir-evaluation/04_macro_metrics_summary.png](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/figures/ir-evaluation/04_macro_metrics_summary.png)

#### Interpretasi Grafik:
Grafik horizontal ini merangkum postur evaluasi keseluruhan sistem Information Retrieval Madani Infosphere:
- **Recall@5 (100%):** Keberhasilan menemukan seluruh informasi relevan.
- **MRR@5 (100%):** Kemampuan menempatkan informasi paling relevan selalu pada hasil pertama yang dilihat pengguna.
- **MAP@5 (97.9%):** Presisi urutan perangkingan dari peringkat 1 hingga peringkat 5.
- **F1@5 (40.8%) & Precision@5 (26.7%):** Proporsi dokumen relevan terhadap jendela daftar 5 hasil, yang dibatasi oleh ukuran korpus kecil.

---

### Gambar 5: Dekomposisi Skor Kueri Negatif Q13 (Analisis False Positives)
![Dekomposisi Skor Kueri Negatif Q13](figures/ir-evaluation/05_q13_score_decomposition.png)  
*Berkas:* [docs/figures/ir-evaluation/05_q13_score_decomposition.png](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/docs/figures/ir-evaluation/05_q13_score_decomposition.png)

---

## 4. Tabel Analisis Mendalam Kueri Negatif (Q13)

Kueri Q13 (`"konservasi keanekaragaman hayati dan restorasi lahan gambut"`) tidak memiliki dokumen relevan di korpus ($R=0$). Namun, sistem mengembalikan dua dokumen pada daftar Top-5:

| Peringkat | Dokumen ID | Judul Dokumen di Basis Data | Skor Konten ($S_c$) | Skor Metadata ($S_m$) | Skor Akhir Hybrid ($S_{\text{sim}}$) | Tipe Match | Status Relevansi |
|:---:|:---:|:---|:---:|:---:|:---:|:---:|:---:|
| **Rank 1** | **ID 364** | Pengembangan Lahan Hutan dan Lahan Gambut untuk Masyarakat Adat Sumatera | `0.0085` | `0.3000` | **`0.0977`** | `both` | **False Positive** |
| **Rank 2** | **ID 156** | Pengembangan Lahan Hutan Gambut untuk Masyarakat Adat Kalimantan | `0.0034` | `0.2000` | **`0.0632`** | `both` | **False Positive** |
| Rank 3–5 | - | *(Tidak ada dokumen lain yang memiliki skor > 0)* | `0.0000` | `0.0000` | `0.0000` | - | True Negative |

### Penjelasan Mekanisme Terjadinya False Positive:
1. **Analisis Skor Konten ($S_c$):**  
   Skor Cosine Similarity berbasis vektor teks fisik untuk ID 364 hanya `0,0085` dan ID 156 hanya `0,0034`. Nilai yang mendekati nol ini membuktikan bahwa isi naskah fisik kedua dokumen (yang sebenarnya berisi *Checklist Black Box Testing* dan *Proposal Skripsi Sistem Informasi*) **tidak memuat pembahasan substantif mengenai sains konservasi gambut**.
2. **Pengaruh Residual Headroom Boosting ($S_m$):**  
   Kedua dokumen memiliki metadata judul lama di database yang kebetulan mengandung kata *"lahan"* dan *"gambut"*. Fungsi `calculate_metadata_score()` mendeteksi kecocokan kata pada judul, sehingga menghasilkan skor metadata yang signifikan:
   - ID 364: $S_m = 0{,}3000$ (karena kata "lahan" dan "gambut" muncul berulang pada judul).
   - ID 156: $S_m = 0{,}2000$.
3. **Kalkulasi Skor Akhir Hybrid:**  
   Sesuai formula hybrid:
   $$S_{\text{sim}} = S_c + 0{,}30 \times S_m \times (1{,}0 - S_c)$$
   - Untuk ID 364: $0{,}0085 + 0{,}30 \times 0{,}3000 \times (1{,}0 - 0{,}0085) = 0{,}0085 + 0{,}0892 = \mathbf{0{,}0977}$.
   - Untuk ID 156: $0{,}0034 + 0{,}30 \times 0{,}2000 \times (1{,}0 - 0{,}0034) = 0{,}0034 + 0{,}0598 = \mathbf{0{,}0632}$.
4. **Implikasi Metodologis untuk Bab IV Skripsi:**  
   Hasil Q13 ini membuktikan dua hal penting:
   - **Kelebihan Algoritma:** Mekanisme *hybrid scoring* berhasil memberikan dorongan (*boosting*) pada dokumen yang memiliki kata kunci kuat pada metadata judul.
   - **Kelemahan Data Operasional:** Ketika metadata judul di database tidak sinkron dengan isi berkas fisik (*metadata-content mismatch*), sistem dapat menghasilkan *False Positive*. Hal ini menegaskan pentingnya kurasi dan integritas metadata dalam implementasi sistem temu balik dokumen organisasi.

---

## 5. Keterbatasan Evaluasi Metodologis

Dalam penyusunan skripsi Bab IV dan Bab V, peneliti wajib mencantumkan keterbatasan berikut:
1. **Skala Korpus Laboratorium ($N = 6$):**  
   Pengujian ini membuktikan kebenaran implementasi fungsional dan validitas matematis algoritma TF-IDF, Cosine Similarity, dan Hybrid Boosting pada korpus terbatas, bukan sebagai uji skalabilitas koleksi repositori besar (*large-scale benchmark*).
2. **Kerahasiaan Dokumen Internal Yayasan Madani Berkelanjutan:**  
   Karena berkas dokumen asli organisasi bersifat rahasia (*confidential*), korpus evaluasi menggunakan dokumen akademik publik mahasiswa, sehingga tidak dapat diklaim merepresentasikan seluruh khazanah arsip Yayasan Madani Berkelanjutan.
3. **Sensitivitas Nilai Metrik Precision@5:**  
   Dengan $k=5$, presisi secara inheren terbatasi oleh nilai $\frac{R}{5}$. Dalam laporan skripsi, nilai $\text{Mean Precision}@5 = 0{,}2667$ harus dipaparkan berdampingan dengan $\text{Recall}@5 = 1{,}0000$ dan $\text{MAP}@5 = 0{,}9792$ agar penguji memahami konteks matematisnya secara utuh.
