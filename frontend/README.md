# Madani Infosphere — Frontend Application

> **Aplikasi Web Klien (Presentation Tier) — Madani Infosphere**
> Dibangun menggunakan Next.js 16 (App Router), React 19, TypeScript, dan Tailwind CSS 4.

Frontend Madani Infosphere bertindak sebagai antarmuka pengguna untuk Enterprise Content Management & Knowledge Management System Yayasan Madani Berkelanjutan. Seluruh komunikasi data terhubung ke Backend API (Express.js) melalui protokol RESTful aman berbasis cookie HTTP-Only.

---

## 1. Spesifikasi Teknologi

- **Framework:** Next.js 16.x (App Router)
- **Library UI:** React 19.x
- **Bahasa:** TypeScript
- **Styling:** Tailwind CSS 4
- **Identitas Visual:** Design tokens Yayasan Madani Berkelanjutan dengan warna utama brand `#805534`.
- **Port Bawaan:** `3000`

---

## 2. Konfigurasi Lingkungan (Environment)

Buat file `.env` di dalam direktori `frontend/` (atau gunakan pengaturan bawaan):

```env
# URL Basis Express Backend API
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
```

---

## 3. Menjalankan Aplikasi

Pastikan dependensi telah terpasang:
```bash
# Instalasi pustaka dependensi
npm install

# Menjalankan server pengembangan (Hot Reload)
npm run dev

# Memeriksa linting kode
npm run lint

# Membangun versi produksi
npm run build

# Menjalankan aplikasi versi produksi
npm run start
```
Aplikasi dapat diakses melalui peramban di `http://localhost:3000`.

---

## 4. Struktur Folder & Organisasi Kode

```text
frontend/
├── app/                              # Next.js App Router (Rute & Halaman)
│   ├── login/                        # Halaman Masuk (/login)
│   ├── dashboard/                    # Beranda Ringkasan & Pencarian Cerdas (/dashboard)
│   │   ├── dokumen/                  # Halaman Dokumen Terbaru 30 Hari Terakhir (app/dashboard/dokumen/page.tsx)
│   │   └── whats-up-madani/          # Modul Rapat Mingguan & Notulensi (/dashboard/whats-up-madani)
│   ├── sop/                          # Katalog & Detail Dokumen SOP (/sop)
│   ├── program/                      # Katalog & Detail Dokumen Program Inisiatif (/program)
│   ├── knowledge-center/             # Repositori Pengetahuan & Kontak (/knowledge-center)
│   ├── kelola-contact-person/        # Manajemen Kontak Mitra Lintas Divisi (/kelola-contact-person)
│   ├── pengaturan/                   # Profil & Ganti Kata Sandi Mandiri (/pengaturan)
│   ├── kelola-sistem/                # Kelola Master & Trash khusus Super Admin (/kelola-sistem)
│   ├── design-system/                # Halaman Referensi Komponen & Token Visual (/design-system)
│   ├── 403/                          # Halaman Pembatasan Hak Akses (/403)
│   ├── globals.css                   # Definisi CSS Global & Design Tokens Tailwind CSS 4
│   ├── layout.tsx                    # Root Layout aplikasi
│   └── page.tsx                      # Root Redirector
├── components/                       # Komponen Antarmuka yang Dapat Digunakan Kembali
│   ├── contacts/                     # Direktori dan manajemen narahubung (ContactDirectory)
│   ├── documents/                    # Form, modal detail, pratinjau dokumen, galeri foto, & audit timeline
│   ├── layout/                       # TopNavbar, Footer, AvatarMenu, ProtectedRoute, & PageContainer
│   ├── ui/                           # Komponen dasar (Button, Badge, Card, TextField, Modal, InlineAlert)
│   └── weekly-meeting/               # Komponen daftar, detail, form, dan lampiran Whats Up Madani
├── lib/                              # Utilitas, Helper, dan State Management
│   ├── auth/                         # Modul Autentikasi Frontend
│   │   ├── AuthContext.tsx           # Context status login & data sesi aktif
│   │   ├── useActivityTracker.ts     # Silent physical activity tracker (Idle Timeout 30m)
│   │   ├── session-sync.ts           # Multi-tab sync (BroadcastChannel & Web Locks)
│   │   └── roles.ts                  # Matriks otorisasi peran (Staff, Admin, Super Admin)
│   ├── api-client.ts                 # Wrapper HTTP Fetch terpusat & Single-Flight Silent Refresh
│   └── document-utils.ts             # Helper terpusat pemetaan label & gaya badge modul dokumen (lib/document-utils.ts)
├── types/                            # Definisi tipe data TypeScript (auth, document, user, dll.)
└── public/                           # Aset statis, ikon, dan logo yayasan
```

---

## 5. Fitur Utama Arsitektur Frontend

1. **Proteksi Rute Berlapis (Fail-Closed):**
   - Komponen `ProtectedRoute` mencegah tampilan konten sensitif sebelum status autentikasi diverifikasi oleh server.
   - Pengecekan `role_id` langsung mengalihkan pengguna tanpa izin ke `/403`.
2. **Dual-Cookie Silent Refresh:**
   - Client API interceptor di `api-client.ts` secara otomatis menangkap status `401 TOKEN_EXPIRED` dan `401 UNAUTHENTICATED`.
   - Mengambil kunci Web Locks API (`navigator.locks`) untuk mengeksekusi penyegaran token tunggal (*single-flight refresh*) ke `POST /api/auth/refresh`, lalu mengulang kembali (*retry*) permintaan asal secara transparan tanpa dirasakan pengguna.
3. **Idle Session Timeout 30 Menit Senyap:**
   - Hook `useActivityTracker` mendeteksi aktivitas fisik pengguna melalui event `pointerdown` (klik/ketukan pointer), `keydown`, `scroll`, dan `touchstart` (dengan *throttle* pembaruan lokal 10 detik; pergerakan kursor `mousemove` biasa tidak dihitung sebagai aktivitas).
   - Menghindari pengiriman request *keep-alive* saat tab berada di latar belakang atau tidak fokus (*zero background keep-alive*).
   - Mengalihkan pengguna ke `/login?reason=idle_timeout` secara otomatis dan bersih tanpa modal peringatan atau hitung mundur.
4. **Sinkronisasi Multi-Tab:**
   - Memanfaatkan `BroadcastChannel` dan `StorageEvent` untuk menyamakan status sesi antar-tab secara instan (login bersamaan atau logout seketika di semua tab).
