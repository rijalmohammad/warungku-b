import { prisma } from "../../lib/prisma";
import { getActiveConfig } from "../../core/config/loader";
import { createOrder } from "../../core/orders/service";
import { ApiError } from "../../core/middleware/errorHandler";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeToken(token: unknown): string {
  if (typeof token !== "string" || token.trim().length === 0) {
    throw new ApiError(404, "NOT_FOUND", "Meja tidak ditemukan atau QR tidak valid.");
  }
  return token.trim();
}

async function findTableByToken(token: unknown) {
  const qrToken = normalizeToken(token);
  const table = await prisma.diningTable.findUnique({ where: { qrToken } });
  if (!table) {
    throw new ApiError(404, "NOT_FOUND", "Meja tidak ditemukan atau QR tidak valid.");
  }
  return table;
}

/**
 * GET /api/public/tables/{token}/menu — menu publik untuk meja QR (FR-QR-02).
 * Hanya mengembalikan data menu + informasi meja terkait (NFR-07).
 */
export async function getPublicMenu(token: unknown) {
  const table = await findTableByToken(token);
  const config = getActiveConfig();
  const menu = await prisma.menuItem.findMany({ orderBy: { name: "asc" } });

  return {
    table: { id: table.id, number: table.number, seats: table.seats },
    outlet: { name: config.outlet.name, address: config.outlet.address },
    menu: menu.map((item) => ({
      id: item.id,
      name: item.name,
      price: item.price,
      description: item.description ?? null,
      photoUrl: item.photoUrl ?? null,
      soldOut: item.soldOut,
    })),
  };
}

/**
 * POST /api/public/tables/{token}/orders — pesanan mandiri QR (FR-QR-02).
 * Kanal & meja selalu dipaksa ke meja milik token; input meja/kanal dari klien
 * diabaikan (NFR-07). Pesanan ditandai source=QR untuk indikator kasir (FR-QR-03).
 */
export async function createQrOrder(token: unknown, body: unknown) {
  const table = await findTableByToken(token);
  if (!isRecord(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Body permintaan tidak valid.");
  }

  const created = await createOrder(
    {
      channel: "DINE_IN",
      tableId: table.id,
      customerName: body.customerName,
      items: body.items,
    },
    { source: "QR" }
  );

  // Respons publik dibatasi agar tidak membocorkan data internal/order lain.
  return {
    id: created.id,
    code: created.code,
    channel: created.channel,
    status: created.status,
    source: "QR",
    customerName: created.customerName,
    total: created.total,
    createdAt: created.createdAt,
    table: { id: table.id, number: table.number },
  };
}
