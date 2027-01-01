import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "../core/auth/service";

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
 * Middleware pembatas peran (RBAC) — FR-USR-02.
 * Memeriksa header `Authorization: Bearer <token>`, memverifikasi JWT,
 * lalu memastikan pengguna memiliki salah satu peran yang diizinkan.
 */
export function authMiddleware(requiredRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({
        error: "UNAUTHORIZED",
        message: "Token tidak ada.",
      });
      return;
    }

    const token = authHeader.slice("Bearer ".length).trim();
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({
        error: "INVALID_TOKEN",
        message: "Token tidak valid atau sudah kedaluwarsa.",
      });
      return;
    }

    req.user = { id: payload.sub, roles: payload.roles };

    const hasRequiredRole = requiredRoles.some((role) =>
      payload.roles.includes(role)
    );
    if (!hasRequiredRole) {
      res.status(403).json({
        error: "FORBIDDEN",
        message: "Akses ditolak: peran tidak memiliki izin.",
      });
      return;
    }

    next();
  };
}

/**
 * Konvenensi export role tetap (bisa dipakai di route).
 */
export const OWNER = ["OWNER"];
export const CASHIER = ["CASHIER"];
export const KITCHEN = ["KITCHEN"];
export const AUTHENTICATED = ["OWNER", "CASHIER", "KITCHEN"];
