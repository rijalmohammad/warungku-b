import { Router, type NextFunction, type Request, type Response } from "express";
import {
  AUTHENTICATED,
  CASHIER,
  OWNER,
  authMiddleware,
} from "../../middleware/auth";
import {
  createOrder,
  listOrders,
  updateOrder,
  updateOrderStatus,
} from "./service";
import { getFeatureContext } from "../config/loader";

const router = Router();
const CASHIER_OR_OWNER = [...CASHIER, ...OWNER];

/**
 * Pembacaan daftar pesanan untuk kasir/pemilik, dan untuk staf dapur
 * ketika fitur Layar Dapur (kitchenDisplay) aktif (FR-KDS-01).
 */
function canReadOrders(req: Request, res: Response, next: NextFunction): void {
  const roles = req.user?.roles ?? [];
  if (roles.includes("OWNER") || roles.includes("CASHIER")) {
    next();
    return;
  }
  if (roles.includes("KITCHEN") && getFeatureContext().kitchenDisplay) {
    next();
    return;
  }
  res.status(403).json({
    error: "FORBIDDEN",
    message: "Akses ditolak: peran tidak memiliki izin.",
  });
}

// GET /api/orders — Papan pesanan kasir / antrean dapur (KDS)
router.get(
  "/",
  authMiddleware(AUTHENTICATED),
  canReadOrders,
  (req: Request, res: Response, next: NextFunction) => {
    listOrders({ status: req.query.status, date: req.query.date })
      .then((orders) => res.json(orders))
      .catch(next);
  }
);

// POST /api/orders — Buat pesanan baru
router.post(
  "/",
  authMiddleware(CASHIER_OR_OWNER),
  (req: Request, res: Response, next: NextFunction) => {
    createOrder(req.body)
      .then((order) => res.status(201).json(order))
      .catch(next);
  }
);

// PATCH /api/orders/:id — Ubah item pesanan (hanya status NEW)
router.patch(
  "/:id",
  authMiddleware(CASHIER_OR_OWNER),
  (req: Request, res: Response, next: NextFunction) => {
    updateOrder(req.params.id, req.body)
      .then((order) => res.json(order))
      .catch(next);
  }
);

// POST /api/orders/:id/status — Ubah status pesanan
router.post(
  "/:id/status",
  authMiddleware(AUTHENTICATED),
  (req: Request, res: Response, next: NextFunction) => {
    updateOrderStatus(req.params.id, req.body, req.user?.roles ?? [])
      .then((result) => res.json(result))
      .catch(next);
  }
);

export { router as orderRoutes };
