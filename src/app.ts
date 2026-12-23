import cors from "cors";
import express, { type Express } from "express";
import { getActiveConfig } from "./core/config/loader";
import { errorHandler, notFoundHandler } from "./core/middleware/errorHandler";

/**
 * Membuat instance Express. Konfigurasi produk harus sudah diinisialisasi
 * (lihat server.ts) karena feature gate membaca singleton runtime.
 */
export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    const config = getActiveConfig();
    res.status(200).json({
      status: "ok",
      product: config.product,
      productName: config.name,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // Modul fitur (auth, menu, orders, dst.) dipasang pada iterasi berikutnya.
  // Endpoint opsional nantinya WAJIB melewati requireFeature() (FR-CFG-02).

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
