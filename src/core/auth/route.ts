import { Router } from "express";
import { login, verifyToken } from "./service";

const router = Router();

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await login({ email, password });
    res.json(result);
  } catch (error) {
    const err = error as Error;
    res.status(400).json({ error: err.message, message: "Login gagal" });
  }
});

// GET /api/auth/me (opsional: memerlukan token)
router.get("/me", async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      res.status(401).json({ error: "UNAUTHORIZED", message: "Token tidak ada." });
      return;
    }
    const token = authHeader.split(" ")[1];
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: "INVALID_TOKEN", message: "Token tidak valid." });
      return;
    }
    res.json({ user: { id: payload.sub, roles: payload.roles } });
  } catch (error) {
    res.status(400).json({ error: (error as Error).message, message: "Terjadi kesalahan" });
  }
});

export { router as authRoutes };
