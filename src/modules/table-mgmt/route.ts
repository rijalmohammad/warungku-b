import { Router, type NextFunction, type Request, type Response } from "express";
import { CASHIER, OWNER, authMiddleware } from "../../middleware/auth";
import { requireFeature } from "../../core/middleware/featureGate";
import { createTable, listTables } from "./service";

const router = Router();

// Modul manajemen meja hanya tersedia bila tableManagement aktif (FR-CFG-02).
router.use(requireFeature("tableManagement"));

// GET /api/tables — Kasir & Pemilik (FR-TBL-01, FR-TBL-02)
router.get(
  "/",
  authMiddleware([...OWNER, ...CASHIER]),
  (_req: Request, res: Response, next: NextFunction) => {
    listTables()
      .then((tables) => res.json(tables))
      .catch(next);
  }
);

// POST /api/tables — Pemilik (FR-TBL-01)
router.post(
  "/",
  authMiddleware(OWNER),
  (req: Request, res: Response, next: NextFunction) => {
    createTable(req.body)
      .then((table) => res.status(201).json(table))
      .catch(next);
  }
);

export { router as tableRoutes };
