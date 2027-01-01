import { Router, type NextFunction, type Request, type Response } from "express";
import { requireFeature } from "../../core/middleware/featureGate";
import { createQrOrder, getPublicMenu } from "./service";

const router = Router();

// Modul pesan mandiri QR hanya tersedia bila qrSelfOrder aktif (FR-CFG-02).
router.use(requireFeature("qrSelfOrder"));

// GET /api/public/tables/:token/menu — Publik, tanpa login (FR-QR-02, NFR-07)
router.get("/:token/menu", (req: Request, res: Response, next: NextFunction) => {
  getPublicMenu(req.params.token)
    .then((data) => res.json(data))
    .catch(next);
});

// POST /api/public/tables/:token/orders — Publik, tanpa login (FR-QR-02, NFR-07)
router.post("/:token/orders", (req: Request, res: Response, next: NextFunction) => {
  createQrOrder(req.params.token, req.body)
    .then((order) => res.status(201).json(order))
    .catch(next);
});

export { router as qrSelfOrderRoutes };
