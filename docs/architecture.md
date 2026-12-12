# Arsitektur Sistem Lini Produk Pemesanan Restoran WarungKu

**Tanggal**: 12 Desember 2026  
**Penulis**: Mohammad Rijal  
**Dokumen Acuan**: `docs/SRS.pdf` (SRS Lini Produk Pemesanan Restoran WarungKu)

---

## 1. Pendahuluan & Prinsip Arsitektur

WarungKu adalah lini produk perangkat lunak (*Software Product Line*, SPL) untuk pemesanan dan pembayaran di usaha kuliner kecil di Indonesia (warung, kafe, dan *cloud kitchen*). Sistem dirancang sebagai **Simple Modular Monolith** dengan pendekatan *single-tenant instance* per outlet di cloud. Fitur aktif ditentukan oleh file konfigurasi produk (`product-config.json`) yang dibaca saat aplikasi dinyalakan.

### 1.1 Prinsip-Prinsip Utama Arsitektur

1. **Feature-Driven Modular Architecture (NFR-09)**: Fitur opsional diisolasi penuh ke dalam modul tersendiri (`src/modules/<feature>`). Setiap modul mendaftarkan route, komponen antarmuka, dan skema data terkait hanya jika fitur tersebut diaktifkan.
2. **Zero-Leaked Inactive Features (FR-CFG-02)**: Layar, menu, dan endpoint API milik fitur yang tidak dipilih akan disembunyikan. Endpoint API dari fitur non-aktif secara otomatis mengembalikan respons `404 Not Found`.
3. **Fail-Fast Configuration Validation (FR-CFG-01)**: Saat aplikasi dinyalakan (*startup*), engine validator memeriksa file konfigurasi terhadap model fitur dan 4 batasan logika lintas-pohon (C1–C4). Jika melanggar, aplikasi berhenti dan menampilkan pesan kesalahan spesifik.
4. **Real-Time Event Broadcast (NFR-02)**: Menggunakan *Server-Sent Events* (SSE) pada endpoint `GET /api/events` untuk mendorong pembaruan status pesanan ke Layar Kasir dan Layar Dapur dalam waktu kurang dari 5 detik.
5. **Exact Financial & Data Integrity (NFR-08)**: Semua nilai mata uang rupiah disimpan dan dihitung sebagai *Integer* (bilangan bulat tanpa desimal). Total harga selalu dihitung ulang di server.

---

## 2. Gambaran Umum Sistem (High-Level Architecture)

```
                                  +--------------------------------------------------------+
                                  |                     CLIENT LAYER                       |
                                  +--------------------------------------------------------+
                                  |                                                        |
       [ Pelanggan (Public) ]     |       [ Kasir / Staf Dapur / Pemilik (Staf UI) ]       |
                 |                |                            |                           |
                 v                |                            v                           |
    +------------------------+    |              +---------------------------+             |
    |  Halaman Pesan Mandiri |    |              |  React + Vite + Tailwind  |             |
    |  (QR Code - No Auth)   |    |              | (SPA dengan Feature Gates)|             |
    +------------------------+    |              +---------------------------+             |
                 |                +----------------------------|---------------------------+
                 |                                             |
                 +----------------------+  +-------------------+
                                        |  | HTTPS (JSON / REST API & SSE)
                                        v  v
+--------------------------------------------------------------------------------------------------+
|                                      BACKEND CORE (Node.js 20 LTS + Express)                     |
+--------------------------------------------------------------------------------------------------+
|                                                                                                  |
|  +--------------------------------------------------------------------------------------------+  |
|  | Config Bootstrapper & Feature Validator Engine (Memeriksa batasan C1 - C4 saat startup)    |  |
|  +--------------------------------------------------------------------------------------------+  |
|                                                                                                  |
|  +--------------------------------------------------------------------------------------------+  |
|  | Router & Feature Gate Middleware (Mengembalikan 404 jika modul fitur non-aktif)              |  |
|  | Auth & RBAC Middleware (JWT Session & Handshake Role: OWNER, CASHIER, KITCHEN)               |  |
|  +--------------------------------------------------------------------------------------------+  |
|                                                                                                  |
|  +--------------------------------------------------------------------------------------------+  |
|  | CORE MODULES (Inti - Wajib untuk Semua Produk)                                              |  |
|  |  - Auth & User Module       - Order Engine & Daily Code Reset                              |  |
|  |  - Core Menu Module         - Payment Module & Receipt Generator                           |  |
|  |  - Core Sales Report Engine - SSE Event Broadcaster                                        |  |
|  +--------------------------------------------------------------------------------------------+  |
|                                                                                                  |
|  +--------------------------------------------------------------------------------------------+  |
|  | OPTIONAL MODULES (Diaktifkan Dinamis Berdasarkan Config)                                    |  |
|  |  - modules/categories       - modules/kds (Layar Dapur)                                   |  |
|  |  - modules/item-options     - modules/loyalty (Poin Loyalitas & Potongan Harga)             |  |
|  |  - modules/table-mgmt       - modules/csv-export (Ekspor Laporan CSV)                      |  |
|  |  - modules/qr-self-order                                                                   |  |
|  +--------------------------------------------------------------------------------------------+  |
|                                                                                                  |
+--------------------------------------------------------------------------------------------------+
                                                 |
                                                 v
                               +----------------------------------+
                               |     DATA & STORAGE LAYER         |
                               +----------------------------------+
                               | Managed PostgreSQL 15            |
                               | (Diakses via Prisma ORM)         |
                               +----------------------------------+
```

---

## 3. Pemodelan Variabilitas & Configuration Engine (SPL Engine)

### 3.1 Model Fitur & Batasan Lintas-Pohon (Cross-Tree Constraints)

Model variabilitas WarungKu terdiri dari **27 fitur** (5 fitur tingkat atas wajib, 1 opsional, dan 4 batasan lintas-pohon).

| ID Batasan | Formula Logika | Alasan & Dampak |
| :--- | :--- | :--- |
| **C1** | $\text{DineIn} \implies \text{TableManagement}$ | Pesanan makan di tempat wajib terhubung ke sebuah meja (FR-ORD-05). |
| **C2** | $\text{QRSelfOrder} \implies \text{DineIn}$ | Kode QR mengenali meja, sehingga pesanan mandiri selalu merupakan makan di tempat. |
| **C3** | $\text{PayLater} \implies \text{DineIn}$ | Hanya pelanggan yang makan di tempat yang dapat membayar setelah makan. |
| **C4** | $\neg(\text{Delivery} \land \text{PayLater})$ | Pesanan pesan antar keluar dari outlet, sehingga wajib dibayar di awal. |

### 3.2 Contoh Konfigurasi Produk

1. **P1 (Warung Basic)**: Kanal Bawa Pulang, Tunai, Bayar di Awal, Tanpa Meja/Dapur/Loyalitas.
2. **P2 (Kafe Dine-in)**: Makan di Tempat & Bawa Pulang, Manajemen Meja, Pesan Mandiri QR, Layar Dapur, Bayar di Akhir, Poin Loyalitas, Tunai & QRIS.
3. **P3 (Cloud Kitchen)**: Bawa Pulang & Pesan Antar, Layar Dapur, Tunai & QRIS & Transfer Bank, Bayar di Awal, Ekspor CSV, Bahasa Inggris.

---

## 4. Struktur Modul & Kode (Project Layout)

```text
warungku/
├── config/
│   ├── feature-model.json         # Definisi aturan FODA & batasan C1-C4
│   └── product-config.json        # Konfigurasi aktif per instalasi outlet
├── src/
│   ├── core/                      # Fitur Inti (Wajib di Semua Produk)
│   │   ├── auth/                  # Login, JWT, Hash Password (bcrypt/argon2)
│   │   ├── config/                # Loader & Feature Validator Engine (FR-CFG-01)
│   │   ├── middleware/            # FeatureGate, RBAC, ErrorHandler
│   │   ├── events/                # Event Emitter & SSE Manager (GET /api/events)
│   │   ├── menu/                  # Pengelolaan MenuItem & Status SoldOut
│   │   ├── order/                 # Siklus Hidup Order (NEW -> PREPARING -> READY -> COMPLETED)
│   │   ├── payment/               # Pembayaran Tunai, Struk Digital
│   │   ├── report/                # Laporan Penjualan Harian
│   │   └── user/                  # Manajemen Akun Staf
│   ├── modules/                   # Optional Feature Modules (Variabilitas NFR-09)
│   │   ├── categories/            # Kategori Menu (FR-MENU-03)
│   │   ├── item-options/          # OptionGroup & OptionChoice (FR-MENU-04)
│   │   ├── table-mgmt/            # Manajemen Meja & Status (FR-TBL-01,02)
│   │   ├── qr-self-order/         # Halaman Mandiri Pelanggan (FR-QR-01..03)
│   │   ├── kds/                   # Layar Dapur (FR-KDS-01,02)
│   │   ├── loyalty/               # Poin Loyalitas & Redemptions (FR-LOY-01..03)
│   │   └── csv-export/            # Ekspor Laporan CSV (FR-REP-03)
│   ├── i18n/                      # File Kamus Bahasa (id.json, en.json)
│   └── database/                  # Skema Prisma & Migrasi
```

---

## 5. Model Data & Skema Basis Data

Satu instalasi pelayani satu outlet. Basis data menggunakan **PostgreSQL 15** dengan ORM **Prisma**.

### 5.1 Skema Prisma (UML Domain Model Realization)

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

// ------------------------------------------------------
// ENUMERASI
// ------------------------------------------------------
enum Role {
  OWNER
  CASHIER
  KITCHEN
}

enum Channel {
  DINE_IN
  TAKEAWAY
  DELIVERY
}

enum OrderStatus {
  NEW
  PREPARING
  READY
  COMPLETED
  CANCELLED
}

enum PaymentMethod {
  CASH
  QRIS
  BANK_TRANSFER
}

// ------------------------------------------------------
// CORE MODELS (Inti)
// ------------------------------------------------------
model Outlet {
  id           String   @id @default(uuid())
  name         String
  address      String
  qrisImage    String?
  bankAccount  String?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}

model Staff {
  id           String   @id @default(uuid())
  name         String
  email        String   @unique
  passwordHash String
  roles        Role[]
  active       Boolean  @default(true)
  createdAt    DateTime @default(now())
}

model MenuItem {
  id          Int         @id @default(autoincrement())
  name        String
  price       Int         // IDR bulat
  description String?
  photoUrl    String?
  soldOut     Boolean     @default(false)
  
  categoryId  Int?
  category    Category?   @relation(fields: [categoryId], references: [id], onDelete: SetNull)
  
  optionGroups OptionGroup[]
  orderItems   OrderItem[]
}

model Order {
  id           Int          @id @default(autoincrement())
  code         String       // Kode harian unik (misal: "A-023", reset harian)
  channel      Channel
  status       OrderStatus  @default(NEW)
  customerName String?
  cancelReason String?
  total        Int          // Total perhitungan server
  createdAt    DateTime     @default(now())

  // Relasi opsional berdasarkan fitur yang dipilih
  tableId      Int?
  table        DiningTable?  @relation(fields: [tableId], references: [id])
  deliveryInfo DeliveryInfo?
  customerId   Int?
  customer     Customer?     @relation(fields: [customerId], references: [id])

  orderItems   OrderItem[]
  payments     Payment[]
}

model OrderItem {
  id          Int      @id @default(autoincrement())
  orderId     Int
  order       Order    @relation(fields: [orderId], references: [id], onDelete: Cascade)
  menuItemId  Int
  menuItem    MenuItem @relation(fields: [menuItemId], references: [id])
  quantity    Int
  unitPrice   Int      // Snapshot harga menu + opsi saat dipesan
  note        String?
}

model Payment {
  id           Int           @id @default(autoincrement())
  orderId      Int
  order        Order         @relation(fields: [orderId], references: [id], onDelete: Cascade)
  method       PaymentMethod
  amount       Int
  cashReceived Int?
  senderName   String?
  paidAt       DateTime      @default(now())
}

// ------------------------------------------------------
// OPTIONAL FEATURE MODELS
// ------------------------------------------------------
model Category {
  id        Int        @id @default(autoincrement())
  name      String
  sortOrder Int        @default(0)
  items     MenuItem[]
}

model OptionGroup {
  id          Int            @id @default(autoincrement())
  name        String
  multiChoice Boolean        @default(false)
  required    Boolean        @default(false)
  menuItemId  Int
  menuItem    MenuItem       @relation(fields: [menuItemId], references: [id], onDelete: Cascade)
  choices     OptionChoice[]
}

model OptionChoice {
  id            Int         @id @default(autoincrement())
  name          String
  priceDelta    Int         @default(0)
  optionGroupId Int
  optionGroup   OptionGroup @relation(fields: [optionGroupId], references: [id], onDelete: Cascade)
}

model DiningTable {
  id       Int     @id @default(autoincrement())
  number   Int     @unique
  seats    Int
  qrToken  String  @unique
  orders   Order[]
}

model DeliveryInfo {
  id            Int    @id @default(autoincrement())
  orderId       Int    @unique
  order         Order  @relation(fields: [orderId], references: [id], onDelete: Cascade)
  recipientName String
  phone         String
  address       String
  fee           Int
}

model Customer {
  id        Int          @id @default(autoincrement())
  name      String
  phone     String       @unique
  points    Int          @default(0)
  orders    Order[]
  entries   PointEntry[]
}

model PointEntry {
  id         Int      @id @default(autoincrement())
  customerId Int
  customer   Customer @relation(fields: [customerId], references: [id], onDelete: Cascade)
  points     Int      // Nilai positif (+) saat didapat, negatif (-) saat ditukar
  reason     String
  createdAt  DateTime @default(now())
}
```

---

## 6. Alur Real-Time SSE (Server-Sent Events)

Untuk memenuhi target pembaharuan layar **< 5 detik (NFR-02)** tanpa overhead kompleksitas WebSocket dua arah:
1. Layar Papan Pesanan Staf dan Layar Dapur membuka koneksi SSE ke `GET /api/events`.
2. Ketika ada transaksi baru (`POST /api/orders`) atau perubahan status pesanan (`POST /api/orders/{id}/status`), Event Emitter internal memicu pembaruan.
3. Server mem-broadcast pesan JSON ke seluruh client staf yang terhubung.

```text
[ Client Layar Staf / Dapur ] <---( SSE Event Stream )--- [ Event Broadcaster ]
                                                                 ^
                                                                 | (Emit 'order_updated')
[ API Handler ] ----------------( Mutation Event )---------------+
```

---

## 7. Keamanan & RBAC (Role-Based Access Control)

1. **Staf Authentication (NFR-06)**: Login staf via `/api/auth/login`. Kata sandi di-hash menggunakan **bcrypt** / **argon2**. Sesi berakhir setelah **12 jam**.
2. **Autorisasi Peran (FR-USR-02)**:
   - `OWNER`: Akses penuh (Pengaturan menu, outlet, staf, dan laporan penjualan).
   - `CASHIER`: Mencatat pesanan, mengubah item pesanan `NEW`, mencatat pembayaran, membatalkan pesanan.
   - `KITCHEN`: Memajukan status pesanan dari `NEW` $\to$ `PREPARING` $\to$ `READY`.
3. **Pesan Mandiri QR (NFR-07)**: Endpoint `/api/public/tables/{token}/*` dapat diakses publik tanpa login, hanya diizinkan membaca menu meja tersebut dan membuat pesanan baru untuk meja itu saja.

---

## 8. Pemetaan Endpoint REST API & Matriks Keterlacakan

| Metode | Path | Peran | Fitur Terkait | Deskripsi |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/login` | Publik | Inti | Login dan memulai sesi staf |
| `GET` | `/api/config` | Semua staf | Inti | Mengambil fitur aktif dan konfigurasi outlet |
| `GET`, `POST` | `/api/menu-items` | Baca: Staf, Tulis: Pemilik | Inti | Mengelola item menu |
| `PATCH`, `DELETE` | `/api/menu-items/{id}` | Pemilik, Kasir (tandai habis) | Inti | Mengubah/menghapus/menandai habis item menu |
| `GET`, `POST` | `/api/categories` | Pemilik | Kategori Menu | Mengelola kategori menu |
| `GET`, `POST` | `/api/menu-items/{id}/option-groups` | Pemilik | Opsi Item | Mengelola grup opsi dan pilihannya |
| `GET`, `POST` | `/api/orders` | Kasir | Inti | Melihat dan membuat pesanan |
| `PATCH` | `/api/orders/{id}` | Kasir | Inti | Mengubah item pesanan (status `NEW`) |
| `POST` | `/api/orders/{id}/status` | Kasir, Dapur | Inti | Memajukan status atau membatalkan pesanan |
| `POST` | `/api/orders/{id}/payments` | Kasir | Inti | Mencatat pembayaran |
| `GET` | `/api/events` | Semua staf | Inti | Stream SSE untuk perubahan pesanan |
| `GET`, `POST` | `/api/tables` | Baca: Kasir, Tulis: Pemilik | Manajemen Meja | Mengelola meja dan statusnya |
| `GET` | `/api/public/tables/{token}/menu` | Publik | Pesan Mandiri QR | Mengambil menu untuk halaman QR meja |
| `POST` | `/api/public/tables/{token}/orders` | Publik | Pesan Mandiri QR | Mengirim pesanan mandiri pelanggan |
| `GET` | `/api/customers?phone=` | Kasir | Poin Loyalitas | Mencari pelanggan dan poinnya |
| `GET` | `/api/reports/sales` | Pemilik | Inti | Mengambil laporan penjualan harian |
| `GET` | `/api/reports/orders.csv` | Pemilik | Ekspor CSV | Mengekspor laporan transaksi ke CSV |
| `GET`, `POST` | `/api/users` | Pemilik | Inti | Mengelola akun staf |

---

## 9. Pengujian & Deployment Pipeline (NFR-10, NFR-11)

1. **Pengujian Otomatis**:
   - **Vitest**: Uji unit logika bisnis (total order, poin, status transition) dan uji integrasi API dengan target cakupan baris minimal **70%**.
   - **Playwright**: Uji end-to-end (E2E) antarmuka berdasarkan skenario Gherkin (Bahasa Indonesia `# language: id`).
2. **CI/CD & Deployment**:
   - Automated pipeline via **GitHub Actions** yang melakukan pengujian otomatis pada setiap push ke cabang utama.
   - Aplikasi dikemas dalam Docker container dan di-deploy ke layanan cloud container (Google Cloud Run / Render / Railway) dengan basis data PostgreSQL terkelola.
   - Pengembang dapat menjalankan environment lokal lengkap menggunakan `docker compose up`.
