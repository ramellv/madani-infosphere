# Madani Infosphere Design System

> **Versi:** 0.1 (Fondasi Awal)  
> **Status:** Living Document  
> **Tanggal:** 8 Oktober 2026  
> **Cakupan:** Panduan visual dan standar komponen antarmuka Madani Infosphere

---

## 1. Overview

Dokumen ini merupakan *visual source of truth* untuk seluruh antarmuka pengguna (UI) **Madani Infosphere** — sistem Enterprise Content Management (ECM) dan Knowledge Management System (KMS) internal Yayasan Madani Berkelanjutan.

Sebagai *living document*, design system ini dirancang untuk terus berkembang dan disempurnakan secara bertahap seiring berjalannya siklus *Rapid Application Development* (RAD). Dokumen ini menjadi acuan mutlak bagi perancang dan pengembang dalam:
- Mengembangkan halaman baru tanpa fragmentasi visual.
- Membangun komponen antarmuka yang dapat digunakan kembali (*reusable components*).
- Mengeliminasi inkonsistensi visual antar halaman.
- Memastikan pengalaman pengguna yang konsisten, aksesibel, dan berfokus pada konten.

---

## 2. Design Principles

Prinsip desain utama Madani Infosphere:

1. **Simple over Decorative**  
   Fokus pada kesederhanaan dan fungsi. Elemen dekoratif digunakan secara terukur dan tidak boleh mengaburkan informasi atau memperlambat interaksi pengguna.
2. **Clean and Modern**  
   Tata letak rapi, ritme spasi yang konsisten, tipografi yang tegas, serta ruang bernapas (*whitespace*) yang memadai untuk menciptakan kesan profesional dan mutakhir.
3. **Colorful but Controlled**  
   Memanfaatkan palet warna bernuansa alam (daun dan bumi) yang kaya dan hidup, namun penerapannya dibatasi pada aksen fungsional terarah agar tidak melelahkan mata.
4. **Clear Visual Hierarchy**  
   Perbedaan tingkat informasi (judul, subjudul, isi, aksi utama, aksi sekunder, dan metadata) harus langsung terbaca secara intuitif melalui kontras ukuran, bobot font, dan warna.
5. **Content-First**  
   Sebagai sistem manajemen dokumen dan pengetahuan, keterbacaan teks, scanability dokumen, tabel data, dan hasil pencarian adalah prioritas nomor satu.
6. **Consistency over Individual Page Styling**  
   Fungsi yang sama harus menggunakan komponen visual yang sama. Variasi antarmuka per halaman tidak diperkenankan kecuali terdapat alasan kontekstual yang kuat dan terdokumentasi.
7. **Reusable Patterns**  
   Setiap pola interaksi dan komponen dibangun dengan orientasi generalisasi sehingga dapat digunakan berulang di berbagai modul tanpa menulis ulang gaya visual.

---

## 3. Brand & Visual Identity

Madani Infosphere memadukan misi advokasi keberlanjutan lingkungan Yayasan Madani Berkelanjutan dengan karakter sistem manajemen data modern:

- **Nuansa Alami & Berkelanjutan:** Dominasi warna hijau daun segar yang mencerminkan komitmen pelestarian hutan dan iklim.
- **Aksen Bumi yang Hangat:** Sentuhan cokelat tanah (*earthy brown*) untuk tombol dan aksi penentu interaksi.
- **Profesional namun Ramah:** Menghindari kesan birokratis yang kaku dengan memadukan tipografi modern berkarakter dan sudut visual yang bersahabat.
- **Visual Ciamik & Ringan:** Antarmuka terasa segar, bersih, responsif, dan memberikan kebanggaan bagi staf dan pengelola yayasan saat bekerja.

---

## 4. Color System

Sistem warna Madani Infosphere dibangun dengan aturan ketat untuk menghindari proliferasi warna acak. Warna berstatus **FINAL** merupakan keputusan mutlak, sedangkan warna pelengkap berstatus **PROPOSED** atau **TBD**.

### 4.1 Tabel Warna Inti

| Token | Nilai Hex | Peran Visual | Penggunaan Utama | Status |
|---|---|---|---|:---:|
| `primary` | `#88AE41` | Brand Green Leaf | Identitas utama brand, aksen daun, tab aktif, elemen sorotan | **FINAL** |
| `primary-light` | `#E4FFD2` | Light Green / Primary Light | Latar belakang kartu sorotan, badge aktif, aksen latar lembut *(Catatan: memiliki tint hijau, bukan putih)* | **FINAL** |
| `brown` | `#805433` | Brand Brown / Action | Tombol aksi primer, elemen interaktif penentu, tautan penting | **FINAL** |
| `white` | `#FFFFFF` | Pure White | Latar belakang kartu, permukaan kontainer utama, form input | **FINAL** |

> **PERHATIAN:**  
> `#E4FFD2` **tidak boleh** disebut sebagai White. Warna ini adalah *light green / primary light* karena memiliki rona (*tint*) hijau nyata yang berfungsi sebagai pembeda permukaan kontainer.

### 4.2 Warna Semantic & Pendukung (PROPOSED & TBD)

Warna berikut merupakan usulan awal untuk kebutuhan fungsional dan akan dievaluasi saat implementasi antarmuka terkait:

| Token | Nilai Hex (Proposed) | Peran Visual | Penggunaan | Status |
|---|---|---|---|:---:|
| `text-primary` | `#2D3748` | Dark Slate / Charcoal | Teks utama, judul, label input, isi tabel | **PROPOSED** |
| `text-muted` | `#6B7280` | Neutral Gray | Teks deskripsi sekunder, placeholder, timestamp | **PROPOSED** |
| `bg-page` | `#F8FBEF` | Soft Organic Canvas | Latar belakang canvas halaman aplikasi | **PROPOSED** |
| `border-default` | `#E5E7EB` | Light Gray Border | Garis pemisah, border kartu, border field input | **PROPOSED** |
| `success` | `#2E7D32` | Forest Green | Indikator status sukses, dokumen terindeks, badge aktif | **PROPOSED** |
| `warning` | `#ED6C02` | Amber / Orange | Peringatan, dokumen status pending, konfirmasi moderat | **PROPOSED** |
| `error` | `#D32F2F` | Crimson Red | Pesan error validasi, status gagal, aksi destruktif | **PROPOSED** |
| `info` | `#0288D1` | Ocean Blue | Banner informasi, tooltip panduan bantuan | **PROPOSED** |

*Warna semantic di atas belum final dan dapat disesuaikan kembali berdasarkan uji kontras aksesibilitas WCAG pada modul terkait.*

---

## 5. Typography

Sistem tipografi menggunakan dua font utama keluarga Google Fonts:
1. **Sora** — Font display/heading berkarakter modern dan geometris.
2. **Open Sans** — Font teks isi (*body*) yang sangat netral dan memiliki keterbacaan (*legibility*) optimal pada berbagai ukuran layar.

### 5.1 Aturan Penggunaan Font

- **Gunakan Sora untuk:** Judul halaman, heading section (`H1`–`H3`), judul modal/dialog, judul kartu metrik, dan angka statistik besar.
- **Gunakan Open Sans untuk:** Seluruh teks paragraf, label form, teks input form, teks tombol, badge status, baris tabel, navigasi menu, helper text, dan pesan error.

### 5.2 Hierarki Tipografi (Initial Hierarchy)

| Level | Font Family | Ukuran (px / rem) | Line Height | Weight | Status |
|---|---|---|---|---|:---:|
| `Display` | Sora | 32px (2rem) | 1.25 (40px) | Bold (700) | **PROPOSED** |
| `H1` | Sora | 24px (1.5rem) | 1.3 (32px) | SemiBold (600) | **PROPOSED** |
| `H2` | Sora | 20px (1.25rem) | 1.35 (28px) | SemiBold (600) | **PROPOSED** |
| `H3` | Sora | 16px (1rem) | 1.4 (24px) | SemiBold (600) | **PROPOSED** |
| `Body Large` | Open Sans | 16px (1rem) | 1.5 (24px) | Regular (400) / Medium (500) | **PROPOSED** |
| `Body` (Default) | Open Sans | 14px (0.875rem) | 1.5 (21px) | Regular (400) / Medium (500) | **PROPOSED** |
| `Body Small` | Open Sans | 13px (0.8125rem) | 1.45 (19px) | Regular (400) | **PROPOSED** |
| `Caption` | Open Sans | 12px (0.75rem) | 1.4 (17px) | Regular (400) / SemiBold (600) | **PROPOSED** |

---

## 6. Spacing System

Mengadopsi skala spasi modular berbasis kelipatan **4px / 8px** untuk menjamin keselarasan ritme vertikal dan horizontal di seluruh layar:

| Token | Ukuran (px) | Penggunaan Umum | Status |
|---|---|---|:---:|
| `space-1` | 4px | Padding mikro, jarak antar ikon dan teks inline | **INITIAL** |
| `space-2` | 8px | Padding badge, jarak antar elemen kompak, gap tombol kecil | **INITIAL** |
| `space-3` | 12px | Padding vertikal input form, gap elemen form kompak | **INITIAL** |
| `space-4` | 16px | Padding horizontal input form, gap tombol standar, padding modal kecil | **INITIAL** |
| `space-6` | 24px | Padding kartu default, gap antar kartu kolom grid | **INITIAL** |
| `space-8` | 32px | Padding kontainer utama, jarak antar section vertikal | **INITIAL** |
| `space-10` | 40px | Batas pemisah section dashboard utama | **INITIAL** |
| `space-12` | 48px | Jarak hero banner terhadap konten utama | **INITIAL** |
| `space-16` | 64px | Gutter halaman besar desktop | **INITIAL** |

---

## 7. Border Radius

Penerapan kurvatur sudut visual untuk menjaga kesan modern dan bersahabat:

| Token | Nilai | Penggunaan Rekomendasi | Status |
|---|---|---|:---:|
| `radius-sm` | 4px | Tag kecil, checkbox, tooltip, scrollbar | **PROPOSED** |
| `radius-md` | 8px | Tombol standar, field form input, dropdown menu card | **PROPOSED** |
| `radius-lg` | 12px | Kartu konten default, panel dashboard, kontainer tabel | **PROPOSED** |
| `radius-xl` | 16px | Modal dialog besar, panel hero section | **PROPOSED** |
| `radius-pill`| 9999px | Avatar inisial profil, status pill/badge, rounded filter chip | **PROPOSED** |

---

## 8. Elevation & Shadow

- **Status:** **TBD — ditentukan ketika kebutuhan UI muncul**
- **Prinsip Umum:**  
  1. Penggunaan bayangan (*box-shadow*) harus dilakukan secara sangat terukur (*restrained*).
  2. Hindari bayangan pekat atau terlalu lebar yang membuat antarmuka terasa berat dan kotor.
  3. Prioritaskan garis tepi halus (*1px border subtle*) untuk membedakan kartu pada permukaan yang sama.
  4. Bayangan difus lembut (*soft ambient shadow*) hanya digunakan untuk elemen melayang (*floating layers*) seperti dropdown avatar menu, modal popover, dan tooltip.

---

## 9. Buttons

Tombol adalah pemandu interaksi utama. Standar visual tombol harus konsisten di seluruh modul.

### 9.1 Varian Tombol (Konsep Awal)

| Varian | Tujuan Interaksi | Warna Dasar | Teks & Ikon | Border | Status |
|---|---|---|---|---|:---:|
| **Primary** | Aksi utama halaman (Submit, Masuk, Unggah) | Brown `#805433` | White `#FFFFFF` | None | **INITIAL** |
| **Secondary** | Aksi alternatif penting (Filter, Kembali) | Primary Light `#E4FFD2` | Green `#366B14` / `#805433` | None | **PROPOSED** |
| **Outline** | Aksi sekunder netral (Batal, Reset, Ekspor) | Transparent | Dark `#2D3748` / `#805433` | 1px Solid `#805433` / Border | **PROPOSED** |
| **Danger** | Aksi destruktif ireversibel (Hapus Dokumen) | Crimson `#D32F2F` | White `#FFFFFF` | None | **PROPOSED** |

### 9.2 Spesifikasi Button Standard

- **Tipografi:** Open Sans, Weight 600 (SemiBold), Ukuran 14px.
- **Sudut:** `radius-md` (8px).
- **Tinggi Standar:** 40px (Desktop) / 44px (Aksi primer besar seperti Login).
- **Padding:** 10px 20px (horizontal).
- **Status Interaksi (State):**
  - *Default:* Warna penuh sesuai varian.
  - *Hover:* Kecerahan berkurang 8–10% atau bayangan lembut terangkat.
  - *Focus:* Outline fokus jelas (ring 2px dengan offset 2px).
  - *Active:* Sedikit mengecil (*scale 0.98*) atau sedikit lebih gelap.
  - *Disabled:* Opacity 50%, latar netral abu-abu, kursor `not-allowed`.
  - *Loading:* Label berubah (mis. "Memproses…"), spinner berputar di sisi kiri, tombol `disabled`.

---

## 10. Form & Input

Formulir dirancang untuk kemudahan pengisian cepat dan pencegahan galat (*error prevention*).

### 10.1 Elemen Form Standar

- **Label:** Teks Open Sans 14px SemiBold/Medium, warna `#2D3748`. Terhubung langsung ke input via atribut `htmlFor` dan `id`.
- **Field Input:**  
  - Tinggi: 40px.
  - Latar belakang: White `#FFFFFF`.
  - Border: 1px Solid `#E5E7EB` (Proposed).
  - Radius: `radius-md` (8px).
  - Padding: 8px 12px.
  - Tipografi isi: Open Sans 14px Regular.
- **Placeholder:** Teks Open Sans 14px Regular, warna `#9CA3AF` (Muted Gray).
- **Helper Text:** Teks Open Sans 12px Regular di bawah field untuk panduan format.
- **Error Message:** Teks Open Sans 12px Regular berwarna merah error, memiliki ikon peringatan kecil, dan disematkan atribut `role="alert"` serta terhubung via `aria-describedby`.
- **Focus State:** Border berubah ke warna Primary `#88AE41` atau Action Brown `#805433` disertai ring luar lembut 2px.
- **Disabled State:** Latar abu-abu terang, border pudar, kursor `not-allowed`.

---

## 11. Cards & Containers

Kartu merupakan blok pembungkus informasi utama pada dashboard dan repositori dokumen:

- **Padding:** 16px (kompak) atau 24px (standar).
- **Radius:** `radius-lg` (12px) atau `radius-md` (8px) — *PROPOSED*.
- **Permukaan:** White `#FFFFFF`.
- **Border:** 1px Solid `#E5E7EB` atau tanpa border dengan kontras latar belakang canvas `#F8FBEF`.
- **Struktur Hierarki:**
  1. *Card Header:* Judul kartu (Sora 16px–18px SemiBold) + opsi aksi/tautan kanan.
  2. *Card Body:* Area konten utama (daftar dokumen, form, statistik).
  3. *Card Footer:* Metadata atau pagination jika relevan.

---

## 12. Navigation

Navigasi menghubungkan pengguna ke 4 modul utama dan utilitas akun secara konsisten.

### 12.1 Top Navbar

- **Struktur:** Tinggi tetap (64px), latar White `#FFFFFF` atau Soft Canvas, border bawah tipis 1px.
  - *Sisi Kiri:* Logo "MADANI" (aksen cokelat + daun hijau) dan judul teks "Madani Infosphere".
  - *Bagian Tengah:* 4 Menu navigasi utama (Dashboard, SOP & Guidelines, Program, Knowledge Center).
  - *Sisi Kanan:* Tombol/fitur pencarian cepat dan avatar profil pengguna.
- **Active Navigation Item:** Teks tebal berwarna hijau tua dengan garis bawah penanda aktif (*active underline*).
- **Inactive Navigation Item:** Teks netral abu-abu tua dengan efek hover transisi lembut.

### 12.2 Avatar Menu & Dropdown

- **Avatar:** Lingkaran (`radius-pill`) 36px–40px memuat 2 huruf inisial nama lengkap pengguna.
- **Dropdown Card:** Muncul mengambang di bawah avatar saat diklik/di-enter.
  - Header dropdown: Nama lengkap pengguna (SemiBold) dan Nama Role (Admin/Staff).
  - Menu list: Pengaturan, Kelola Sistem (khusus Admin), Kelola Contact Person (khusus Admin), Keluar.
  - Interaksi: Navigasi keyboard penuh (Esc menutup, Panah berpindah, Enter memilih).

---

## 13. Tables

Tabel data merupakan komponen inti untuk penelusuran dokumen, log pengguna, dan data master.

- **Header (`<thead>`):** Latar belakang abu-abu sangat lembut atau `primary-light`, teks Open Sans 12px–13px SemiBold kapital/huruf besar teratur, perataan teks sesuai jenis data (kiri untuk teks, tengah untuk status/tanggal, kanan untuk angka/ukuran file).
- **Baris Data (`<tr>`):** Padding vertikal 12px–14px per sel, garis pemisah 1px halus.
- **Hover State:** Baris berubah warna menjadi rona hijau sangat tipis saat kursor melintas untuk memudahkan *scanning* data panjang.
- **Selected State:** Baris memiliki latar belakang stabil saat checkbox data terpilih.
- **Empty Table:** Ketika data nihil, tabel merender blok *Empty State* yang terpusat di tengah kontainer tabel.
- **Responsif:** Pembungkus horizontal scroll (`overflow-x-auto`) yang rapi pada layar tablet.

---

## 14. Badges & Status

Badge digunakan untuk memberikan konteks status dokumen dan akun secara cepat.

### 14.1 Anatomi Badge

- Bentuk: `radius-pill` (kapsul penuh).
- Padding: 4px 10px.
- Tipografi: Open Sans 12px SemiBold.
- Format Visual: Latar belakang lembut transparan dipadukan dengan teks warna solid berkontras tinggi.

### 14.2 Kategori Status (Konseptual)

- **Active / Sukses:** Menggunakan rona hijau (mis. `is_active = 1`, `index_status = indexed`).
- **Inactive / Error:** Menggunakan rona merah (mis. `is_active = 0`, `index_status = failed`).
- **Pending / In Progress:** Menggunakan rona kuning/oranye (mis. `index_status = pending`).
- **Neutral / Draft / No Text:** Menggunakan rona abu-abu netral (mis. `index_status = no_text`).
- **Role Badge:** Admin (aksen khusus / cokelat atau hijau tua), Staff (aksen netral).

*Nilai warna hex definitif tiap badge berstatus PROPOSED dan akan difinalisasi pada Modul 2 & 3.*

---

## 15. Modal & Dialog

Modal dialog memotong alur pengguna untuk konfirmasi krusial atau formulir terisolasi.

- **Hierarki Lapisan:**
  1. *Backdrop:* Gelap transparan (`rgba(0, 0, 0, 0.45)`) dengan efek blur lembut opsional.
  2. *Modal Box:* Terpusat di tengah layar, radius `radius-xl` (16px), background White `#FFFFFF`, padding 24px–32px.
- **Tipe Dialog:**
  - *Standard Confirmation Dialog (mis. Konfirmasi Keluar):*
    - Judul: Sora 18px SemiBold ("Keluar dari Madani Infosphere?").
    - Deskripsi: Open Sans 14px Regular.
    - Tombol Aksi: Tombol "Batal" (Outline/Secondary — fokus awal) berdampingan dengan tombol "Ya, Keluar" (Primary Brown).
  - *Destructive Confirmation (mis. Hapus Dokumen Permanen):*
    - Tombol konfirmasi menggunakan varian Danger Red.
- **Perilaku Aksesibilitas:** *Focus trap* aktif di dalam modal, tombol ESC menutup dialog, klik di luar backdrop menutup modal (pada dialog non-destruktif).

---

## 16. Feedback States

Antarmuka harus selalu mengomunikasikan status proses kepada pengguna secara transparan.

### 16.1 Loading State
- Tombol aksi menampilkan spinner mikro dan label "Memproses…".
- Halaman/tabel yang sedang memuat data menampilkan *skeleton loading* abu-abu lembut beranimasi pulsa ringan (bukan spinner layar penuh yang membekukan interaksi).

### 16.2 Empty State (Pola Reusable Konseptual)
Ketika suatu daftar dokumen, hasil pencarian, atau kategori kosong, gunakan struktur baku:
1. **Icon / Illustration:** Ikon representatif (bukan gambar dekoratif berat).
2. **Title:** Judul ringkas (Sora 16px–18px SemiBold, mis. "Belum Ada Dokumen").
3. **Description:** Penjelasan pendek dan solutif (Open Sans 14px Regular, mis. "Dokumen yang Anda unggah akan muncul di sini.").
4. **Action (Opsional):** Tombol aksi utama (mis. "Unggah Dokumen Sekarang").

### 16.3 Error State
- Error formulir/sistem lokal ditampilkan via `InlineAlert` berwarna latar merah lembut dengan teks pesan jelas dan solutif.
- Error kritis jaringan menampilkan banner instruksi muat ulang (*retry*).

### 16.4 Success State
- Ditampilkan menggunakan komponen `Toast` yang melayang selama 4 detik atau badge konfirmasi lokal.

---

## 17. Responsive Design

Strategi adaptasi layar Madani Infosphere:

1. **Desktop-First / Desktop Primary ($\ge 1280\text{ px}$):**  
   Target utama sistem adalah pengguna perkantoran yayasan yang bekerja di laptop atau desktop monitor. Seluruh tabel, filter pencarian, dan formulir dioptimalkan penuh pada resolusi ini.
2. **Tablet & Laptop Kompak ($768\text{ px} - 1279\text{ px}$):**  
   Tata letak bersifat fluid. Navbar tetap satu baris, grid 3–4 kolom kartu melipat rapi menjadi 2 kolom, dan tabel data memiliki pembungkus scroll horizontal tanpa merusak layout luar.
3. **Ponsel ($< 768\text{ px}$):**  
   *Future refinement* — sistem dasar harus tetap dapat dibuka secara fungsional tanpa teks tumpang tindih (*graceful degradation*), namun optimasi pengalaman ponsel mendalam bukan prioritas MVP skripsi.

---

## 18. Accessibility (a11y)

Seluruh komponen UI wajib mematuhi standar dasar WCAG 2.1 Level AA:

1. **Rasio Kontras Warna:**  
   Teks normal minimal 4.5:1 terhadap latar belakang. Teks besar ($\ge 18\text{ px}$ bold atau $\ge 24\text{ px}$) minimal 3:1. Tombol Brown `#805433` dengan teks putih memenuhi rasio 6.43:1 (lulus AA).
2. **Visible Focus State:**  
   Setiap kontrol interaktif (tombol, input, tautan, menu) wajib menampilkan cincin fokus (*focus ring*) yang jelas saat dinavigasi menggunakan keyboard (Tab).
3. **Diferensiasi Status Non-Warna:**  
   Pesan error atau badge status tidak boleh hanya mengandalkan perbedaan warna; wajib disertai ikon dan label teks tertulis.
4. **HTML Semantik:**  
   Gunakan tag semantik asli (`<button>`, `<input>`, `<nav>`, `<main>`, `<dialog>`) daripada elemen `<div>` dengan klik manual.
5. **Dukungan Pembaca Layar:**  
   Elemen visual dekoratif diberi `aria-hidden="true"`, sedangkan kontrol tanpa teks visual (mis. tombol mata password) wajib memiliki atribut `aria-label`.

---

## 19. Consistency Rules

Aturan operasional bagi pengembang dan desainer:

1. **Fungsi Sama, Visual Sama:**  
   Dua tombol atau kontrol dengan derajat fungsi yang setara wajib memakai varian komponen yang sama.
2. **Justifikasi Kontekstual untuk Variasi:**  
   Perbedaan visual antar halaman hanya diizinkan jika ada alasan hierarki atau konteks informasi yang jelas dan telah disetujui.
3. **Generalisasi Pola Berulang:**  
   Jika sebuah pola tampilan muncul di $\ge 2$ halaman berbeda, pola tersebut harus diabstraksi menjadi komponen bersama (*reusable component*).
4. **Larangan Membuat Variasi Ad-hoc:**  
   Jangan membuat variasi gaya baru (warna baru, padding baru, font size baru) jika token/komponen yang ada sudah mencukupi kebutuhan.
5. **Living Document Maintenance:**  
   Setiap kali ditemukan inkonsistensi atau kebutuhan pola baru saat slicing halaman, design system ini harus diperbarui terlebih dahulu.
6. **Acuan Refinement:**  
   Design system ini adalah tolok ukur resmi saat melakukan audit dan evaluasi UI.

### Contoh Kasus Konsistensi:
- **Button:** Tombol submit pada halaman Login dan tombol simpan pada Dashboard harus menggunakan komponen `Primary Button` yang sama (`#805433`, radius 8px, font Open Sans SemiBold).
- **Input:** Input field login dan input pencarian harus berbagi tinggi, border, dan focus ring yang seirama.
- **Card:** Kartu statistik dan kartu dokumen memakai radius yang seragam (`radius-lg` / 12px) dan padding standar 24px.
- **Spacing:** Jarak vertikal antar section di seluruh halaman menggunakan `space-8` (32px).
- **Typography:** Seluruh judul section modul wajib menggunakan font Sora dengan ukuran `H2` atau `H3`.

---

## 20. Component Status

Status kesiapan komponen antarmuka Madani Infosphere:

| Komponen | Status | Catatan / Rencana Finalisasi |
|---|:---:|---|
| **Primary Button** | **Initial** | Finalisasi pada Modul 1B (Login & Dashboard) |
| **Secondary & Outline Button**| **Proposed** | Finalisasi pada Modul 1B / Modul 2 |
| **Text & Password Input** | **Initial** | Finalisasi pada Modul 1B (Login) |
| **Card Container** | **Initial** | Finalisasi saat implementasi shell Dashboard |
| **Top Navbar** | **Initial** | Finalisasi pada Modul 1B (Navbar Shell) |
| **Avatar Menu** | **Initial** | Finalisasi pada Modul 1B (Avatar dropdown) |
| **Modal / Confirmation Dialog** | **Initial** | Finalisasi saat pembuatan dialog Logout |
| **Empty State** | **Proposed / TBD** | Pola konseptual; tidak memblokir Modul 1B |
| **Loading State (Skeleton/Spinner)** | **Proposed** | Finalisasi pola pada Modul 1B |
| **Error Alert Banner** | **Initial** | Dipakai pada Login error banner (Modul 1B) |
| **Data Table** | **TBD** | Ditentukan pada Modul 2 & 4 (Program & KC) |
| **Badge / Status Pill** | **Proposed / TBD** | Ditentukan pada Modul 2 (Index status) |

---

## 21. Design Decision Log

Catatan riwayat keputusan desain formal:

| Tanggal | Keputusan | Alasan / Rationale | Status |
|:---:|---|---|:---:|
| 2026-10-08 | **Primary Color `#88AE41`** | Identitas visual brand Yayasan Madani Berkelanjutan (daun hijau). | **FINAL** |
| 2026-10-08 | **Primary Light `#E4FFD2`** | Aksen hijau muda lembut dengan tint hijau nyata; pembeda latar kartu/badge (bukan putih). | **FINAL** |
| 2026-10-08 | **Action Brown `#805433`** | Warna tombol aksi primer berakar dari identitas logo Madani; kontras tinggi 6.43:1 terhadap putih. | **FINAL** |
| 2026-10-08 | **Pure White `#FFFFFF`** | Warna dasar permukaan kartu dan form input untuk kejelasan konten (*content-first*). | **FINAL** |
| 2026-10-08 | **Typography: Sora & Open Sans** | Sora memberikan karakter modern pada judul; Open Sans memberikan legibilitas tinggi pada body text. | **FINAL** |
| 2026-10-08 | **Living Document Approach** | Design system berevolusi secara terukur per vertical slice RAD tanpa memblokir pengembangan awal. | **FINAL** |
| 2026-10-08 | **Generalisasi Komponen Serupa** | Menghentikan variasi visual ad-hoc antar halaman yang tidak memiliki alasan kontekstual. | **FINAL** |

---

## 22. Future Refinement

Design system ini akan diperbarui dan ditransisikan ke status yang lebih matang secara berkala setelah peninjauan antarmuka pada fase-fase berikut:

1. **Pasca Modul 1B (Frontend Auth & Shell):**
   - Finalisasi ukuran tepat field login, tombol mata, dan banner alert.
   - Finalisasi navbar atas, dropdown avatar, dan dialog konfirmasi logout.
   - Finalisasi tampilan halaman `/pengaturan` dan `/403`.
2. **Pasca Modul 2 & 4 (Repositori Program, Knowledge Center, SOP):**
   - Finalisasi komponen tabel data dokumen dan kolom aksi.
   - Finalisasi kartu metrik ringkasan dokumen.
   - Finalisasi badge status pengindeksan (`pending`, `indexed`, `failed`, `no_text`).
   - Finalisasi modal formulir unggah dokumen multi-field.
3. **Pasca Modul 5 & Fitur Admin (Kelola Sistem & Contact Person):**
   - Finalisasi form CRUD kategori, tag, dan kontak person.
   - Finalisasi tabel manajemen pengguna dan peran.
