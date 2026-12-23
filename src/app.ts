import "dotenv/config";
import cors from "cors";
import express, { type Express, Request } from "express";
import * as authRoutes from "./core/auth/route";
import * as menuRoutes from "./core/menu/route";
import { authMiddleware, AUTHENTICATED } from "./middleware/auth";
import { errorHandler, notFoundHandler } from "./core/middleware/errorHandler";

/**
 * Factory membuat instance Express app.
 */
export function createApp(): Express {
  const app = express();

  // --- Konfigurasi CORS (perbaikan untuk Vercel + Railway) ---
  // origin: true akan memetakan origin request ke header Access-Control-Allow-Origin.
  // Ini memungkinkan Vercel domain berkomunikasi dengan Railway backend.
  // Methods & headers di-specifikasi agar preflight request optimal.
  app.use(
    cors({
      origin: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      credentials: true,
    })
  );

  // --- Konfigurasi Umum ---
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));

  // --- Health Check (tanpa autentikasi) ---
  app.get("/api/health", (_req: Request, res) => {
    res.json({
      status: "ok",
      product: "P1",
      productName: "Warung Basic",
      uptime: Math.round(process.uptime()),
    });
  });

  // --- Auth Routes ---
  app.use("/api/auth", authRoutes.authRoutes);

  // --- Menu Routes (diberi proteksi RBAC) ---
  app.use("/api/menu-items", authMiddleware(AUTHENTICATED), menuRoutes.menuRoutes);

  // --- Error Handlers (wajib paling akhir) ---
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
