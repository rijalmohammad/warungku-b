import { Router, Request, Response } from "express";

const router = Router();

// GET /api/menu-items - Baca: bisa OWNER atau CASHIER
router.get(
  "/",
  async (req: Request, res: Response) => {
    try {
      // Cek role terlebih dahulu
      const user = (req as any).user;
      if (!user || !user.roles) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Token tidak ada." });
        return;
      }
      const hasRole = user.roles.some((r: string) => ["OWNER", "CASHIER"].includes(r));
      if (!hasRole) {
        res.status(403).json({ error: "FORBIDDEN", message: "Akses ditolak." });
        return;
      }
      
      // dummy response sementara
      const items = [
        { id: 1, name: "Nasi Goreng", price: 25000, soldOut: false },
        { id: 2, name: "Es Teh", price: 3000, soldOut: true },
      ];
      res.json(items);
    } catch (error) {
      res.status(500).json({ error: "INTERNAL_ERROR", message: "Gagal mengambil menu" });
    }
  }
);

// POST /api/menu-items - Tulis: hanya OWNER
router.post(
  "/",
  async (req: Request, res: Response) => {
    try {
      // Cek role terlebih dahulu
      const user = (req as any).user;
      if (!user || !user.roles) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Token tidak ada." });
        return;
      }
      const hasRole = user.roles.some((r: string) => ["OWNER"].includes(r));
      if (!hasRole) {
        res.status(403).json({ error: "FORBIDDEN", message: "Akses ditolak." });
        return;
      }
      
      const { name, price } = req.body as { name: string; price: number };
      if (!name || price == null) {
        res.status(400).json({
          error: "VALIDATION_ERROR",
          message: "Field 'name' dan 'price' wajib diisi.",
        });
        return;
      }
      const newItem = {
        id: Date.now(),
        name: name.trim(),
        price,
        soldOut: false,
      };
      res.status(201).json(newItem);
    } catch (error) {
      res.status(500).json({ error: "INTERNAL_ERROR", message: "Gagal membuat menu" });
    }
  }
);

// PATCH /api/menu-items/:id - Update
router.patch(
  "/:id",
  async (req: Request, res: Response) => {
    try {
      // Cek role terlebih dahulu
      const user = (req as any).user;
      if (!user || !user.roles) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Token tidak ada." });
        return;
      }
      const hasRole = user.roles.some((r: string) => ["OWNER", "CASHIER"].includes(r));
      if (!hasRole) {
        res.status(403).json({ error: "FORBIDDEN", message: "Akses ditolak." });
        return;
      }
      
      const { soldOut } = req.body as { soldOut: boolean };
      res.json({ id: Number(req.params.id), soldOut });
    } catch (error) {
      res.status(500).json({ error: "INTERNAL_ERROR", message: "Gagal update menu" });
    }
  }
);

// DELETE /api/menu-items/:id - Hapus: hanya OWNER
router.delete(
  "/:id",
  async (req: Request, res: Response) => {
    try {
      // Cek role terlebih dahulu
      const user = (req as any).user;
      if (!user || !user.roles) {
        res.status(401).json({ error: "UNAUTHORIZED", message: "Token tidak ada." });
        return;
      }
      const hasRole = user.roles.some((r: string) => ["OWNER"].includes(r));
      if (!hasRole) {
        res.status(403).json({ error: "FORBIDDEN", message: "Akses ditolak." });
        return;
      }
      res.json({ deleted: true, id: Number(req.params.id) });
    } catch (error) {
      res.status(500).json({ error: "INTERNAL_ERROR", message: "Gagal menghapus menu" });
    }
  }
);

export { router as menuRoutes };
