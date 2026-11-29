# Persiapan Query dan Ground Truth Evaluasi Information Retrieval (IR)
**Proyek:** Pengembangan Sistem Informasi Madani Infosphere Berbasis Rapid Application Development (RAD) pada Yayasan Madani Berkelanjutan  
**Status Evaluasi:** Eksperimental & Eksploratif (Korpus Terbatas 6 Dokumen Fisik Unik)  
**Metode Audit:** READ-ONLY (Tanpa perubahan kode, database, metadata, algoritma, atau file fisik)  
**Tanggal:** 21 November 2026  

---

## 1. Konteks dan Korpus Evaluasi

Evaluasi sistem temu balik informasi (*Information Retrieval* / IR) pada Madani Infosphere menggunakan kombinasi pembobotan **Term Frequency – Inverse Document Frequency (TF-IDF)** dan **Cosine Similarity**. Berdasarkan kebijakan tata kelola data organisasi, seluruh dokumen internal Yayasan Madani Berkelanjutan bersifat rahasia (*confidential*) dan tidak dapat dipublikasikan untuk keperluan pengujian publik. Oleh karena itu, evaluasi ini bersifat eksperimental dan eksploratif untuk memverifikasi kebenaran implementasi algoritma pencarian pada korpus terbatas, bukan sebagai klaim representasi seluruh repositori organisasi.

Sesuai penetapan korpus acuan, evaluasi berfokus secara eksklusif pada **enam dokumen fisik biner unik ($N = 6$)**:
- **Dokumen A (ID 156):** *Proposal Skripsi Madani Infosphere* (PDF, 50 halaman)
- **Dokumen B (ID 238):** *UTS Software Testing & QA — SIMKLINIK* (DOCX, 23 paragraf, 8 tabel)
- **Dokumen C (ID 240):** *Jurnal BPM JNE Express* (DOCX, 3.784 kata / 30.356 karakter)
- **Dokumen D (ID 297):** *Laporan Capstone Project Elevenplay.id* (PDF, 32 halaman)
- **Dokumen E (ID 364):** *Instrumen Validitas Black Box Testing Admin* (PDF, 14 halaman)
- **Dokumen F (ID 369):** *Jurnal Psychometric Evaluation of F-SUS* (PDF, 13 halaman, Bahasa Inggris)

> [!IMPORTANT]
> - Dokumen duplikat fisik (**ID 371, 298, 367, 368, 370, dan 373**) tidak diikutsertakan sebagai dokumen independen guna menghindari distorsi metrik perangkingan (*redundancy bias*).
> - Dokumen Google Drive (**ID 365, 366, dan 372**) tidak diikutsertakan karena berstatus `no_text` (0 term terindeks) dan tidak memiliki representasi vektor konten TF-IDF.

---

## 2. Ringkasan Dokumen dan Topik Aktual

Pemeriksaan isi berkas fisik aktual menghasilkan profil substansi berikut:

### Dokumen ID 156 (File: `Proposal Tugas Akhir.pdf`)
- **Topik Aktual:** Proposal Skripsi Pengembangan Sistem Informasi Madani Infosphere pada Yayasan Madani Berkelanjutan.
- **Konsep & Istilah Utama:** *Enterprise Content Management* (ECM), *Knowledge Management System* (KMS), *Rapid Application Development* (RAD: *Requirements Planning, User Design, Construction, Cutover*), *Information Retrieval* (IR: Algoritma TF-IDF, *Cosine Similarity*, *Text Preprocessing Bahasa Indonesia/Sastrawi*), *User-Centered Design* (UCD), pemodelan UML (*Use Case, Activity, Sequence*), ERD, serta rencana pengujian *Black Box Testing* dan *System Usability Scale* (SUS).
- **Bahasa & Struktur:** Bahasa Indonesia akademik formal, 50 halaman terstruktur (Bab I s.d. Bab III).

### Dokumen ID 238 (File: `UTS_Software_Testing_QA_Pertemuan_8_Ilham_Rizky_Ramadhan.docx`)
- **Topik Aktual:** Analisis Kasus Pengujian Perangkat Lunak dan Tata Kelola Data Pengujian pada SIMKLINIK (Klinik Sehat Sentosa).
- **Konsep & Istilah Utama:** Etika dan pelindungan privasi data pribadi pasien (rekam medis elektronik, jenis poli), pemisahan tanggung jawab tata kelola pengujian (Klinik, Vendor, Tim QA), larangan penggunaan data produksi di lingkungan uji, teknik pembuatan data uji sintetis (*synthetic data generator*), perancangan *Use Case Diagram* dan *Test Case* pendaftaran pasien daring (relasi «include» pembayaran), analisis risiko pemotongan jadwal uji (*Risk-Based Testing* berdasarkan *Probability × Impact*), dan evaluasi ketidaksesuaian metodologi Waterfall pada proyek berisiko tinggi.
- **Bahasa & Struktur:** Bahasa Indonesia, naskah studi kasus ujian berupa analisis naratif dan tabel test case.

### Dokumen ID 240 (File: `Jurnal_MPB_Kel9.docx`)
- **Topik Aktual:** Analisis dan Perbaikan Proses Bisnis Pengiriman Barang PT JNE Express Berbasis *Business Process Management* (BPM).
- **Konsep & Istilah Utama:** *Business Process Management* (BPM), *Value Chain Mapping*, pemodelan alur kerja eksisting (AS-IS) dan usulan (TO-BE) dengan BPMN, identifikasi *bottleneck* pengiriman paket, modul prototipe pelacakan *real-time* (*tracking*), modul penanganan keluhan dan klaim (*complaint ticketing*), dashboard *Key Performance Indicators* (KPI) operasional logistik, pengujian usabilitas prototipe menggunakan *System Usability Scale* (SUS) dengan skor rata-rata 84,17 (*Good*), *benchmarking* industri, penyelarasan ISO/IEC 20000, serta adopsi BPMS dan *Artificial Intelligence* (AI).
- **Bahasa & Struktur:** Bahasa Indonesia artikel jurnal ilmiah lengkap (Abstrak, Pendahuluan, Metode, Pembahasan, Kesimpulan, Daftar Pustaka).

### Dokumen ID 297 (File: `ProjectCapstone-StudiKasus_Elevenplayid_ (5).pdf`)
- **Topik Aktual:** Perancangan dan Pengembangan Platform Komunitas dan E-Katalog Listing Akun Game eFootball (Elevenplay.id).
- **Konsep & Istilah Utama:** Platform komunitas game sepak bola daring (eFootball), e-katalog *listing* akun (*squad*, rating, koleksi pemain), pemisahan fungsi katalog referensi dengan transaksi finansial di luar sistem, analisis kelayakan proyek (*Feasibility Analysis*: Kelayakan Teknis, Operasional, Ekonomi), arsitektur web (React, Node.js, Express, MySQL), serta manajemen proyek (*Work Breakdown Structure* / WBS, jadwal, dan estimasi sumber daya).
- **Bahasa & Struktur:** Bahasa Indonesia, laporan proyek capstone 32 halaman (Bab I s.d. Bab V).

### Dokumen ID 364 (File: `Validitas Black Box Testing (3).pdf`)
- **Topik Aktual:** Lembar Instrumen Checklist dan Hasil Eksekusi Skenario Pengujian *Black Box Testing* Admin Sistem Madani Infosphere.
- **Konsep & Istilah Utama:** Tabel matriks pengujian fungsionalitas admin (*test cases* bertanda `TC-ADM-01` s.d. selesai). Modul yang diuji mencakup: Login, Logout, Dashboard, Modul Program (tambah dokumen, ubah metadata, unduh, hapus), Modul SOP, Modul Knowledge Center (unggah berkas, publikasi internal, lampiran foto, integrasi Google Docs), Modul Pencarian Dokumen (pencarian kata kunci relevan vs kata kunci nirhasil), Direktori Kontak (*Contact Person*), dan Pengaturan Akun (pembaruan *password*).
- **Bahasa & Struktur:** Format tabel instrumen pengujian formal 14 halaman (Nomor, ID Kasus Uji, Modul, Skenario Pengujian, Hasil yang Diharapkan, Status Validitas, Paraf Penguji).

### Dokumen ID 369 (File: `Psychometric Evaluation of the F-SUS...pdf`)
- **Topik Aktual:** Evaluasi Psikometrik, Translasi, dan Validasi Statistik Kuesioner *System Usability Scale* Versi Bahasa Prancis (F-SUS).
- **Konsep & Istilah Utama:** *System Usability Scale* (SUS), psikometrik instrumen pengukuran, validitas konstruk (*construct validity*), reliabilitas konsistensi internal (*Cronbach's alpha*), analisis faktor eksploratori dan konfirmatori (*unidimensionality vs two-factor structure: usability and learnability*), sensitivitas instrumen terhadap variasi sistem interaktif, skala Likert 10 butir pertanyaan.
- **Bahasa & Struktur:** Bahasa Inggris, artikel jurnal internasional *peer-reviewed* (Taylor & Francis, *International Journal of Human–Computer Interaction*), 13 halaman.

---

## 3. Kandidat Query Pencarian dan Alasan Pemilihan

Disusun **15 kandidat query** yang merepresentasikan kebutuhan informasi substantif pengguna (*user information needs*), mencakup query bertarget spesifik satu dokumen, konsep irisan antar-dokumen (*multi-document*), query uji negatif (*zero-hit*), serta identifikasi query yang tidak layak digunakan:

### A. Query Bertarget Spesifik (Single-Document Focus)
1. **Q01:** `"pengembangan sistem informasi rapid application development"`  
   *Alasan:* Kebutuhan informasi metodologis untuk menyusun sistem informasi dengan kerangka kerja RAD (perencanaan syarat, desain pengguna, konstruksi cepat).
2. **Q02:** `"tata kelola dan etika pelindungan data pribadi pasien"`  
   *Alasan:* Kebutuhan informasi mengenai prinsip etis, pemisahan data produksi, dan regulasi privasi rekam medis dalam lingkungan pengujian software kesehatan.
3. **Q03:** `"perbaikan proses bisnis pengiriman logistik bpmn"`  
   *Alasan:* Kebutuhan informasi mengenai pemodelan AS-IS dan TO-BE menggunakan notasi BPMN untuk mengatasi hambatan operasional logistik kurir/ekspedisi.
4. **Q04:** `"katalog informasi akun komunitas game efootball"`  
   *Alasan:* Kebutuhan referensi platform web yang mengintegrasikan forum komunitas gamer dengan e-katalog listing spesifikasi squad akun.
5. **Q07:** `"algoritma tf-idf dan cosine similarity pencarian dokumen"`  
   *Alasan:* Kebutuhan teknis pemrosesan teks, pembobotan kata kunci (*term weighting*), dan perhitungan sudut vektor kemiripan dokumen.
6. **Q09:** `"analisis risiko pengujian perangkat lunak risk based testing"`  
   *Alasan:* Kebutuhan metodologis memitigasi keterbatasan waktu testing dengan memprioritaskan fitur berdasarkan skor probabilitas kegagalan dan dampak (*Probability × Impact*).
7. **Q10:** `"dashboard kpi dan pelacakan status pengiriman barang real time"`  
   *Alasan:* Kebutuhan perancangan antarmuka pelacakan paket dan visualisasi metrik performa operasional kurir serta kepuasan pelanggan.
8. **Q11:** `"analisis kelayakan proyek sistem informasi dan work breakdown structure"`  
   *Alasan:* Kebutuhan manajerial proyek untuk menguji kelayakan teknis/operasional/ekonomi serta penyusunan struktur rincian kerja (WBS).
9. **Q12:** `"validitas psikometrik reliabilitas cronbach alpha kuesioner"`  
   *Alasan:* Kebutuhan metodologis analisis statistik instrumen kuesioner untuk mengukur konsistensi internal dan validitas konstruk.

### B. Query Bertarget Multi-Dokumen (Cross-Document / Overlapping Concepts)
10. **Q05:** `"skenario pengujian validitas black box testing admin"`  
    *Alasan:* Kebutuhan format checklist dan prosedur eksekusi uji fungsionalitas antarmuka modul sistem informasi tanpa melihat struktur internal kode.
11. **Q06:** `"pengukuran kemudahan penggunaan system usability scale"`  
    *Alasan:* Kebutuhan instrumen baku evaluasi persepsi kemudahan penggunaan sistem (usabilitas) berbasis kuesioner 10 butir pertanyaan skala Likert.
12. **Q08:** `"use case diagram dan perancangan skenario pendaftaran"`  
    *Alasan:* Kebutuhan perancangan diagram use case UML untuk memodelkan interaksi pengguna dan aktor eksternal pada alur registrasi/pendaftaran daring.

### C. Query Uji Negatif / Diskriminasi Sistem (Zero-Hit Query)
13. **Q13:** `"konservasi keanekaragaman hayati dan restorasi lahan gambut"`  
    *Alasan:* Berfungsi sebagai *negative control* (uji diskriminasi). Query ini merupakan topik inti organisasi Yayasan Madani Berkelanjutan, namun sengaja diuji untuk membuktikan bahwa sistem tidak menghasilkan kecocokan palsu (*false positive*) pada korpus eksperimental yang berkas fisiknya tidak memuat data sains lingkungan.

### D. Kandidat Query yang Tidak Layak Digunakan (Disqualified Queries)
14. **Q14:** `"pengembangan lahan hutan gambut untuk masyarakat adat kalimantan"`  
    *Alasan Tidak Layak:* Query ini merupakan salinan harfiah (*verbatim string*) dari metadata judul lama Dokumen ID 156 di database. Berdasarkan pemeriksaan isi fisik, dokumen ID 156 adalah Proposal Skripsi Sistem Informasi, bukan riset kehutanan adat. Menggunakan query ini akan menciptakan ilusi relevansi semu berbasis SQL `LIKE` metadata yang menyesatkan evaluasi IR berbasis teks (*content-based* TF-IDF).
15. **Q15:** `"international journal of human computer interaction taylor francis"`  
    *Alasan Tidak Layak:* Query ini hanya mencocokkan teks bibliografi *publisher metadata / header footer* pada Dokumen ID 369 tanpa mewakili kebutuhan informasi pengguna (*information need*) yang bermakna.

---

## 4. Matriks Relevansi Query × Dokumen

Penetapan relevansi dilakukan murni berdasarkan kesesuaian antara kebutuhan informasi query dengan bukti tekstual aktual di dalam berkas fisik.

**Keterangan Status:**
- **R (Relevan):** Dokumen memuat pembahasan substantif, konsep mendalam, atau data empiris yang menjawab kebutuhan informasi query.
- **NR (Tidak Relevan):** Dokumen tidak membahas topik yang dicari, atau topik sama sekali di luar ruang lingkup dokumen.
- **U (Belum Dapat Dipastikan / Uncertain):** Dokumen memuat kata kunci secara sepintas (*passing mention*), tetapi tidak menyediakan informasi atau konteks substantif yang memadai.

| Query ID | Teks Query | ID 156 (Skripsi Madani) | ID 238 (SIMKLINIK) | ID 240 (JNE BPM) | ID 297 (Elevenplay) | ID 364 (Blackbox) | ID 369 (F-SUS) | Jumlah Relevan |
|:---:|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **Q01** | pengembangan sistem informasi rapid application development | **R** | NR | NR | NR | NR | NR | 1 |
| **Q02** | tata kelola dan etika pelindungan data pribadi pasien | NR | **R** | NR | NR | NR | NR | 1 |
| **Q03** | perbaikan proses bisnis pengiriman logistik bpmn | NR | NR | **R** | NR | NR | NR | 1 |
| **Q04** | katalog informasi akun komunitas game efootball | NR | NR | NR | **R** | NR | NR | 1 |
| **Q05** | skenario pengujian validitas black box testing admin | **R** | NR | NR | NR | **R** | NR | 2 |
| **Q06** | pengukuran kemudahan penggunaan system usability scale | **R** | NR | **R** | NR | NR | **R** | 3 |
| **Q07** | algoritma tf-idf dan cosine similarity pencarian dokumen | **R** | NR | NR | NR | U | NR | 1 (+1U) |
| **Q08** | use case diagram dan perancangan skenario pendaftaran | **R** | **R** | NR | U | NR | NR | 2 (+1U) |
| **Q09** | analisis risiko pengujian perangkat lunak risk based testing | NR | **R** | NR | NR | NR | NR | 1 |
| **Q10** | dashboard kpi dan pelacakan status pengiriman barang real time | NR | NR | **R** | NR | NR | NR | 1 |
| **Q11** | analisis kelayakan proyek sistem informasi dan work breakdown structure | U | NR | NR | **R** | NR | NR | 1 (+1U) |
| **Q12** | validitas psikometrik reliabilitas cronbach alpha kuesioner | NR | NR | NR | NR | NR | **R** | 1 |
| **Q13** | konservasi keanekaragaman hayati dan restorasi lahan gambut | NR | NR | NR | NR | NR | NR | 0 |

---

## 5. Bukti Isi Dokumen Pendukung Penilaian Relevansi

Berikut adalah kutipan tekstual langsung (*verbatim excerpt*) yang memvalidasi keputusan relevansi pada matriks di atas:

### Bukti Relevan untuk Q01 (RAD)
- **ID 156 (Hal. 12):**  
  > *"Subbab 2.6 Rapid Application Development (RAD) ... Rapid Application Development (RAD) merupakan salah satu model pengembangan perangkat lunak yang menekankan siklus pengembangan yang singkat dan adaptif terhadap perubahan kebutuhan pengguna."*

### Bukti Relevan untuk Q02 (Etika Data Pribadi Pasien)
- **ID 238 (Paragraf 4–6):**  
  > *"SOAL 1 — ETIKA DAN PELINDUNGAN DATA PRIBADI: Berdasarkan Temuan A dan B, terdapat pelanggaran prinsip pelindungan data yang bukan sekadar masalah teknis, tetapi juga kegagalan tata kelola pengujian. Data rekam medis dan informasi jenis poli merupakan informasi yang berhubungan dengan pasien sehingga penggunaannya harus dibatasi... Klinik sebagai pemilik data, vendor, dan tim QA bertanggung jawab secara etis untuk tidak menggunakan data produksi tanpa dasar yang sah."*

### Bukti Relevan untuk Q03 (BPMN Logistik)
- **ID 240 (Paragraf 12 & 33):**  
  > *"Penelitian ini bertujuan menganalisis proses bisnis pengiriman barang PT JNE Express menggunakan pendekatan Business Process Management (BPM), mencakup pemetaan kondisi proses bisnis saat ini (AS-IS) ... serta perancangan usulan perbaikan proses (TO-BE) melalui pemodelan BPMN."*

### Bukti Relevan untuk Q04 (Komunitas & Katalog eFootball)
- **ID 297 (Hal. 1–3):**  
  > *"Elevenplay.id sebagai bagian dari komunitas eFootball memiliki kebutuhan untuk menyediakan media yang dapat menghimpun informasi dan menjadi wadah interaksi bagi pengguna ... diperlukan sistem informasi yang mengintegrasikan fungsi komunitas dan e-katalog listing akun game e-Football dalam satu platform berbasis web."*

### Bukti Relevan untuk Q05 (Black Box Testing Admin)
- **ID 364 (Hal. 1):**  
  > *"Validitas Black Box Testing Admin ... TC-ADM-01 Login: Admin memasukkan email dan kata sandi yang valid ... TC-ADM-06 Program: Admin menambahkan dokumen Program dengan data yang valid ... Hasil: Valid."*
- **ID 156 (Hal. 16):**  
  > *"Subbab 2.10 Black Box Testing: Black box testing adalah metode pengujian perangkat lunak yang berfokus pada fungsionalitas aplikasi tanpa menguji struktur internal atau kode sumber aplikasi."*

### Bukti Relevan untuk Q06 (System Usability Scale)
- **ID 369 (Hal. 1–2):**  
  > *"While the System Usability Scale (SUS) is probably one of the most widely used questionnaires to measure the perceived ease of use of interactive systems, there is currently no scientific valid translation in French. This article describes the translation and statistical validation of the French version of the SUS (F-SUS)..."*
- **ID 240 (Paragraf 137–138):**  
  > *"Pengujian usabilitas prototipe menggunakan metode System Usability Scale (SUS) dengan 10 responden pengguna aktif layanan ekspedisi ... Hasil rata-rata skor SUS: Input & Validasi 83,75; Tracking 84,75; Keluhan & Klaim 84,00 ... Rata-rata keseluruhan 84,17 masuk kategori Good."*
- **ID 156 (Hal. 15):**  
  > *"Subbab 2.9 System Usability Scale (SUS): Pengujian usability dilakukan untuk mengetahui tingkat kepuasan dan kemudahan penggunaan sistem oleh pengguna akhir menggunakan 10 pertanyaan skala Likert."*

### Bukti Relevan untuk Q07 (TF-IDF & Cosine Similarity)
- **ID 156 (Hal. 11–12):**  
  > *"Subbab 2.5 Information Retrieval (IR) ... 2.5.1 Algoritma TF-IDF: TF-IDF (Term Frequency - Inverse Document Frequency) digunakan untuk mengukur bobot keterkaitan suatu kata terhadap dokumen ... 2.5.2 Cosine Similarity: Digunakan untuk menghitung derajat kesamaan antara vektor query dengan vektor dokumen."*

### Bukti Relevan untuk Q08 (Use Case Pendaftaran)
- **ID 238 (Paragraf 7–10):**  
  > *"SOAL 2 — USE CASE DAN TEST CASE PENDAFTARAN PASIEN: Aktor utama yang relevan adalah Pasien, Admin/Petugas Klinik, dan Payment Gateway. Alur konseptual: Pasien → Pendaftaran Pasien Online → «include» Bayar Pendaftaran."*
- **ID 156 (Hal. 13):**  
  > *"Subbab 2.7.1 Use Case Diagram: Pemodelan interaksi pengguna dengan fungsionalitas sistem informasi Madani Infosphere."*

### Bukti Relevan untuk Q09 (Risk-Based Testing)
- **ID 238 (Paragraf 16–18):**  
  > *"SOAL 3b — Dampak Pemotongan Waktu Pengujian dan Risk-Based Testing: ... testing diposisikan di akhir proyek: dari empat bulan, pengujian hanya diberi dua minggu ... Secara sederhana, risk score dapat diprioritaskan dengan prinsip Probability × Impact untuk fitur dengan risiko kegagalan tinggi."*

### Bukti Relevan untuk Q10 (Dashboard Tracking Real-Time)
- **ID 240 (Paragraf 39, 106, 118):**  
  > *"Rancangan TO-BE diwujudkan dalam prototipe: modul dashboard tracking real-time ... Gambar 3.3.2 Tracking Real-Time ... Gambar 3.3.5 Dashboard KPI Utama dan Gambar 3.3.6 Dashboard Tren Operasional."*

### Bukti Relevan untuk Q11 (Kelayakan Proyek & WBS)
- **ID 297 (Hal. 4–12):**  
  > *"BAB II ANALISIS KELAYAKAN PROYEK: 2.1 Kelayakan Teknis, 2.2 Kelayakan Operasional, 2.3 Kelayakan Ekonomi ... Work Breakdown Structure (WBS) Proyek Elevenplay mencakup Fase 1.0 Inisiasi Proyek hingga 5.0 Finalisasi Proyek."*

### Bukti Relevan untuk Q12 (Psikometrik & Cronbach's Alpha)
- **ID 369 (Hal. 3–5):**  
  > *"The internal consistency reliability of the questionnaire was evaluated using Cronbach's alpha coefficient ... The construct validity and factor structure were confirmed through exploratory and confirmatory factor analysis."*

---

## 6. Analisis Kasus Khusus (Belum Dapat Dipastikan / Uncertain)

Pemeriksaan isi menemukan 3 kasus di mana suatu dokumen memuat kata kunci atau topik sampingan, namun **tidak cukup bukti tekstual** untuk dinyatakan relevan penuh:

1. **Pasangan Q07 (TF-IDF) × Dokumen ID 364 (Blackbox):**
   - *Fakta Isi:* Di dalam tabel checklist ID 364 terdapat skenario uji modul `Pencarian Dokumen` (admin memasukkan kata kunci judul/isi dokumen).
   - *Penilaian (U):* Dokumen menguji hasil antarmuka pencarian dokumen, namun sama sekali tidak memuat atau membahas algoritma TF-IDF maupun Cosine Similarity. Dinilai **Uncertain (U)** dan disarankan diklasifikasikan sebagai **Tidak Relevan** pada ground truth biner.
2. **Pasangan Q08 (Use Case Pendaftaran) × Dokumen ID 297 (Elevenplay):**
   - *Fakta Isi:* Laporan memuat perancangan sistem dan diagram alur umum, namun fokus use case terperinci adalah katalog listing dan komunitas, bukan alur verifikasi/pendaftaran akun pengguna.
   - *Penilaian (U):* Dinilai **Uncertain (U)** dan diklasifikasikan sebagai **Tidak Relevan**.
3. **Pasangan Q11 (Kelayakan Proyek & WBS) × Dokumen ID 156 (Skripsi Madani):**
   - *Fakta Isi:* Proposal skripsi memuat jadwal kerja dan tahapan fase RAD, tetapi tidak memuat bab formal Analisis Kelayakan Proyek (*Financial/Operational Feasibility Study*) maupun tabel diagram hierarki WBS standar industri seperti yang disajikan pada Dokumen ID 297.
   - *Penilaian (U):* Dinilai **Uncertain (U)** dan diklasifikasikan sebagai **Tidak Relevan**.

---

## 7. Rekomendasi Query Final untuk Ground Truth

Berdasarkan kelayakan tematik dan ketersediaan bukti tekstual yang kuat, direkomendasikan **11 Query Evaluasi Inti + 1 Query Uji Negatif** (Total 12 Query):

```
Rekomendasi Set Query Final Ground Truth:
├── Query Spesifik Domain / Modul Tunggal (Single Target):
│   ├── Q01: "pengembangan sistem informasi rapid application development"   (Target: ID 156)
│   ├── Q02: "tata kelola dan etika pelindungan data pribadi pasien"           (Target: ID 238)
│   ├── Q03: "perbaikan proses bisnis pengiriman logistik bpmn"                 (Target: ID 240)
│   ├── Q04: "katalog informasi akun komunitas game efootball"                 (Target: ID 297)
│   ├── Q07: "algoritma tf-idf dan cosine similarity pencarian dokumen"         (Target: ID 156)
│   ├── Q09: "analisis risiko pengujian perangkat lunak risk based testing"    (Target: ID 238)
│   ├── Q10: "dashboard kpi dan pelacakan status pengiriman barang real time"  (Target: ID 240)
│   ├── Q11: "analisis kelayakan proyek sistem informasi dan work breakdown structure" (Target: ID 297)
│   └── Q12: "validitas psikometrik reliabilitas cronbach alpha kuesioner"     (Target: ID 369)
├── Query Irisan Konseptual Antar-Dokumen (Multi Target):
│   ├── Q05: "skenario pengujian validitas black box testing admin"            (Target: ID 156, ID 364)
│   ├── Q06: "pengukuran kemudahan penggunaan system usability scale"          (Target: ID 156, ID 240, ID 369)
│   └── Q08: "use case diagram dan perancangan skenario pendaftaran"           (Target: ID 156, ID 238)
└── Query Uji Negatif / Zero-Hit (Diskriminasi Sistem):
    └── Q13: "konservasi keanekaragaman hayati dan restorasi lahan gambut"     (Target: None / 0 Relevan)
```

---

## 8. Keterbatasan Evaluasi Akademis

Untuk menjaga integritas laporan skripsi pada Bab IV dan Bab V, beberapa keterbatasan karakteristik korpus harus ditegaskan:
1. **Ukuran Korpus Sangat Terbatas ($N = 6$):**  
   Pengujian pada 6 dokumen unik berfungsi sebagai pengujian verifikasi fungsionalitas algoritma (*algorithmic verification & exploratory test*), bukan tolak ukur korpus skala besar (*large-scale retrieval evaluation*).
2. **Keterbatasan Evaluasi Recall@k:**  
   Karena korpus hanya memiliki 6 dokumen unik, nilai parameter peringkat $k$ pada $Precision@k$ dan $Recall@k$ sangat sensitif. Jika suatu query memiliki 1 dokumen relevan dari 6 dokumen, maka nilai recall maksimum pada posisi 1 langsung bernilai $1,0$ (100%), sedangkan precision pada $k=5$ maksimum hanya sebesar $0,2$ (20%). Peneliti harus menjelaskan fenomena matematis ini secara objektif dalam skripsi.
3. **Ketiadaan Dokumen Lingkungan Hidup Aktual:**  
   Karena dokumen kerja internal Yayasan Madani Berkelanjutan bersifat rahasia, korpus tidak mencerminkan repositori operasional sesungguhnya, melainkan dokumen publik akademik mahasiswa.
4. **Independensi Ground Truth:**  
   Ground truth yang disusun pada tahap ini sepenuhnya bersifat *a priori* (ditetapkan sebelum mesin pencari dijalankan) berdasarkan isi nyata teks dokumen, sehingga bebas dari bias hasil perangkingan sistem (*unbiased ground truth*).
