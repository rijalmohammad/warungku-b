import { Router, type NextFunction, type Request, type Response } from "express";
import { CASHIER, OWNER, authMiddleware } from "../../middleware/auth";
import { payOrder } from "./service";

const router = Router();

// POST /api/orders/:id/payments — CASHIER / OWNER (FR-PAY-01)
router.post(
  "/:id/payments",
  authMiddleware([...CASHIER, ...OWNER]),
  (req: Request, res: Response, next: NextFunction) => {
    payOrder(req.params.id, req.body)
      .then((result) => res.status(200).json(result))
      .catch(next);
  }
);

export { router as paymentRoutes };
