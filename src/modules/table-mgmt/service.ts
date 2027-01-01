import { randomUUID } from "node:crypto";
import type { OrderStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../core/middleware/errorHandler";

const ACTIVE_ORDER_STATUSES: OrderStatus[] = ["NEW", "PREPARING", "READY"];

export type TableStatus = "Terisi" | "Kosong";

export interface TableView {
  id: number;
  number: number;
  seats: number;
  qrToken: string;
  status: TableStatus;
  activeOrders: Array<{ id: number; code: string; status: string }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requirePositiveInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `Field '${field}' harus berupa bilangan bulat positif.`
    );
  }
  return value;
}

function isPrismaError(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

/**
 * Daftar meja beserta status Terisi/Kosong (FR-TBL-01, FR-TBL-02).
 * Meja dianggap terisi bila memiliki pesanan aktif (NEW/PREPARING/READY).
 */
export async function listTables(): Promise<TableView[]> {
  const tables = await prisma.diningTable.findMany({
    include: {
      orders: {
        where: { status: { in: ACTIVE_ORDER_STATUSES } },
        select: { id: true, code: true, status: true },
      },
    },
    orderBy: { number: "asc" },
  });

  return tables.map((table) => {
    const activeOrders = table.orders ?? [];
    return {
      id: table.id,
      number: table.number,
      seats: table.seats,
      qrToken: table.qrToken,
      status: activeOrders.length > 0 ? "Terisi" : "Kosong",
      activeOrders,
    };
  });
}

/**
 * Menambah meja baru (FR-TBL-01). Hanya untuk OWNER.
 */
export async function createTable(body: unknown): Promise<TableView> {
  if (!isRecord(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Body permintaan tidak valid.");
  }
  const number = requirePositiveInt(body.number, "number");
  const seats = requirePositiveInt(body.seats, "seats");

  try {
    const table = await prisma.diningTable.create({
      data: { number, seats, qrToken: randomUUID() },
    });
    return {
      id: table.id,
      number: table.number,
      seats: table.seats,
      qrToken: table.qrToken,
      status: "Kosong",
      activeOrders: [],
    };
  } catch (error) {
    if (isPrismaError(error, "P2002")) {
      throw new ApiError(409, "CONFLICT", `Meja nomor ${number} sudah terdaftar.`);
    }
    throw error;
  }
}
