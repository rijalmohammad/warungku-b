import { Router, type NextFunction, type Request, type Response } from "express";
import { getStaffProfile, login, verifyToken } from "./service";

const router = Router();

// POST /api/auth/login
router.post("/login", (req: Request, res: Response, next: NextFunction) => {
  login(req.body ?? {})
    .then((result) => res.json(result))
    .catch(next);
});

// GET /api/auth/me
router.get("/me", (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Token tidak ada." });
    return;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: "INVALID_TOKEN", message: "Token tidak valid." });
    return;
  }

  getStaffProfile(payload.sub)
    .then((user) => {
      if (!user) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Staf tidak aktif." });
        return;
      }
      res.json({ user });
    })
    .catch(next);
});

export { router as authRoutes };
