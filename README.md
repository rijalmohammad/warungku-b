# WarungKu — SPL Pemesanan Restoran

Implementasi **Software Product Line (SPL)** untuk pemesanan & pembayaran restoran
(warung, kafe, cloud kitchen) dengan pendekatan *Simple Modular Monolith*.

Dokumen acuan:

- `docs/SRS.pdf` — kebutuhan produk
- `docs/architecture.md` — arsitektur sistem
- `docs/api-spec.md` — spesifikasi REST API
- `docs/development-plan.md` — rencana pengembangan per iterasi

## Status: Iterasi 1 — Fondasi, Domain Model, & Config Engine

| Area | Status |
| :--- | :--- |
| Monorepo Node.js 20 + TypeScript + Express | ✅ |
| React + Vite + Tailwind SPA scaffold | ✅ |
| Prisma schema (PostgreSQL 15) | ✅ |
| Migrasi awal (`prisma/migrations`) | ✅ |
| Config Loader & Feature Validator (FR-CFG-01, C1–C4) | ✅ |
| Feature Gate middleware (FR-CFG-02) | ✅ (fondasi) |
| Unit test validator & loader | ✅ |
| Dockerfile + docker compose | ✅ |
| GitHub Actions CI | ✅ |

## Struktur

```text
.
├── config/
│   ├── feature-model.json            # Variation points + batasan C1–C4
│   ├── product-config.json           # Konfigurasi aktif (default: P1)
│   └── products/                     # Sampel produk P1, P2, P3
├── prisma/schema.prisma              # Model data PostgreSQL
├── src/
│   ├── core/
│   │   ├── config/                   # types, validator, loader (FR-CFG-01)
│   │   └── middleware/               # featureGate, errorHandler
│   ├── app.ts                        # Factory Express
│   └── server.ts                     # Bootstrap fail-fast + graceful shutdown
├── tests/config/                     # Vitest: validator & loader
├── client/                           # React + Vite + Tailwind
├── Dockerfile
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Menjalankan Secara Lokal

```bash
cp .env.example .env

# 1. Database (PostgreSQL 15 pada port host 5433)
npm run docker:up          # menjalankan db + api via Docker
# atau hanya DB:
# docker compose up -d db

# 2. Install & siapkan Prisma
npm install
npx prisma generate
npm run prisma:migrate:deploy   # menerapkan migration yang sudah ada

# 3. Backend (port 3000)
npm run dev

# 4. Frontend (port 5173)
npm run client:install
npm run client:dev
```

> Catatan: port host PostgreSQL diset **5433** agar tidak bentrok dengan
> PostgreSQL lokal yang biasanya memakai 5432. Koneksi dari container API tetap
> memakai `db:5432`.

Cek kesehatan: `curl http://localhost:3000/api/health`

## Memilih Varian Produk

Atur `PRODUCT_CONFIG_PATH` pada `.env`, misalnya:

```bash
PRODUCT_CONFIG_PATH=config/products/p2-kafe-dine-in.json
```

Saat startup, **Feature Validator Engine** memeriksa konfigurasi terhadap
`config/feature-model.json`. Bila batasan C1–C4 dilanggar, aplikasi berhenti
dengan pesan spesifik (fail-fast, FR-CFG-01).

| Produk | Fitur utama |
| :--- | :--- |
| **P1 Warung Basic** | Bawa pulang, tunai, bayar di awal |
| **P2 Kafe Dine-in** | Dine-in, meja, QR self-order, KDS, bayar di akhir, QRIS, loyalitas |
| **P3 Cloud Kitchen** | Bawa pulang + pesan antar, transfer bank, ekspor CSV, EN |

## Pengujian

```bash
npm test                 # Vitest
npm run test:coverage    # + laporan coverage
npm run typecheck        # tsc --noEmit
```

Cakupan test Iterasi 1: seluruh batasan C1–C4 (positif & negatif), validasi
struktural, pemuatan file yang hilang/JSON rusak, serta inisialisasi singleton
runtime.

## Catatan Desain

- **Fail-fast**: `src/server.ts` menghentikan proses (`exit 1`) jika konfigurasi tidak valid.
- **Feature Gate**: `requireFeature()` mengembalikan `404 Not Found` (bukan `403`) agar fitur non-aktif tidak bocor (FR-CFG-02).
- **Uang**: semua nominal disimpan sebagai `Int` (IDR bulat) di Prisma (NFR-08).
