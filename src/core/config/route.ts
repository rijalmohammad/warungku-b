import { Router, type Request, type Response } from "express";
import { AUTHENTICATED, authMiddleware } from "../../middleware/auth";
import { getActiveConfig } from "./loader";

const router = Router();

// GET /api/config — konfigurasi fitur aktif & outlet (FR-CFG-02)
router.get("/", authMiddleware(AUTHENTICATED), (_req: Request, res: Response) => {
  const config = getActiveConfig();
  res.json({
    product: config.name,
    productCode: config.product,
    features: config.features,
    outlet: config.outlet,
  });
});

export { router as configRoutes };
