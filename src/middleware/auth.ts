import { Request, Response, NextFunction } from "express";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        roles: string[];
      };
    }
  }
}

/**
 * Middleware pembatas peran (RBAC).
 * - Memeriksa adanya header `Authorization: Bearer <token>`.
 * - Memverifikasi token via JWT_SECRET.
 * - Menyimpan payload `req.user` untuk digunakan endpoint selanjutnya.
 * - Menolak (401/403) jika token hilang, tidak valid, atau role tidak sesuai.
 *
 * @param requiredRoles - Array role yang diizinkan, misal: ["OWNER"], ["CASHIER"], atau ["OWNER","CASHIER","KITCHEN"]
 * @returns Express middleware function
 */
export function authMiddleware(requiredRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader?.startsWith("Bearer ")) {
        res.status(401).json({
          error: "UNAUTHORIZED",
          message: "Token tidak ada.",
        });
        return;
      }

      const token = authHeader.split(" ")[1];
      const jwt = require("jsonwebtoken");
      const decoded: any = jwt.verify(
        token,
        process.env.JWT_SECRET ?? "warungku-secret-dev"
      );

      // Simpan user di req untuk digunakan di handler berikutnya
      req.user = {
        id: decoded.sub,
        roles: decoded.roles,
      };

      // Cek apakah user memiliki salah satu role yang dibutuhkan
      // Logika: jika requiredRoles berisi lebih dari satu role, user cukup punya salah satunya
      const hasRequiredRole = requiredRoles.some((role) =>
        req.user?.roles?.includes(role)
      );

      if (!hasRequiredRole) {
        res.status(403).json({
          error: "FORBIDDEN",
          message: "Akses ditolak: peran tidak memiliki izin.",
        });
        return;
      }

      next();
    } catch (error: any) {
      // Jika verify melempar error (token kadaluwarsa/salah), balikin 401
      res.status(401).json({
        error: "INVALID_TOKEN",
        message: error.message || "Token tidak valid.",
      });
    }
  };
}

/**
 * Konvenensi export role tetap (bisa dipakai di route).
 */
export const OWNER = ["OWNER"];
export const CASHIER = ["CASHIER"];
export const KITCHEN = ["KITCHEN"];
export const AUTHENTICATED = ["OWNER", "CASHIER", "KITCHEN"];
