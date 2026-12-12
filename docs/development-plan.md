# Rencana Pengembangan Bertahap (Phased Development Plan) — WarungKu SPL

**Tanggal**: 12 Desember 2026  
**Penulis**: Mohammad Rijal  
**Dokumen Acuan**: `docs/SRS.pdf`, `docs/architecture.md`, `docs/api-spec.md`

---

## 1. Prinsip Pengujian & Verifikasi Per Iterasi

Sesuai dengan kebutuhan non-fungsional **NFR-10** (*Cakupan uji otomatis minimal 70% pada logika inti*) dan **NFR-09/FR-CFG-02** (*Zero feature leakage*), **setiap iterasi pengembangan mencakup kegiatan pengujian dan verifikasi otomatis**:

1. **Uji Unit & Integrasi API (Vitest)**: Setiap endpoint baru atau logika bisnis baru wajib disertai pengujian otomatis unit/API.
2. **Uji End-to-End / Acceptance (Playwright)**: Skenario utama diuji menggunakan Playwright dengan skenario bergaya Gherkin (`# language: id`).
3. **Verifikasi Konfigurasi Produk**: Setiap fitur baru diuji untuk memastikan endpoint dan layar terkait mengembalikan `404 Not Found` atau tersembunyi pada konfigurasi produk yang tidak memilih fitur tersebut.

---

## 2. Pemetaan Milestone & Target Rilis Produk

| Milestone | Iterasi Target | Produk Target | Deskripsi Utama |
| :--- | :--- | :--- | :--- |
| **Milestone 1** | **Iterasi 1 – 4** | **P1 (Warung Basic)** | Fondasi dasar, Otentikasi Staf, Menu Inti, Pemesanan Bawa Pulang, Pembayaran Tunai, Bayar di Awal, Laporan Penjualan Harian. |
| **Milestone 2** | **Iterasi 5 – 6** | **P2 (Kafe Dine-in)** | Makan di Tempat, Manajemen Meja, Layar Dapur (KDS), Pesan Mandiri QR, Bayar di Akhir, QRIS, Poin Loyalitas. |
| **Milestone 3** | **Iterasi 7** | **P3 (Cloud Kitchen)** | Pesan Antar, Transfer Bank, Ekspor CSV, Kategori Menu, Opsi Item, Lokalisasi Bahasa Inggris. |
| **Milestone 4** | **Iterasi 8** | **SPL Final Release** | Pengujian otomatis lintas 3 konfigurasi (P1, P2, P3), Verifikasi NFR (Kinerja, Coverage, Fail-Fast), & Demo Akhir. |

---

## 3. Rincian Pekerjaan Per Iterasi (8 Iterasi @ 2 Minggu)

### 🏆 MILESTONE 1: Fondasi Inti & Rilis Produk P1 (Warung Basic) — [Iterasi 1 – 4]

#### 🔹 Iterasi 1: Persiapan Fondasi, Domain Model, & Config Engine
* **Tugas Pengembangan**:
  1. Setup monorepo Node.js 20 LTS (TypeScript, Express) & React Vite SPA (Tailwind CSS).
  2. Setup basis data PostgreSQL 15 & ORM Prisma untuk tabel kelas inti (`Outlet`, `Staff`, `MenuItem`, `Order`, `OrderItem`, `Payment`).
  3. Implementasi `Config Loader & Feature Validator Engine` (FR-CFG-01) untuk memeriksa batasan C1–C4 saat startup.
  4. Setup CI/CD pipeline dengan GitHub Actions & Docker Compose lokal (NFR-11).
* **Pengujian & Verifikasi**:
  - **Uji Unit**: Test suite untuk validator batasan C1–C4 (memastikan aplikasi menolak konfigurasi tidak valid).
  - **Uji CI/CD**: Verifikasi `docker compose up` dan jalannya pipeline CI/CD pada repository.
* **Kebutuhan Terpenuhi**: `FR-CFG-01`, `NFR-08`, `NFR-09`, `NFR-11`.

#### 🔹 Iterasi 2: Autentikasi Staf, Manajemen Pengguna & Menu Inti
* **Tugas Pengembangan**:
  1. Implementasi `POST /api/auth/login` (FR-USR-01) dengan hash password **bcrypt/argon2** & token JWT 12 jam (NFR-06).
  2. Implementasi RBAC Middleware untuk proteksi endpoint berdasarkan peran (`OWNER`, `CASHIER`, `KITCHEN`) (FR-USR-02).
  3. Implementasi CRUD Menu Inti (`GET, POST, PATCH, DELETE /api/menu-items`) & fitur penandaan barang habis `soldOut` (FR-MENU-01, FR-MENU-02).
  4. Antarmuka Staf: Layar Login & Layar Pengaturan Menu/Staf.
* **Pengujian & Verifikasi**:
  - **Uji API**: Test suite autentikasi JWT, proteksi peran (RBAC 403 Forbidden), dan CRUD menu.
  - **Uji E2E**: Skenario login staf dan perubahan status barang habis (`soldOut`).
* **Kebutuhan Terpenuhi**: `FR-MENU-01`, `FR-MENU-02`, `FR-USR-01`, `FR-USR-02`, `NFR-06`.

#### 🔹 Iterasi 3: Engine Pemesanan Inti, Papan Pesanan & Real-Time SSE
* **Tugas Pengembangan**:
  1. Implementasi Pembuatan Pesanan `POST /api/orders` & Pembaruan Item `PATCH /api/orders/{id}` (FR-ORD-01, FR-ORD-04).
  2. Implementasi generator kode harian unik (misal: "A-023") yang reset setiap hari (FR-ORD-02).
  3. Implementasi Perubahan Status Pesanan `POST /api/orders/{id}/status` (NEW $\to$ PREPARING $\to$ READY $\to$ COMPLETED) & Pembatalan (FR-ORD-03).
  4. Implementasi Server-Sent Events `GET /api/events` (NFR-02) untuk pembaruan papan pesanan dalam < 5 detik.
  5. Antarmuka Staf: Papan Pesanan Kasir (POS Board) & Layar Buat/Ubah Pesanan.
* **Pengujian & Verifikasi**:
  - **Uji Unit & API**: Test kalkulasi total pesanan (server-side calculation) dan reset kode harian.
  - **Uji SSE & E2E**: Verifikasi push update status pesanan antar 2 jendela browser dalam waktu < 5 detik (NFR-02).
* **Kebutuhan Terpenuhi**: `FR-ORD-01`, `FR-ORD-02`, `FR-ORD-03`, `FR-ORD-04`, `NFR-02`.

#### 🔹 Iterasi 4: Pembayaran Tunai, Pelaporan Harian, & Rilis Produk P1
* **Tugas Pengembangan**:
  1. Implementasi Pembayaran Tunai `POST /api/orders/{id}/payments` & perhitungan kembalian (FR-PAY-01, FR-PAY-02).
  2. Aturan `Bayar di Awal`: Validasi order harus lunas sebelum masuk status `PREPARING` (FR-PAY-05).
  3. Tampilan Struk Digital setelah pembayaran (FR-PAY-07).
  4. Implementasi Laporan Penjualan Harian `GET /api/reports/sales` (FR-REP-01, FR-REP-02).
* **Pengujian & Verifikasi**:
  - **Uji BDD/Gherkin**: Uji skenario kembalian tunai (FR-PAY-02) dan penolakan pesanan belum dibayar pada `Bayar di Awal` (FR-PAY-05).
  - **Verifikasi Rilis P1**: Regresi penuh seluruh test suite pada varian **P1 (Warung Basic)**.
* **Kebutuhan Terpenuhi**: `FR-PAY-01`, `FR-PAY-02`, `FR-PAY-05`, `FR-PAY-07`, `FR-REP-01`, `FR-REP-02`.

---

### 🏆 MILESTONE 2: Kanal Makan di Tempat, Layar Dapur & Rilis Produk P2 (Kafe Dine-in) — [Iterasi 5 – 6]

#### 🔹 Iterasi 5: Modul Kanal Makan di Tempat, Manajemen Meja, Pesan Antar & Bayar di Akhir
* **Tugas Pengembangan**:
  1. Implementasi Modul Manajemen Meja `GET, POST /api/tables` & status Meja Terisi/Kosong (FR-TBL-01, FR-TBL-02).
  2. Validasi Pesanan Makan di Tempat wajib terhubung ke Meja (FR-ORD-05 / Batasan C1).
  3. Implementasi Pesanan Bawa Pulang (`customerName`, FR-ORD-06) dan Pesan Antar (`DeliveryInfo`, FR-ORD-07).
  4. Implementasi logika `Bayar di Akhir` (FR-PAY-06 / Batasan C3 & C4).
  5. Antarmuka Staf: Layar Denah Meja & Form Pesan Antar.
* **Pengujian & Verifikasi**:
  - **Uji API & Integrasi**: Test perubahan otomatis status meja (Kosong $\leftrightarrow$ Terisi) saat pesanan selesai/dibuat.
  - **Uji BDD/Gherkin**: Uji skenario status meja kembali kosong setelah pesanan selesai (FR-TBL-02).
* **Kebutuhan Terpenuhi**: `FR-TBL-01`, `FR-TBL-02`, `FR-ORD-05`, `FR-ORD-06`, `FR-ORD-07`, `FR-PAY-06`.

#### 🔹 Iterasi 6: Layar Dapur (KDS), Pesan Mandiri QR & Rilis Produk P2
* **Tugas Pengembangan**:
  1. Implementasi Layar Dapur (KDS) `GET /api/events` & `POST /api/orders/{id}/status` untuk Staf Dapur (FR-KDS-01, FR-KDS-02).
  2. Generator Kode QR Meja di Layar Pengaturan (FR-QR-01).
  3. Implementasi Halaman Publik Pesan Mandiri QR `GET /api/public/tables/{token}/menu` & `POST /api/public/tables/{token}/orders` tanpa login (FR-QR-02, FR-QR-03, NFR-07).
  4. Indikator khusus pesanan QR di Papan Pesanan Kasir (FR-QR-03).
* **Pengujian & Verifikasi**:
  - **Uji Keamanan Public API**: Verifikasi bahwa endpoint publik QR hanya bisa membuat order meja sendiri & tidak bisa membaca order lain (NFR-07).
  - **Verifikasi Rilis P2**: Regresi penuh test suite pada varian **P2 (Kafe Dine-in)**.
* **Kebutuhan Terpenuhi**: `FR-KDS-01`, `FR-KDS-02`, `FR-QR-01`, `FR-QR-02`, `FR-QR-03`, `NFR-07`.

---

### 🏆 MILESTONE 3: Modul Tambahan, Lokalisasi & Rilis Produk P3 (Cloud Kitchen) — [Iterasi 7]

#### 🔹 Iterasi 7: Kategori Menu, Opsi Item, QRIS, Transfer Bank, Poin Loyalitas, Ekspor CSV & Rilis P3
* **Tugas Pengembangan**:
  1. Implementasi Modul Kategori Menu `GET, POST /api/categories` (FR-MENU-03).
  2. Implementasi Modul Opsi Item `GET, POST /api/menu-items/{id}/option-groups` (FR-MENU-04).
  3. Pencatatan Metode Pembayaran QRIS Statis (FR-PAY-03) & Transfer Bank (FR-PAY-04).
  4. Implementasi Modul Poin Loyalitas `GET /api/customers` & kalkulasi poin/potongan harga (FR-LOY-01, FR-LOY-02, FR-LOY-03).
  5. Implementasi Modul Ekspor CSV `GET /api/reports/orders.csv` (FR-REP-03).
  6. Lokalisasi Bahasa (Bahasa Indonesia & Bahasa Inggris) (FR-CFG-03, NFR-12).
* **Pengujian & Verifikasi**:
  - **Uji Unit Logika Bisnis**: Test kalkulasi poin loyalitas (1 poin per Rp10.000) dan batas maksimal tukar poin (50% total order).
  - **Verifikasi Rilis P3**: Regresi penuh test suite pada varian **P3 (Cloud Kitchen)**.
* **Kebutuhan Terpenuhi**: `FR-MENU-03`, `FR-MENU-04`, `FR-PAY-03`, `FR-PAY-04`, `FR-LOY-01..03`, `FR-REP-03`, `FR-CFG-03`, `NFR-12`.

---

### 🏆 MILESTONE 4: Pengujian Lini Produk (SPL Quality Assurance) & Demo Akhir — [Iterasi 8]

#### 🔹 Iterasi 8: Cross-Product Validation, NFR Auditing, & Final Refactoring
* **Tugas Utama**:
  1. **Uji Otomatis Lintas Konfigurasi**: Jalankan Vitest & Playwright secara otomatis pada ketiga sampel konfigurasi (P1, P2, P3) untuk memastikan tidak ada kebocoran fitur (FR-CFG-02 / NFR-09).
  2. **Audit Code Coverage**: Memastikan cakupan baris logika inti $\ge 70\%$ (NFR-10).
  3. **Uji Kinerja & Beban**: Membuka layar staf & simpan pesanan < 1 detik (NFR-01, dengan 300 pesanan per hari).
  4. **Uji Ketahanan Jaringan**: Verifikasi pesanan terisi tetap tersimpan saat gangguan koneksi 30 detik (NFR-05).
  5. Penyusunan laporan pengujian akhir & Sesi Demo.
* **Pengujian & Verifikasi**:
  - **Full Suite Test Report**: Laporan eksekusi Vitest + Playwright + Coverage + Audit NFR.
* **Kebutuhan Terpenuhi**: `NFR-01`, `NFR-03`, `NFR-04`, `NFR-05`, `NFR-10`, `FR-CFG-02`.
