# Spesifikasi REST API — Lini Produk Pemesanan Restoran WarungKu

**Tanggal**: 12 Desember 2026  
**Penulis**: Mohammad Rijal  
**Dokumen Acuan**: `docs/SRS.pdf`, `docs/architecture.md`

---

## 1. Konvensi Umum & Standar API

1. **Base URL**: `/api`
2. **Format Payload**: JSON (`Content-Type: application/json`).
3. **Format Mata Uang**: Bilangan bulat rupiah / *Integer IDR* (misal: `45000` untuk Rp45.000).
4. **Autentikasi**: Header HTTP `Authorization: Bearer <jwt_token>` untuk semua endpoint staf. Sesi kadaluwarsa setelah 12 jam.
5. **Feature Gate Middleware (FR-CFG-02)**: Jika modul fitur non-aktif pada `product-config.json`, endpoint terkait secara otomatis mengembalikan respons `HTTP 404 Not Found`.
6. **Format Error Standar**:
   ```json
   {
     "error": "KODE_ERROR",
     "message": "Pesan deskripsi kesalahan dalam bahasa yang sesuai."
   }
   ```
   *HTTP Status Codes*: `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`.

---

## 2. Fitur Inti (Core Endpoints — Wajib di Semua Produk)

### 2.1 Autentikasi & Konfigurasi

#### `POST /api/auth/login`
- **Peran**: Publik
- **Fitur**: Inti
- **Deskripsi**: Login staf untuk memulai sesi.
- **Request Body**:
  ```json
  {
    "email": "owner@warungku.id",
    "password": "secretpassword"
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6...",
    "user": {
      "id": "usr-01",
      "name": "Budi Staf",
      "email": "owner@warungku.id",
      "roles": ["OWNER", "CASHIER"]
    }
  }
  ```

#### `GET /api/config`
- **Peran**: Semua Staf
- **Fitur**: Inti
- **Deskripsi**: Mengambil konfigurasi fitur aktif dan informasi outlet agar frontend menampilkan UI yang sesuai (FR-CFG-02).
- **Response (200 OK)**:
  ```json
  {
    "product": "Kafe Dine-in",
    "features": {
      "menuCategories": true,
      "itemOptions": true,
      "channels": ["DINE_IN", "TAKEAWAY"],
      "tableManagement": true,
      "qrSelfOrder": true,
      "kitchenDisplay": true,
      "paymentMethods": ["CASH", "QRIS"],
      "paymentTiming": "PAY_LATER",
      "loyaltyPoints": true,
      "csvExport": false,
      "language": "id"
    },
    "outlet": {
      "name": "WarungKu Kopi",
      "address": "Jl. Merdeka No. 12",
      "qrisImage": "https://cdn.warungku.id/qris.jpg",
      "bankAccount": "BCA 123456789 a.n WarungKu"
    }
  }
  ```

---

### 2.2 Pengelolaan Menu (Core Menu)

#### `GET /api/menu-items`
- **Peran**: Baca: Semua Staf
- **Fitur**: Inti
- **Deskripsi**: Mengambil seluruh daftar item menu.
- **Response (200 OK)**:
  ```json
  [
    {
      "id": 12,
      "name": "Nasi Goreng Spesial",
      "price": 25000,
      "description": "Nasi goreng dengan telur dan ayam",
      "photoUrl": "https://cdn.warungku.id/nasgor.jpg",
      "soldOut": false,
      "categoryId": 1
    }
  ]
  ```

#### `POST /api/menu-items`
- **Peran**: Tulis: Pemilik (`OWNER`)
- **Fitur**: Inti
- **Deskripsi**: Membuat item menu baru.
- **Request Body**:
  ```json
  {
    "name": "Es Teh Manis",
    "price": 5000,
    "description": "Teh manis dingin",
    "photoUrl": "https://cdn.warungku.id/esteh.jpg",
    "categoryId": 2
  }
  ```
- **Response (201 Created)**: Objek `MenuItem` yang baru dibuat.

#### `PATCH /api/menu-items/{id}`
- **Peran**: Pemilik (edit atribut), Kasir (hanya untuk menandai `soldOut`)
- **Fitur**: Inti
- **Deskripsi**: Memperbarui item menu atau menandai status habis (`soldOut`).
- **Request Body**:
  ```json
  {
    "soldOut": true
  }
  ```
- **Response (200 OK)**: Objek `MenuItem` terbaru.

#### `DELETE /api/menu-items/{id}`
- **Peran**: Pemilik (`OWNER`)
- **Fitur**: Inti
- **Deskripsi**: Menghapus item menu.
- **Response (200 OK)**: `{ "deleted": true }`

---

### 2.3 Pemesanan (Core Orders)

#### `GET /api/orders`
- **Peran**: Kasir (`CASHIER`)
- **Fitur**: Inti
- **Query Params**: `status` (opsional: `NEW,PREPARING,READY`), `date` (opsional: `YYYY-MM-DD`)
- **Response (200 OK)**: Daftar pesanan terurut dengan detail ringkas.

#### `POST /api/orders`
- **Peran**: Kasir (`CASHIER`)
- **Fitur**: Inti
- **Deskripsi**: Membuat pesanan baru. Total dihitung otomatis di server.
- **Request Body**:
  ```json
  {
    "channel": "DINE_IN", // DINE_IN | TAKEAWAY | DELIVERY
    "customerName": "Budi", // Wajib jika TAKEAWAY (FR-ORD-06)
    "tableId": 4,           // Wajib jika DINE_IN (FR-ORD-05)
    "deliveryInfo": {       // Wajib jika DELIVERY (FR-ORD-07)
      "recipientName": "Siti",
      "phone": "08123456789",
      "address": "Jl. Mawar No. 5",
      "fee": 10000
    },
    "items": [
      {
        "menuItemId": 12,
        "quantity": 2,
        "note": "tanpa bawang",
        "optionChoiceIds": [31]
      }
    ]
  }
  ```
- **Response (201 Created)**:
  ```json
  {
    "id": 418,
    "code": "A-023",
    "channel": "DINE_IN",
    "status": "NEW",
    "total": 50000,
    "createdAt": "2026-12-12T10:30:00Z"
  }
  ```

#### `PATCH /api/orders/{id}`
- **Peran**: Kasir (`CASHIER`)
- **Fitur**: Inti
- **Catatan**: Hanya dapat diubah jika status pesanan masih `NEW` (FR-ORD-04).
- **Request Body**: `{ "items": [ ... ] }`
- **Response (200 OK)**: Pesanan terbarui.

#### `POST /api/orders/{id}/status`
- **Peran**: Kasir (`CASHIER`), Dapur (`KITCHEN`)
- **Fitur**: Inti
- **Aturan Bisnis**:
  - `Bayar di Awal`: Hanya boleh masuk `PREPARING` jika pesanan sudah lunas (FR-PAY-05).
  - `Bayar di Akhir`: Boleh `PREPARING` sebelum lunas, tetapi tidak bisa `COMPLETED` sebelum lunas (FR-PAY-06).
- **Request Body**:
  ```json
  {
    "status": "PREPARING", // PREPARING | READY | COMPLETED | CANCELLED
    "cancelReason": "Stok bahan habis" // Wajib jika status = CANCELLED
  }
  ```
- **Response (200 OK)**: `{ "id": 418, "status": "PREPARING" }`

---

### 2.4 Pembayaran (Core Payments)

#### `POST /api/orders/{id}/payments`
- **Peran**: Kasir (`CASHIER`)
- **Fitur**: Inti
- **Deskripsi**: Mencatat pembayaran pesanan.
- **Request Body**:
  ```json
  {
    "method": "CASH", // CASH | QRIS | BANK_TRANSFER
    "amount": 50000,
    "cashReceived": 100000,    // Wajib jika CASH (FR-PAY-02)
    "senderName": "Budi",      // Wajib jika BANK_TRANSFER (FR-PAY-04)
    "customerPhone": "08123456789", // Opsional (Poin Loyalitas)
    "redeemPoints": 50              // Opsional (Poin Loyalitas)
  }
  ```
- **Response (200 OK)**:
  ```json
  {
    "paymentId": 89,
    "orderId": 418,
    "total": 50000,
    "paidAmount": 50000,
    "cashReceived": 100000,
    "change": 50000,
    "isPaidInFull": true,
    "receipt": {
      "outletName": "WarungKu Kopi",
      "orderCode": "A-023",
      "paidAt": "2026-12-12T10:35:00Z"
    }
  }
  ```

---

### 2.5 Event Stream Real-Time & Laporan

#### `GET /api/events`
- **Peran**: Semua Staf
- **Fitur**: Inti
- **Deskripsi**: Server-Sent Events (SSE) untuk broadcast perubahan pesanan ke layar staf & dapur (NFR-02).
- **Format Response**: `text/event-stream`
- **Contoh Event**:
  ```text
  event: order_updated
  data: {"orderId": 418, "code": "A-023", "status": "PREPARING"}
  ```

#### `GET /api/reports/sales`
- **Peran**: Pemilik (`OWNER`)
- **Fitur**: Inti
- **Query Params**: `from=YYYY-MM-DD`, `to=YYYY-MM-DD`
- **Response (200 OK)**:
  ```json
  {
    "totalOrders": 45,
    "totalRevenue": 1350000,
    "revenueByMethod": { "CASH": 800000, "QRIS": 550000 },
    "revenueByChannel": { "DINE_IN": 900000, "TAKEAWAY": 450000 },
    "topItems": [
      { "name": "Nasi Goreng Spesial", "quantitySold": 30, "revenue": 750000 }
    ]
  }
  ```

#### `GET, POST /api/users`
- **Peran**: Pemilik (`OWNER`)
- **Fitur**: Inti
- **Deskripsi**: Mengelola akun staf, peran (`OWNER`, `CASHIER`, `KITCHEN`), dan status aktif.

---

## 3. Fitur Opsional (Feature-Gated Endpoints)

*Semua endpoint di bawah ini mengembalikan `404 Not Found` jika fiturnya tidak aktif di `product-config.json`.*

### 3.1 Kategori Menu (`modules/categories`)
*Syarat Fitur*: `menuCategories: true`

- **`GET /api/categories`** (Pemilik)
- **`POST /api/categories`** (Pemilik)
  - Body: `{ "name": "Makanan Utama", "sortOrder": 1 }`

---

### 3.2 Opsi Item (`modules/item-options`)
*Syarat Fitur*: `itemOptions: true`

- **`GET /api/menu-items/{id}/option-groups`** (Pemilik)
- **`POST /api/menu-items/{id}/option-groups`** (Pemilik)
  - Body:
    ```json
    {
      "name": "Level Pedas",
      "multiChoice": false,
      "required": true,
      "choices": [
        { "name": "Level 1", "priceDelta": 0 },
        { "name": "Level 3", "priceDelta": 2000 }
      ]
    }
    ```

---

### 3.3 Manajemen Meja (`modules/table-mgmt`)
*Syarat Fitur*: `tableManagement: true`

- **`GET /api/tables`** (Baca: Kasir, Pemilik) — Menampilkan daftar meja dan status (`Terisi` / `Kosong`).
- **`POST /api/tables`** (Tulis: Pemilik) — `{ "number": 4, "seats": 4 }`.

---

### 3.4 Pesan Mandiri QR (`modules/qr-self-order`)
*Syarat Fitur*: `qrSelfOrder: true`

- **`GET /api/public/tables/{token}/menu`** (Publik - tanpa login)
  - Menampilkan menu publik untuk meja terkait.
- **`POST /api/public/tables/{token}/orders`** (Publik - tanpa login)
  - Body: `{ "customerName": "Rian", "items": [...] }`
  - Membuat pesanan `DINE_IN` status `NEW` untuk meja tersebut (FR-QR-02).

---

### 3.5 Poin Loyalitas (`modules/loyalty`)
*Syarat Fitur*: `loyaltyPoints: true`

- **`GET /api/customers?phone=08123456789`** (Kasir)
  - Response (200 OK):
    ```json
    {
      "id": 5,
      "name": "Budi",
      "phone": "08123456789",
      "points": 120
    }
    ```

---

### 3.6 Ekspor CSV (`modules/csv-export`)
*Syarat Fitur*: `csvExport: true`

- **`GET /api/reports/orders.csv?from=YYYY-MM-DD&to=YYYY-MM-DD`** (Pemilik)
  - Content-Type: `text/csv`
  - Mengunduh laporan transaksi per item pesanan (FR-REP-03).
