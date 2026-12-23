/**
 * Feature Gate Middleware — FR-CFG-02.
 *
 * Endpoint milik fitur opsional yang tidak aktif pada konfigurasi produk
 * harus menghasilkan 404 Not Found (bukan 403), agar tidak membocorkan
 * keberadaan fitur.
 */
import type { NextFunction, Request, Response } from "express";
import { getFeatureContext } from "../config/loader";
import type { FeatureContext } from "../config/types";

export type FeatureKey = keyof FeatureContext;

export function featureEnabled(feature: FeatureKey): boolean {
  return getFeatureContext()[feature] === true;
}

export function requireFeature(...features: FeatureKey[]) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    const context = getFeatureContext();
    const allEnabled = features.every((feature) => context[feature] === true);

    if (!allEnabled) {
      res.status(404).json({
        error: "NOT_FOUND",
        message: "Endpoint tidak ditemukan.",
      });
      return;
    }

    next();
  };
}
