import type { Order, OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { getFeatureContext } from "../config/loader";
import type { ChannelName, FeatureContext } from "../config/types";
import { emitOrderUpdated } from "../events/broadcaster";
import { ApiError } from "../middleware/errorHandler";

const VALID_CHANNELS: readonly ChannelName[] = ["DINE_IN", "TAKEAWAY", "DELIVERY"];
const VALID_ORDER_STATUSES: readonly OrderStatus[] = [
  "NEW",
  "PREPARING",
  "READY",
  "COMPLETED",
  "CANCELLED",
];

const CHANNEL_FEATURE: Record<ChannelName, keyof FeatureContext> = {
  DINE_IN: "dineIn",
  TAKEAWAY: "takeaway",
  DELIVERY: "delivery",
};

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  NEW: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED"],
  READY: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

interface ValidatedItem {
  menuItemId: number;
  quantity: number;
  note: string | null;
  unitPrice: number;
}

interface DeliveryInput {
  recipientName: string;
  phone: string;
  address: string;
  fee: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseId(raw: unknown): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "ID pesanan tidak valid.");
  }
  return id;
}

function requireNonEmptyString(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", `Field '${field}' wajib diisi.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `Field '${field}' maksimal ${maxLength} karakter.`
    );
  }
  return trimmed;
}

function validatePositiveInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `Field '${field}' harus berupa bilangan bulat positif.`
    );
  }
  return value;
}

function validateChannel(raw: unknown): ChannelName {
  if (typeof raw !== "string" || !VALID_CHANNELS.includes(raw as ChannelName)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Field 'channel' tidak valid.");
  }
  const channel = raw as ChannelName;
  const features = getFeatureContext();
  if (!features[CHANNEL_FEATURE[channel]]) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `Kanal '${channel}' tidak tersedia pada produk ini.`
    );
  }
  return channel;
}

function validateDeliveryInfo(raw: unknown): DeliveryInput {
  if (!isRecord(raw)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Field 'deliveryInfo' wajib diisi.");
  }
  const fee = raw.fee;
  if (typeof fee !== "number" || !Number.isInteger(fee) || fee < 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Field 'deliveryInfo.fee' harus berupa bilangan bulat >= 0."
    );
  }
  return {
    recipientName: requireNonEmptyString(raw.recipientName, "deliveryInfo.recipientName", 100),
    phone: requireNonEmptyString(raw.phone, "deliveryInfo.phone", 30),
    address: requireNonEmptyString(raw.address, "deliveryInfo.address", 300),
    fee,
  };
}

async function resolveItems(raw: unknown): Promise<{ items: ValidatedItem[]; total: number }> {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Field 'items' wajib berisi minimal satu item."
    );
  }

  const parsed = raw.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new ApiError(400, "VALIDATION_ERROR", `Item ke-${index + 1} tidak valid.`);
    }
    const menuItemId = validatePositiveInt(entry.menuItemId, "menuItemId");
    const quantity = validatePositiveInt(entry.quantity, "quantity");
    if (entry.note !== undefined && entry.note !== null && typeof entry.note !== "string") {
      throw new ApiError(400, "VALIDATION_ERROR", "Field 'note' harus berupa teks.");
    }
    const optionChoiceIds = entry.optionChoiceIds;
    if (Array.isArray(optionChoiceIds) && optionChoiceIds.length > 0) {
      if (!getFeatureContext().itemOptions) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Opsi item tidak tersedia pada produk ini."
        );
      }
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Opsi item belum didukung pada versi ini."
      );
    }
    return {
      menuItemId,
      quantity,
      note: typeof entry.note === "string" ? entry.note.trim() || null : null,
    };
  });

  const ids = [...new Set(parsed.map((item) => item.menuItemId))];
  const menuItems = await prisma.menuItem.findMany({ where: { id: { in: ids } } });
  const menuById = new Map(menuItems.map((menu) => [menu.id, menu]));

  const items: ValidatedItem[] = [];
  let total = 0;
  for (const item of parsed) {
    const menu = menuById.get(item.menuItemId);
    if (!menu) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        `Item menu dengan ID ${item.menuItemId} tidak ditemukan.`
      );
    }
    if (menu.soldOut) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        `Item menu '${menu.name}' sedang habis.`
      );
    }
    const lineTotal = menu.price * item.quantity;
    total += lineTotal;
    items.push({ ...item, unitPrice: menu.price });
  }

  return { items, total };
}

/**
 * Generator kode antrean harian unik, mis. "A-023" (FR-ORD-02).
 * Nomor dihitung dari kode tertinggi hari ini dan otomatis reset esok hari.
 */
export async function generateDailyCode(now: Date = new Date()): Promise<string> {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);

  const todayOrders = await prisma.order.findMany({
    where: { createdAt: { gte: start, lt: end } },
    select: { code: true },
  });

  let maxNumber = 0;
  for (const order of todayOrders) {
    const match = /^A-(\d+)$/.exec(order.code);
    if (match) {
      maxNumber = Math.max(maxNumber, Number(match[1]));
    }
  }

  return `A-${String(maxNumber + 1).padStart(3, "0")}`;
}

const orderInclude = {
  orderItems: { include: { menuItem: { select: { name: true } } } },
  deliveryInfo: true,
  payments: true,
  table: { select: { id: true, number: true } },
} as const;

export async function listOrders(query: {
  status?: unknown;
  date?: unknown;
}): Promise<Order[]> {
  const where: Prisma.OrderWhereInput = {};

  if (query.status !== undefined && query.status !== "") {
    if (typeof query.status !== "string") {
      throw new ApiError(400, "VALIDATION_ERROR", "Query 'status' tidak valid.");
    }
    const statuses = query.status
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const invalid = statuses.find(
      (value) => !VALID_ORDER_STATUSES.includes(value as OrderStatus)
    );
    if (statuses.length === 0 || invalid) {
      throw new ApiError(400, "VALIDATION_ERROR", "Query 'status' tidak valid.");
    }
    where.status = { in: statuses as OrderStatus[] };
  }

  if (query.date !== undefined && query.date !== "") {
    if (typeof query.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(query.date)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Query 'date' harus berformat YYYY-MM-DD."
      );
    }
    const start = new Date(`${query.date}T00:00:00`);
    if (Number.isNaN(start.getTime())) {
      throw new ApiError(400, "VALIDATION_ERROR", "Query 'date' tidak valid.");
    }
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    where.createdAt = { gte: start, lt: end };
  }

  return prisma.order.findMany({
    where,
    include: orderInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export async function createOrder(
  body: unknown,
  options: { source?: "STAFF" | "QR" } = {}
) {
  if (!isRecord(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Body permintaan tidak valid.");
  }
  const features = getFeatureContext();
  const channel = validateChannel(body.channel);

  let customerName: string | null = null;
  let tableId: number | null = null;
  let deliveryInfo: DeliveryInput | null = null;

  if (channel === "TAKEAWAY") {
    customerName = requireNonEmptyString(body.customerName, "customerName", 100);
  } else if (channel === "DINE_IN") {
    if (!features.tableManagement) {
      throw new ApiError(400, "VALIDATION_ERROR", "Manajemen meja tidak tersedia pada produk ini.");
    }
    tableId = validatePositiveInt(body.tableId, "tableId");
    const table = await prisma.diningTable.findUnique({ where: { id: tableId } });
    if (!table) {
      throw new ApiError(400, "VALIDATION_ERROR", `Meja dengan ID ${tableId} tidak ditemukan.`);
    }
    if (body.customerName !== undefined && body.customerName !== null) {
      customerName = requireNonEmptyString(body.customerName, "customerName", 100);
    }
  } else {
    deliveryInfo = validateDeliveryInfo(body.deliveryInfo);
  }

  const { items, total: itemsTotal } = await resolveItems(body.items);
  const total = itemsTotal + (deliveryInfo?.fee ?? 0);
  const code = await generateDailyCode();

  const created = await prisma.order.create({
    data: {
      code,
      channel,
      status: "NEW",
      customerName,
      total,
      ...(options.source === "QR" ? { source: "QR" as const } : {}),
      ...(tableId !== null ? { table: { connect: { id: tableId } } } : {}),
      orderItems: {
        create: items.map((item) => ({
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          note: item.note,
        })),
      },
      ...(deliveryInfo ? { deliveryInfo: { create: deliveryInfo } } : {}),
    },
    include: orderInclude,
  });

  emitOrderUpdated({ orderId: created.id, code: created.code, status: created.status });
  return created;
}

export async function updateOrder(rawId: unknown, body: unknown) {
  const id = parseId(rawId);
  if (!isRecord(body) || !Array.isArray(body.items)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Field 'items' wajib berupa array.");
  }

  const existing = await prisma.order.findUnique({
    where: { id },
    include: orderInclude,
  });
  if (!existing) {
    throw new ApiError(404, "NOT_FOUND", "Pesanan tidak ditemukan.");
  }
  if (existing.status !== "NEW") {
    throw new ApiError(
      409,
      "CONFLICT",
      "Pesanan hanya dapat diubah saat berstatus NEW."
    );
  }

  const { items, total: itemsTotal } = await resolveItems(body.items);
  const deliveryFee = existing.deliveryInfo?.fee ?? 0;
  const total = itemsTotal + deliveryFee;

  const updated = await prisma.order.update({
    where: { id },
    data: {
      total,
      orderItems: {
        deleteMany: {},
        create: items.map((item) => ({
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          note: item.note,
        })),
      },
    },
    include: orderInclude,
  });

  emitOrderUpdated({ orderId: updated.id, code: updated.code, status: updated.status });
  return updated;
}

export async function updateOrderStatus(
  rawId: unknown,
  body: unknown,
  actorRoles: string[]
) {
  const id = parseId(rawId);
  if (!isRecord(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Body permintaan tidak valid.");
  }

  const target = body.status;
  if (
    typeof target !== "string" ||
    !["PREPARING", "READY", "COMPLETED", "CANCELLED"].includes(target)
  ) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Field 'status' harus salah satu dari PREPARING, READY, COMPLETED, CANCELLED."
    );
  }
  const nextStatus = target as OrderStatus;

  const isPrivileged = actorRoles.includes("OWNER") || actorRoles.includes("CASHIER");
  if (!isPrivileged && nextStatus !== "PREPARING" && nextStatus !== "READY") {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Dapur hanya dapat memajukan status ke PREPARING atau READY."
    );
  }

  let cancelReason: string | null = null;
  if (nextStatus === "CANCELLED") {
    cancelReason = requireNonEmptyString(body.cancelReason, "cancelReason", 300);
  }

  const existing = await prisma.order.findUnique({
    where: { id },
    include: { payments: true },
  });
  if (!existing) {
    throw new ApiError(404, "NOT_FOUND", "Pesanan tidak ditemukan.");
  }

  if (!ALLOWED_TRANSITIONS[existing.status].includes(nextStatus)) {
    throw new ApiError(
      409,
      "CONFLICT",
      `Tidak dapat mengubah status dari ${existing.status} ke ${nextStatus}.`
    );
  }

  const paidAmount = (existing.payments ?? []).reduce(
    (sum, payment) => sum + payment.amount,
    0
  );
  const isPaidInFull = paidAmount >= existing.total;
  const features = getFeatureContext();

  // FR-PAY-05: Bayar di Awal — pesanan harus lunas sebelum masuk PREPARING.
  if (nextStatus === "PREPARING" && features.payFirst && !isPaidInFull) {
    throw new ApiError(
      409,
      "PAYMENT_REQUIRED",
      "Pesanan harus lunas sebelum diproses (Bayar di Awal)."
    );
  }

  // FR-PAY-06: Bayar di Akhir — pesanan tidak boleh COMPLETED sebelum lunas.
  if (nextStatus === "COMPLETED" && features.payLater && !isPaidInFull) {
    throw new ApiError(
      409,
      "PAYMENT_REQUIRED",
      "Pesanan harus lunas sebelum diselesaikan (Bayar di Akhir)."
    );
  }

  const updated = await prisma.order.update({
    where: { id },
    data: {
      status: nextStatus,
      ...(cancelReason !== null ? { cancelReason } : {}),
    },
  });

  emitOrderUpdated({ orderId: updated.id, code: updated.code, status: updated.status });
  return { id: updated.id, status: updated.status };
}
