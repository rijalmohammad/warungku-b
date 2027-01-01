import { Router, type NextFunction, type Request, type Response } from "express";
import { OWNER, authMiddleware } from "../../middleware/auth";
import { getSalesReport } from "./service";

const router = Router();

// GET /api/reports/sales — OWNER (FR-REP-01)
router.get(
  "/sales",
  authMiddleware(OWNER),
  (req: Request, res: Response, next: NextFunction) => {
    getSalesReport({ from: req.query.from, to: req.query.to })
      .then((report) => res.json(report))
      .catch(next);
  }
);

export { router as reportRoutes };
