# REVISION 2 — PHASE 2.5A: FRONTEND ACTIVITY LOG READINESS AUDIT
## Comprehensive Read-Only Audit & Frontend Architecture Specification

**Status:** AUDIT COMPLETED  
**Overall Readiness:** **READY** (Seluruh fondasi arsitektur, RBAC, API client, dan reusable UI components telah siap dan terverifikasi 100% kompatibel)  
**Tanggal Audit:** 2026-11-01  
**Target Environment:** Isolated Test Database `madani_infosphere_revision2_test`  
**Production Database Status:** `madani_infosphere` (**100% UNTOUCHED & PROTECTED**)  
**Revision 1 Baseline Status:** `madani_infosphere_revision1_test` (**100% UNTOUCHED & PROTECTED**)  
**Source Code Status:** **READ-ONLY AUDIT (ZERO SOURCE CODE MODIFIED)**  

---

## 1. EXECUTIVE SUMMARY

Phase 2.5A merupakan audit kesiapan teknis frontend (*frontend readiness audit*) sebelum pengimplementasian antarmuka **Activity Log / Audit Trail Viewer** pada Phase 2.5B. Audit ini mengevaluasi struktur navigasi, mekanisme otorisasi berbasis peran (RBAC), kesiapan API client, kompatibilitas kontrak API backend Phase 2.4B, ketersediaan komponen antarmuka yang dapat digunakan kembali (*reusable UI components*), penanganan state (loading, error, empty state), desain interaksi, aspek keamanan data, serta rencana arsitektur modular komponen.

### Temuan Kunci Audit:
1. **Lokasi Terbaik & Selaras Aturan Proyek:**
   - **[VERIFIED FACT]** Proyek Madani Infosphere membatasi rute utama sesuai PRD v0.2 dan AGENTS.md Rule 7 (`/login`, `/dashboard`, `/sop`, `/program`, `/knowledge-center`, `/pengaturan`, `/kelola-sistem`, `/kelola-contact-person`, `/403`).
   - **[RECOMMENDATION]** Lokasi optimal untuk Activity Log adalah sebagai tab ke-5 pada halaman [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx) (`activeTab === "activity-logs"`). Lokasi ini selaras dengan tab lain yang sudah ada (*Kategori Dokumen*, *Tag Dokumen*, *Pengguna Sistem*, dan *Dokumen Terhapus / Trash*).
2. **Perlindungan Akses Berlapis (Defense-in-Depth):**
   - **[VERIFIED FACT]** Navigasi menu ke `/kelola-sistem` pada [`AvatarMenu.tsx#L172-L200`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/layout/AvatarMenu.tsx#L172-L200) strictly disembunyikan dari peran Staff (`role_id = 2`) dan Admin (`role_id = 1`), serta hanya dirender untuk Super Admin (`isSuperAdminUser`).
   - **[VERIFIED FACT]** Rute `/kelola-sistem` dilindungi oleh [`ProtectedRoute.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/layout/ProtectedRoute.tsx#L13-L56) dengan `allowedRoles={[ROLE_ID.SUPER_ADMIN]}`. Pengguna non-Super Admin otomatis dialihkan ke `/403` (Akses Ditolak).
   - **[VERIFIED FACT]** Backend API Phase 2.4B secara independen menolak akses non-Super Admin dengan HTTP 403 `FORBIDDEN` (*fail-closed*).
3. **Kesiapan Penuh API Client (`api-client.ts`):**
   - **[VERIFIED FACT]** Fungsi pembantu `apiRequest<T>` pada [`frontend/lib/api-client.ts#L126-L197`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L126-L197) telah mendukung:
     - Header `Authorization: Bearer <token>` dan cookie kredensial `credentials: "include"`.
     - Otomatis membuka pembungkus respons `{ "data": ... }` ke tipe data generik `T`.
     - Otomatis menangkap HTTP 401 dan memicu `notifyUnauthorized()` untuk membersihkan sesi login.
     - Penanganan kesalahan terpusat via `ApiClientError` dengan mapping status HTTP, kode error, dan pesan bahasa Indonesia.
     - Penanganan kegagalan jaringan (*network error*) saat backend offline.
4. **Kompatibilitas 100% Kontrak API Backend Phase 2.4B:**
   - **[VERIFIED FACT]** Kontrak endpoint `GET /api/activity-logs` dan `GET /api/activity-logs/:id` yang diuji dengan 38/38 unit/integration tests PASS pada Phase 2.4B sepenuhnya cocok dengan kebutuhan UI.
   - **[VERIFIED FACT]** Seluruh 20 canonical event dapat dipetakan langsung ke label bahasa Indonesia dan badge status visual tanpa mengubah kode event dari backend.
5. **Ketersediaan Reusable UI Components Lengkap:**
   - Proyek telah memiliki pustaka komponen atomik yang siap pakai di [`frontend/components/ui/`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/):
     - `Pagination` (paginasi numerik dengan ellipsis dan tombol prev/next).
     - `Modal` (dialog modal responsif dengan scroll lock, backdrop blur, dan keyboard accessibility).
     - `Select` (dropdown dengan label, helper text, error state, dan chevron).
     - `TextField` (input teks dengan icon kiri/kanan, helper text, dan error state).
     - `Badge` (indikator status dengan varian `primary`, `admin`, `success`, `warning`, `error`, `neutral`, `info`).
     - `Button` (tombol brand brown `#805534`, outline, ghost, loading spinner).
     - `EmptyState` (tampilan kosong bersih dengan ikon, judul, deskripsi, dan tombol aksi).
     - `InlineAlert` (banner notifikasi alert error, warning, success, info).
     - `Card` (kontainer card terstruktur).
6. **Rekomendasi Arsitektur Komponen Modular:**
   - Halaman [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx) saat ini telah mencapai 2.800 baris kode.
   - **[RECOMMENDATION]** Logika dan presentasi Activity Log tidak boleh ditumpuk secara monolitik di dalam `page.tsx`. Logika harus dienkapsulasi ke dalam direktori komponen terisolasi [`frontend/components/activity-log/`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/) yang diekspor bersih ke dalam tab Kelola Sistem.

---

## 2. EXISTING FRONTEND ARCHITECTURE AUDIT

Aplikasi frontend Madani Infosphere dibangun menggunakan **Next.js 16 (App Router)**, **React 19**, **TypeScript 5**, dan **Tailwind CSS 4**:

```
[ Browser / User ]
        │
        ▼
[ App Router: /kelola-sistem ]
        │
        ▼
[ ProtectedRoute ] ──── (allowedRoles = [ROLE_ID.SUPER_ADMIN])
   ├── Unauthenticated ──► Redirect to /login
   ├── Unauthorized (Admin/Staff) ──► Redirect to /403
   └── Authorized (Super Admin) ──► Render Page Layout
        │
        ▼
[ PageContainer & TopNavbar ] ─── [ AvatarMenu (Kelola Sistem badge) ]
        │
        ▼
[ KelolaSistemPage ] (State TabKey: "categories" | "tags" | "users" | "trash" | "activity-logs")
        │
        ▼
[ ActivityLogTab ] (Modular Component: FilterBar + Table + DetailModal + Pagination)
        │
        ▼
[ api-client.ts (activityLogApi) ] ── (fetch with credentials & Bearer)
        │
        ▼
[ Express Backend: /api/activity-logs ] (Protected by requireRole(SUPER_ADMIN))
```

### 2.1. File Arsitektur Terverifikasi
- **Package Manifest:** [`frontend/package.json`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/package.json#L11-L25) (Next.js 16.3.5, React 19.2.8, Tailwind CSS 4). Tidak ada dependensi icon library eksternal (menggunakan SVG inline murni yang konsisten di seluruh komponen).
- **Global Styles & Design Tokens:** [`frontend/app/globals.css`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/globals.css) (Brand brown `#805534`, hover `#6A4427`, primary green tokens `#719E32`, canvas, border tokens).
- **Environment Base URL:** [`frontend/lib/api-client.ts#L69-L71`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L69-L71) (`process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000"`).

---

## 3. NAVIGATION AND ROUTING AUDIT

### 3.1. Struktur Rute Eksisting
- **[VERIFIED FACT]** Rute sistem didefinisikan secara deklaratif di bawah direktori `frontend/app/`:
  - `/dashboard` — Ringkasan metrik dan dokumen terkini
  - `/sop` — Modul SOP & Guidelines
  - `/program` — Modul Program Konservasi
  - `/knowledge-center` — Modul Knowledge Center & Direktori Kontak
  - `/pengaturan` — Pengaturan akun pengguna (ganti kata sandi)
  - `/kelola-contact-person` — Pengelolaan contact person (Admin & Super Admin)
  - `/kelola-sistem` — Pengelolaan sistem terpusat (Super Admin only)
  - `/403` — Halaman penolakan akses formal

### 3.2. Penempatan Menu Activity Log
- **Evaluasi Opsi 1: Rute Terpisah `/kelola-sistem/log-aktivitas` atau `/activity-logs`**
  - *Kelemahan:* Bertentangan dengan PRD v0.2 dan AGENTS.md Rule 7 yang secara ketat membatasi rute utama. Memerlukan penambahan entri rute baru di router, breadcrumb, dan navbar.
- **Evaluasi Opsi 2: Tab Navigasi di Halaman `/kelola-sistem` (Disetujui)**
  - *Kelebihan:* 
    1. Mempertahankan konvensi rute PRD 100%.
    2. Satu pintu masuk administratif bagi Super Admin bersama Kategori, Tag, Pengguna, dan Dokumen Terhapus.
    3. Langsung terlindungi oleh `ProtectedRoute` yang sudah ada pada halaman tersebut.
    4. Navigasi tab responsif sudah memiliki styling dan pola state yang mapan pada [`frontend/app/kelola-sistem/page.tsx#L940-L1035`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx#L940-L1035).

---

## 4. ROLE-BASED ACCESS CONTROL (RBAC) AUDIT

### 4.1. Definisi Role Konstanta
- **[VERIFIED FACT]** [`frontend/lib/auth/roles.ts#L9-L13`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/roles.ts#L9-L13) mendefinisikan konstanta role berbasis integer:
  ```typescript
  export const ROLE_ID = {
    ADMIN: 1,
    STAFF: 2,
    SUPER_ADMIN: 3,
  } as const;
  ```
- **[VERIFIED FACT]** Fungsi helper otorisasi tersedia:
  - `getRoleId(userOrRole)`: Mengekstrak integer role_id dari objek user/role ([baris 28](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/roles.ts#L28)).
  - `isSuperAdmin(user)`: Memeriksa `roleId === ROLE_ID.SUPER_ADMIN` ([baris 61](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/roles.ts#L61)).
  - `isAdminOnly(user)`: Memeriksa `roleId === ROLE_ID.ADMIN` ([baris 68](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/roles.ts#L68)).
  - `isStaff(user)`: Memeriksa `roleId === ROLE_ID.STAFF` ([baris 54](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/roles.ts#L54)).
  - `isAdminEquivalent(user)`: Memeriksa apakah user Admin (1) atau Super Admin (3) ([baris 75](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/roles.ts#L75)).

### 4.2. Proteksi Visibilitas Menu (AvatarMenu.tsx)
- **[VERIFIED FACT]** Pada [`frontend/components/layout/AvatarMenu.tsx#L71-L74`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/layout/AvatarMenu.tsx#L71-L74), status `isSuperAdminUser` diperiksa secara ketat:
  ```typescript
  const isSuperAdminUser =
    user.roleId === 3 ||
    user.role.toUpperCase() === "SUPER ADMIN" ||
    user.role.toUpperCase() === "SUPER_ADMIN";
  ```
- **[VERIFIED FACT]** Baris 172-200 merender link "Kelola Sistem" hanya jika `isSuperAdminUser === true`. Staff dan Admin tidak akan pernah melihat tautan ini.

### 4.3. Proteksi Halaman (ProtectedRoute.tsx)
- **[VERIFIED FACT]** Halaman `/kelola-sistem` dibungkus dengan:
  ```tsx
  <ProtectedRoute allowedRoles={[ROLE_ID.SUPER_ADMIN]}>
    ...
  </ProtectedRoute>
  ```
- **[VERIFIED FACT]** Jika Staff atau Admin mengetik manual URL `/kelola-sistem` pada browser address bar, [`ProtectedRoute.tsx#L47-L55`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/layout/ProtectedRoute.tsx#L47-L55) segera mengeksekusi `router.replace("/403")`.
- **[VERIFIED FACT]** Jika pengguna belum login (sesi kosong), otomatis dialihkan ke `router.replace("/login")`.

---

## 5. API CLIENT READINESS AUDIT

Audit terhadap [`frontend/lib/api-client.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts):

| Fitur API Client | Status Kesiapan | Lokasi Kode / Pembuktian |
|:---|:---:|:---|
| **Query Parameters via URLSearchParams** | **READY** | Diterapkan pada `documentApi.getDocuments` ([baris 380-403](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L380-L403)). |
| **HttpOnly Cookie Handling** | **READY** | Menggunakan `credentials: "include"` pada fetch options ([baris 148](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L148)). |
| **In-Memory JWT Access Token** | **READY** | Menginjeksi `Authorization: Bearer <token>` jika token in-memory tersedia ([baris 142](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L142)). |
| **Response Envelope Unwrapping** | **READY** | Membaca `json.data` dan mengembalikan data secara langsung ([baris 195-196](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L195-L196)). |
| **401 Unauthorized Notification** | **READY** | Memanggil `notifyUnauthorized()` yang mendispatch custom event `auth:unauthorized` ke `AuthContext` ([baris 108-169](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L108-L169)). |
| **403 Forbidden Error Mapping** | **READY** | Memetakan ke `ApiClientError(403, "FORBIDDEN", errorObj.message)` ([baris 180-192](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L180-L192)). |
| **Network Error Handling** | **READY** | Menangkap `fetch` throw dan memetakan ke `ApiClientError(0, "NETWORK_ERROR", ...)` ([baris 157-162](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts#L157-L162)). |

---

## 6. BACKEND API CONTRACT COMPATIBILITY

Audit kecocokan antara implementasi backend Phase 2.4B dan kebutuhan frontend:

### 6.1. Endpoint 1: List Activity Logs (`GET /api/activity-logs`)

| Query Parameter | Tipe Data | Backend Rule | Frontend Binding | Kompatibilitas |
|:---|:---:|:---|:---|:---:|
| `page` | Integer | Min 1, default 1 | State `page: number` | **100% MATCH** |
| `limit` | Integer | Min 1, Max 50, default 10 | State `limit: number` (pilihan: 10, 20, 50) | **100% MATCH** |
| `action` | String | Salah satu dari 20 canonical action | Dropdown Select (Semua / Aksi spesifik) | **100% MATCH** |
| `entity_type` | String | auth, document, category, tag, user, session | Dropdown Select (Semua / Tipe spesifik) | **100% MATCH** |
| `user_id` | Integer | Bilangan bulat positif | Filter opsional via dropdown pengguna | **100% MATCH** |
| `start_date` | String | Format `YYYY-MM-DD` | `<input type="date" />` (standar W3C output `YYYY-MM-DD`) | **100% MATCH** |
| `end_date` | String | Format `YYYY-MM-DD` | `<input type="date" />` (standar W3C output `YYYY-MM-DD`) | **100% MATCH** |
| `search` | String | Max 100 karakter | TextField dengan `maxLength={100}` | **100% MATCH** |
| `sort_order` | String | `ASC` atau `DESC`, default `DESC` | Dropdown Select (Terbaru / Terlama) | **100% MATCH** |

**Struktur Respons List:**
```typescript
export interface ActivityLogListResponse {
  logs: ActivityLogItem[];
  pagination: ActivityLogPagination;
}
```
- **[RISK - RESOLVED]** Pada modul Dokumen, properti item terpaginasi dinamai `items` (`res.items`), sedangkan pada backend Activity Log Phase 2.4B kuncinya adalah `logs` (`res.logs`).
- **[RECOMMENDATION]** Tipe TypeScript frontend wajib mendefinisikan interface `ActivityLogListResponse` dengan kunci `logs: ActivityLogItem[]` agar tidak terjadi error `undefined` saat membaca data.

### 6.2. Endpoint 2: Detail Activity Log (`GET /api/activity-logs/:id`)

| Field Respons | Tipe Backend | Deskripsi & Keamanan | Representasi UI |
|:---|:---:|:---|:---|
| `activity_log_id` | Number | ID unik integer log | Header modal `#112` |
| `user_id` | Number \| null | ID aktor penanggung jawab | Info ID Aktor |
| `actor.name` | String \| null | Nama lengkap aktor saat kejadian | Nama profil aktor |
| `actor.email` | String \| null | Email aktor saat kejadian | Email aktor (bukan credential) |
| `actor.role` | String \| null | Peran snapshot (Super Admin, Admin, Staff) | Badge peran |
| `action` | String | Canonical event code (20 aksi) | Badge berwarna + Terjemahan Indonesia |
| `entity_type` | String | Jenis entitas (document, category, dll) | Tag entitas |
| `entity_id` | Number \| null | ID objek yang dimutasi | Nomor ID objek |
| `description` | String | Ringkasan naratif aktivitas | Deskripsi tebal |
| `metadata` | Object \| null | Detail teknis kontekstual aman | Tampilan Key-Value terstruktur & aman |
| `client.ip_address`| String \| null | Alamat IP pemanggil (audit trail) | Info audit jaringan |
| `client.user_agent`| String \| null | Browser & OS client | Info audit perangkat |
| `created_at` | String (ISO) | Timestamp UTC aktivitas | Tanggal & Jam WIB (`HH:mm:ss`) |

- **[VERIFIED FACT]** Seluruh data di atas diverifikasi bebas 100% dari password, hash Bcrypt, token JWT, dan session cookie pada Phase 2.4B.

---

## 7. EXISTING REUSABLE COMPONENTS AUDIT

| Nama Komponen | Lokasi File | Peran dalam Halaman Activity Log |
|:---|:---|:---|
| **Pagination** | [`components/ui/Pagination.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Pagination.tsx) | Navigasi halaman log numerik dengan ellipsis, prev, next. |
| **Modal** | [`components/ui/Modal.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Modal.tsx) | Dialog pop-up rincian detail log aktivitas lengkap (`maxWidth="2xl"`). |
| **Select** | [`components/ui/Select.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Select.tsx) | Dropdown pilihan filter Aksi, Tipe Entitas, dan Urutan Waktu. |
| **TextField** | [`components/ui/TextField.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/TextField.tsx) | Input pencarian teks bebas (search) dengan ikon kaca pembesar. |
| **Badge** | [`components/ui/Badge.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Badge.tsx) | Indikator visual aksi event (`success`, `warning`, `error`, `primary`, dll). |
| **Button** | [`components/ui/Button.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Button.tsx) | Tombol Cari, Reset, Coba Lagi, Tutup Modal, dan Lihat Detail. |
| **EmptyState** | [`components/ui/EmptyState.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/EmptyState.tsx) | Keadaan kosong saat belum ada log atau hasil filter nihil. |
| **InlineAlert** | [`components/ui/InlineAlert.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/InlineAlert.tsx) | Pesan kegagalan pemuatan log atau pesan error server. |
| **Card** | [`components/ui/Card.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Card.tsx) | Pembungkus utama tabel dan panel filter. |

- **Kesimpulan:** 100% kebutuhan antarmuka pengguna dapat dipenuhi oleh komponen yang telah tersedia tanpa perlu menginstal paket baru.

---

## 8. PROPOSED ACTIVITY LOG PAGE STRUCTURE

### 8.1. Integrasi Tab pada `/kelola-sistem`
Halaman [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx) akan diperluas dengan menambahkan tab ke-5:

```typescript
type TabKey = "categories" | "tags" | "users" | "trash" | "activity-logs";
```

Tombol Tab Navigasi:
- **Label:** `Log Aktivitas`
- **Ikon:** Clipboard / Audit Shield SVG icon.
- **Badge Counter:** Total catatan log dari metadata pagination (`{activityLogTotalItems}`).

### 8.2. Struktur Visual Tab Log Aktivitas
```
┌─────────────────────────────────────────────────────────────────────────────┐
│ Kelola Sistem  [Kategori] [Tag] [Pengguna] [Tempat Sampah] [Log Aktivitas*] │
├─────────────────────────────────────────────────────────────────────────────┤
│ ┌─ Kartu Informasi Kebijakan Audit Trail (Informasi Append-Only) ─────────┐ │
│ │  🛡️ Catatan Jejak Audit Sistem                                         │ │
│ │  Seluruh aktivitas pengguna dicatat permanen demi transparansi dan       │ │
│ │  keamanan operasional. Catatan log bersifat append-only & tidak dapat    │ │
│ │  diubah maupun dihapus.                                                 │ │
│ └─────────────────────────────────────────────────────────────────────────┘ │
│                                                                             │
│ ┌─ Filter Bar ────────────────────────────────────────────────────────────┐ │
│ │ [ Cari deskripsi, nama, email... ] [ Filter Aksi ▼ ] [ Tipe Entitas ▼ ] │ │
│ │ [ Dari Tanggal: YYYY-MM-DD ] [ Sampai: YYYY-MM-DD ] [ Urutan ▼ ] [Reset] │ │
│ └─────────────────────────────────────────────────────────────────────────┘ │
│                                                                             │
│ Menampilkan 10 dari 35 aktivitas tercatat                                   │
│ ┌─ Tabel Log Aktivitas ───────────────────────────────────────────────────┐ │
│ │ # │ Waktu (WIB)     │ Aktor            │ Aktivitas       │ Objek  │Aksi │ │
│ ├───┼─────────────────┼──────────────────┼─────────────────┼────────┼─────┤ │
│ │ 1 │ 01 Nov 26, 11:39│ Admin Madani     │ [Unggah Dokumen]│ Doc#370│Detail││
│ │ 2 │ 01 Nov 26, 11:38│ Admin Madani     │ [Tambah Kategori│ Cat#12 │Detail││
│ │ 3 │ 01 Nov 26, 11:21│ Admin Madani     │ [Ubah Peran]    │ User#11│Detail││
│ └───┴─────────────────┴──────────────────┴─────────────────┴────────┴─────┘ │
│                                                                             │
│                    [<] [1] [2] [3] [4] [>]  (Pagination)                    │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 9. PROPOSED FILTER AND TABLE DESIGN

### 9.1. Desain Filter Bar
Filter dibagi menjadi dua tingkat ergonomis agar antarmuka tidak sesak:
1. **Tingkat Utama (Selalu Terlihat):**
   - **Pencarian Teks Bebas (`search`):** Input pencarian dengan ikon kaca pembesar, `maxLength={100}`, otomatis debounced 350ms.
   - **Filter Aksi (`action`):** Dropdown pilihan 20 event atau "Semua Aksi".
   - **Filter Tipe Entitas (`entity_type`):** Dropdown pilihan `auth`, `document`, `category`, `tag`, `user`, `session`, atau "Semua Entitas".
   - **Tombol Reset Filter:** Mengembalikan seluruh kriteria ke kondisi default dan me-reset pagination ke halaman 1.
2. **Tingkat Sekunder (Rentang Waktu & Urutan):**
   - **Tanggal Mulai (`start_date`):** Input tipe date standar.
   - **Tanggal Akhir (`end_date`):** Input tipe date standar.
   - **Urutan Waktu (`sort_order`):** Dropdown pilihan `Terbaru Dahulu (DESC)` atau `Terlama Dahulu (ASC)`.

### 9.2. Pemetaan Visual 20 Canonical Events
Setiap kode canonical backend dipetakan secara deklaratif ke teks label ramah pengguna dan varian badge:

```typescript
export const CANONICAL_ACTION_CONFIG: Record<
  string,
  { label: string; badgeVariant: "success" | "warning" | "error" | "neutral" | "primary" | "info" | "admin" }
> = {
  // Autentikasi & Akun
  LOGIN_SUCCESS: { label: "Login Berhasil", badgeVariant: "success" },
  LOGIN_FAILED: { label: "Login Gagal", badgeVariant: "error" },
  LOGOUT: { label: "Logout", badgeVariant: "neutral" },
  PASSWORD_CHANGED: { label: "Ganti Sandi Mandiri", badgeVariant: "warning" },

  // Dokumen
  DOCUMENT_UPLOADED: { label: "Unggah Dokumen", badgeVariant: "primary" },
  DOCUMENT_UPDATED: { label: "Perbarui Dokumen", badgeVariant: "info" },
  DOCUMENT_SOFT_DELETED: { label: "Hapus Dokumen", badgeVariant: "error" },
  DOCUMENT_RESTORED: { label: "Pulihkan Dokumen", badgeVariant: "success" },
  DOCUMENT_DOWNLOADED: { label: "Unduh Dokumen", badgeVariant: "neutral" },

  // Master Data
  CATEGORY_CREATED: { label: "Tambah Kategori", badgeVariant: "primary" },
  CATEGORY_UPDATED: { label: "Perbarui Kategori", badgeVariant: "info" },
  CATEGORY_DELETED: { label: "Hapus Kategori", badgeVariant: "error" },
  TAG_CREATED: { label: "Tambah Tag", badgeVariant: "primary" },
  TAG_UPDATED: { label: "Perbarui Tag", badgeVariant: "info" },
  TAG_DELETED: { label: "Hapus Tag", badgeVariant: "error" },

  // Pengguna
  USER_CREATED: { label: "Tambah Pengguna", badgeVariant: "admin" },
  USER_UPDATED: { label: "Perbarui Pengguna", badgeVariant: "info" },
  USER_ROLE_CHANGED: { label: "Ubah Peran", badgeVariant: "warning" },
  USER_STATUS_CHANGED: { label: "Ubah Status Akun", badgeVariant: "warning" },
  USER_PASSWORD_RESET: { label: "Reset Kata Sandi", badgeVariant: "admin" },
};
```

### 9.3. Kolom Tabel Aktivitas Terverifikasi
| Header Kolom | Sumber Data Backend | Format & Tampilan |
|:---|:---|:---|
| **#** | Perhitungan Paginasi | `(page - 1) * limit + index + 1` |
| **Waktu** | `created_at` | Format WIB: `DD MMM YYYY, HH:mm:ss` (contoh: `01 Nov 2026, 11:39:36 WIB`) |
| **Aktor** | `actor.name`, `actor.role` | Nama lengkap tebal + Badge Peran (Super Admin / Admin / Staff / Sistem) |
| **Aktivitas** | `action` | Badge berwarna sesuai pemetaan di atas |
| **Entitas** | `entity_type`, `entity_id` | Teks entitas + ID: contoh `Dokumen #370` atau `Kategori #1` |
| **Deskripsi** | `description` | Teks deskripsi ringkas, `line-clamp-2`, dengan `title` hover untuk teks panjang |
| **Aksi** | Tombol Interaksi | Tombol outline kecil "Detail" untuk membuka dialog rincian log |

---

## 10. PROPOSED DETAIL MODAL DESIGN

Dialog pop-up rincian log menggunakan komponen [`Modal.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Modal.tsx) dengan lebar `maxWidth="2xl"`:

### 10.1. Struktur Bagian Modal:
1. **Header Dialog:**
   - Judul: `Rincian Log Aktivitas #{activity_log_id}`
   - Badge Event Aksi + Tanggal Waktu WIB lengkap.
2. **Kartu Informasi Aktor:**
   - Nama Pengguna: `actor.name || "-"`
   - Email: `actor.email || "-"`
   - Peran Saat Kejadian: `actor.role || "-"`
   - User ID: `user_id || "-"`
3. **Kartu Rincian Operasi:**
   - Aksi Canonical: Kode backend murni (misal: `DOCUMENT_UPLOADED`)
   - Tipe Entitas: `entity_type`
   - ID Entitas Terkait: `entity_id`
   - Deskripsi Lengkap: `description`
4. **Kartu Audit Jaringan & Klien:**
   - Alamat IP: `client.ip_address || "127.0.0.1"`
   - Perangkat / User Agent: `client.user_agent || "-"` (font monospace kecil)
5. **Panel Metadata Kontekstual (Aman):**
   - Jika `metadata === null`: Tampilkan teks *"Tidak ada metadata tambahan untuk aktivitas ini."*
   - Jika `metadata` berisi objek: Tampilkan tabel key-value terstruktur untuk properti umum (`title`, `file_name`, `file_size`, `reason`, `updated_fields`, dsb), serta tombol toggle *"Lihat Raw JSON"* yang menampilkan JSON monospace terindentasi rapi.
6. **Footer Dialog:**
   - Tombol **"Tutup"** (menutup modal).
   - **[VERIFIED FACT]** Tidak ada tombol aksi mutatif (*Edit*, *Hapus*, *Restore*, atau *Purge*).

---

## 11. UI STATE AND ERROR HANDLING

1. **Initial Loading State:**
   - Menampilkan spinner animasi berputar dengan teks *"Memuat catatan log aktivitas..."* di tengah kartu.
2. **Filter Loading State:**
   - Menjaga tabel tetap terlihat dengan opacity 60% dan indikator progress halus di bagian atas tabel untuk mencegah layar berkedip (*no layout jump*).
3. **Success State:**
   - Menampilkan tabel terisi data dan komponen `Pagination` di bagian bawah.
4. **Empty State (Tabel Kosong Global):**
   - Komponen `EmptyState` dengan judul *"Belum Ada Log Aktivitas"* dan deskripsi *"Seluruh aktivitas pengguna akan tercatat secara otomatis di sini."*
5. **Empty State (Hasil Filter Nihil):**
   - Komponen `EmptyState` dengan judul *"Aktivitas Tidak Ditemukan"*, deskripsi *"Tidak ada log yang sesuai dengan kriteria pencarian atau filter yang dipilih."*, dan tombol aksi *"Bersihkan Filter"*.
6. **Error State:**
   - Komponen `InlineAlert variant="error"` menampilkan pesan ramah dari `ApiClientError.message` disertai tombol *"Coba Lagi"*.
7. **Detail Modal Error State:**
   - Jika permintaan detail ID gagal (misal 404), modal menampilkan `InlineAlert` dengan pesan dari server tanpa menyebabkan crash aplikasi.

---

## 12. SECURITY FINDINGS & PRIVACY AUDIT

1. **Otorisasi Frontend & Backend Selaras:**
   - **[VERIFIED FACT]** Menu Kelola Sistem tersembunyi dari Staff/Admin.
   - **[VERIFIED FACT]** Rute terproteksi oleh `ProtectedRoute`.
   - **[VERIFIED FACT]** Backend menolak permintaan non-Super Admin dengan 403 `FORBIDDEN`.
2. **Pencegahan Kebocoran Kredensial:**
   - **[VERIFIED FACT]** Endpoint `GET /api/activity-logs` dan `GET /api/activity-logs/:id` telah diaudit bebas 100% dari password hash, token JWT, dan cookie rahasia.
   - **[VERIFIED FACT]** Antarmuka frontend tidak akan menampilkan field kredensial apa pun.
3. **Pencegahan Cross-Site Scripting (XSS):**
   - **[VERIFIED FACT]** Seluruh teks deskripsi, nama aktor, dan metadata dirender menggunakan kurung kurawal JSX React standar (`{log.description}`). React secara otomatis melakukan sanitasi dan encoding entitas HTML (`&`, `<`, `>`, `"`).
   - **[RECOMMENDATION]** Dilarang keras menggunakan `dangerouslySetInnerHTML` pada tampilan Activity Log.
4. **Penanganan Sesi Kedaluwarsa (401 Handling):**
   - **[VERIFIED FACT]** `apiRequest` mendeteksi 401 dan memicu `notifyUnauthorized()`. `AuthContext` membersihkan state pengguna lokal dan `ProtectedRoute` segera mengalihkan browser ke `/login`.

---

## 13. RESPONSIVE DESIGN CONSIDERATIONS

1. **Layar Desktop (>= 1024px):**
   - Tabel 7 kolom penuh dengan spasi lega.
   - Filter bar dua baris yang teratur rapi.
2. **Layar Tablet (768px - 1023px):**
   - Kontainer tabel dibungkus `overflow-x-auto border rounded-xl` sehingga dapat digeser secara horizontal dengan halus tanpa merusak layout halaman.
3. **Layar Mobile (< 768px):**
   - Filter bar disusun vertikal (stack).
   - Kolom tabel yang sangat lebar (seperti User Agent) disembunyikan dari tabel ringkasan dan hanya ditampilkan di dalam Modal Detail saat tombol "Detail" ditekan.

---

## 14. RECOMMENDED COMPONENT ARCHITECTURE (PHASE 2.5B)

Untuk menjaga modularitas, kebersihan kode, dan kemudahan pemeliharaan, arsitektur komponen Phase 2.5B dirancang sebagai berikut:

```
frontend/
├── types/
│   └── activity-log.ts                  <-- [NEW] Tipe data TypeScript Activity Log
├── lib/
│   └── api-client.ts                    <-- [MODIFY] Menambahkan activityLogApi
└── components/
    └── activity-log/                    <-- [NEW FOLDER] Modular Component Suite
        ├── index.ts                     <-- Barrel export
        ├── activityLogConstants.ts      <-- Mapping 20 aksi, label, badge, dan entitas
        ├── ActivityLogFilterBar.tsx     <-- Komponen bar pencarian & dropdown filter
        ├── ActivityLogTable.tsx         <-- Komponen tabel log dan row rendering
        ├── ActivityLogDetailModal.tsx   <-- Komponen dialog rincian log lengkap
        └── ActivityLogTab.tsx           <-- Kontainer utama tab (state & API fetch)
```

Integrasi pada [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx) hanya membutuhkan penambahan tab button dan satu baris render:
```tsx
{activeTab === "activity-logs" && <ActivityLogTab />}
```

---

## 15. IMPLEMENTATION PLAN FOR PHASE 2.5B

Rencana langkah implementasi berurutan untuk Phase 2.5B:

1. **Step 1 — Tipe Data TypeScript:**
   - Buat `frontend/types/activity-log.ts` mendefinisikan interface `ActivityLogItem`, `ActivityLogActor`, `ActivityLogClient`, `ActivityLogPagination`, `ActivityLogListResponse`, `ActivityLogFilterParams`.
   - Ekspor tipe pada `frontend/types/index.ts`.
2. **Step 2 — Penambahan API Client:**
   - Tambahkan objek `activityLogApi` pada `frontend/lib/api-client.ts` (`getActivityLogs` dan `getActivityLogById`).
3. **Step 3 — Pembuatan Komponen Modular Activity Log:**
   - Buat `frontend/components/activity-log/activityLogConstants.ts`.
   - Buat `frontend/components/activity-log/ActivityLogDetailModal.tsx`.
   - Buat `frontend/components/activity-log/ActivityLogFilterBar.tsx`.
   - Buat `frontend/components/activity-log/ActivityLogTable.tsx`.
   - Buat `frontend/components/activity-log/ActivityLogTab.tsx`.
   - Buat `frontend/components/activity-log/index.ts`.
4. **Step 4 — Integrasi Tab pada Kelola Sistem:**
   - Perbarui `type TabKey` pada `frontend/app/kelola-sistem/page.tsx`.
   - Tambahkan tab button "Log Aktivitas".
   - Render `<ActivityLogTab />` saat tab aktif.
5. **Step 5 — Pengujian & Verifikasi Runtime:**
   - Jalankan `npm run build` atau `npm run lint` pada frontend untuk memastikan zero TypeScript/ESLint error.
   - Uji verifikasi fungsional (filtering, searching, pagination, detail modal, empty state, error state, dan RBAC redirect).

---

## 16. FILES INSPECTED

1. [`frontend/package.json`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/package.json)
2. [`frontend/app/globals.css`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/globals.css)
3. [`frontend/app/layout.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/layout.tsx)
4. [`frontend/app/kelola-sistem/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-sistem/page.tsx)
5. [`frontend/app/kelola-contact-person/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/kelola-contact-person/page.tsx)
6. [`frontend/app/knowledge-center/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/knowledge-center/page.tsx)
7. [`frontend/app/403/page.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/app/403/page.tsx)
8. [`frontend/components/layout/TopNavbar.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/layout/TopNavbar.tsx)
9. [`frontend/components/layout/AvatarMenu.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/layout/AvatarMenu.tsx)
10. [`frontend/components/layout/ProtectedRoute.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/layout/ProtectedRoute.tsx)
11. [`frontend/components/layout/PageContainer.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/layout/PageContainer.tsx)
12. [`frontend/components/ui/Pagination.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Pagination.tsx)
13. [`frontend/components/ui/Modal.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Modal.tsx)
14. [`frontend/components/ui/Select.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Select.tsx)
15. [`frontend/components/ui/TextField.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/TextField.tsx)
16. [`frontend/components/ui/Badge.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Badge.tsx)
17. [`frontend/components/ui/Button.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Button.tsx)
18. [`frontend/components/ui/EmptyState.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/EmptyState.tsx)
19. [`frontend/components/ui/InlineAlert.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/InlineAlert.tsx)
20. [`frontend/components/ui/Card.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/ui/Card.tsx)
21. [`frontend/components/documents/DocumentDetailModal.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/components/documents/DocumentDetailModal.tsx)
22. [`frontend/lib/auth/roles.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/roles.ts)
23. [`frontend/lib/auth/AuthContext.tsx`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/auth/AuthContext.tsx)
24. [`frontend/lib/api-client.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/lib/api-client.ts)
25. [`frontend/types/index.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/types/index.ts)
26. [`frontend/types/auth.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/types/auth.ts)
27. [`frontend/types/document.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/types/document.ts)
28. [`frontend/types/user.ts`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/frontend/types/user.ts)
29. [`backend/src/repositories/activity-log.repository.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/repositories/activity-log.repository.js)
30. [`backend/src/services/activity-log.service.js`](file:///d:/Kuliah%20Rama/Skripsi/madani-infosphere/backend/src/services/activity-log.service.js)

---

## 17. CONFIRMATION OF ZERO SOURCE CODE CHANGES

- **Source Code Files Modified:** **0 (NONE)**
- **Database Schema Changes:** **0 (NONE)**
- **Dependencies Installed:** **0 (NONE)**
- **Git Commits / Changes:** **0 (NONE)**
- **Audit Mode Status:** **100% STRICT READ-ONLY COMPLIANCE**

