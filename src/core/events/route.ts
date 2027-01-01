import { Router, type Request, type Response } from "express";
import { verifyToken } from "../auth/service";
import { AUTHENTICATED } from "../../middleware/auth";
import { onOrderUpdated } from "./broadcaster";

const router = Router();

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice("Bearer ".length).trim();
  }
  const queryToken = req.query.token;
  return typeof queryToken === "string" && queryToken.trim().length > 0
    ? queryToken.trim()
    : null;
}

/**
 * GET /api/events — Server-Sent Events untuk perubahan pesanan (NFR-02).
 * Token dapat dikirim lewat header Authorization atau query `?token=`
 * (EventSource browser tidak bisa mengatur header custom).
 */
router.get("/", (req: Request, res: Response) => {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: "UNAUTHORIZED", message: "Token tidak ada." });
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: "INVALID_TOKEN", message: "Token tidak valid atau sudah kedaluwarsa." });
    return;
  }

  const hasRole = AUTHENTICATED.some((role) => payload.roles.includes(role));
  if (!hasRole) {
    res.status(403).json({ error: "FORBIDDEN", message: "Akses ditolak." });
    return;
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();
  res.write(": connected\n\n");

  const unsubscribe = onOrderUpdated((event) => {
    res.write(`event: order_updated\ndata: ${JSON.stringify(event)}\n\n`);
  });

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n");
  }, 15_000);

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

export { router as eventRoutes };
