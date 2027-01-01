import { Router, type NextFunction, type Request, type Response } from "express";
import { AUTHENTICATED, OWNER, authMiddleware } from "../../middleware/auth";
import {
  createMenuItem,
  deleteMenuItem,
  listMenuItems,
  updateMenuItem,
} from "./service";

const router = Router();

// GET /api/menu-items — Baca: semua staf (FR-MENU-01)
router.get("/", authMiddleware(AUTHENTICATED), (_req: Request, res: Response, next: NextFunction) => {
  listMenuItems()
    .then((items) => res.json(items))
    .catch(next);
});

// POST /api/menu-items — Tulis: OWNER (FR-MENU-01)
router.post("/", authMiddleware(OWNER), (req: Request, res: Response, next: NextFunction) => {
  createMenuItem(req.body)
    .then((item) => res.status(201).json(item))
    .catch(next);
});

// PATCH /api/menu-items/:id — OWNER (semua atribut) / CASHIER (hanya soldOut) (FR-MENU-02)
router.patch("/:id", authMiddleware(AUTHENTICATED), (req: Request, res: Response, next: NextFunction) => {
  const roles = req.user?.roles ?? [];
  updateMenuItem(req.params.id, req.body, roles)
    .then((item) => res.json(item))
    .catch(next);
});

// DELETE /api/menu-items/:id — OWNER (FR-MENU-01)
router.delete("/:id", authMiddleware(OWNER), (req: Request, res: Response, next: NextFunction) => {
  deleteMenuItem(req.params.id)
    .then((result) => res.json(result))
    .catch(next);
});

export { router as menuRoutes };
