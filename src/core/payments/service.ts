import type { PaymentMethod } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { getActiveConfig } from "../config/loader";
import { emitOrderUpdated } from "../events/broadcaster";
import { ApiError } from "../middleware/errorHandler";

const VALID_METHODS: readonly PaymentMethod[] = ["CASH", "QRIS", "BANK_TRANSFER"];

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

function requireInt(value: unknown, field: string, min = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `Field '${field}' harus berupa bilangan bulat >= ${min}.`
    );
  }
  return value;
}

export interface PaymentReceipt {
  outletName: string;
  outletAddress: string;
  orderCode: string;
  paidAt: Date;
  items: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    note: string | null;
    subtotal: number;
  }>;
  total: number;
  paidAmount: number;
  cashReceived: number | null;
  change: number;
  isPaidInFull: boolean;
}

export interface PaymentResult {
  paymentId: number;
  orderId: number;
  method: PaymentMethod;
  total: number;
  amount: number;
  paidAmount: number;
  cashReceived: number | null;
  change: number;
  isPaidInFull: boolean;
  receipt: PaymentReceipt;
}

/**
 * POST /api/orders/:id/payments — mencatat pembayaran pesanan (FR-PAY-01/02).
 */
export async function payOrder(rawId: unknown, body: unknown): Promise<PaymentResult> {
  const orderId = parseId(rawId);
  if (!isRecord(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Body permintaan tidak valid.");
  }

  const methodRaw = body.method;
  if (typeof methodRaw !== "string" || !VALID_METHODS.includes(methodRaw as PaymentMethod)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Field 'method' tidak valid.");
  }
  const method = methodRaw as PaymentMethod;

  const config = getActiveConfig();
  if (!config.features.paymentMethods.includes(methodRaw as never)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `Metode pembayaran '${methodRaw}' tidak tersedia pada produk ini.`
    );
  }

  const amount = requireInt(body.amount, "amount", 1);

  let cashReceived: number | null = null;
  let senderName: string | null = null;

  if (method === "CASH") {
    cashReceived = requireInt(body.cashReceived, "cashReceived", 0);
    if (cashReceived < amount) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Field 'cashReceived' tidak boleh kurang dari jumlah pembayaran."
      );
    }
  } else if (method === "BANK_TRANSFER") {
    if (typeof body.senderName !== "string" || body.senderName.trim().length === 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "Field 'senderName' wajib diisi.");
    }
    senderName = body.senderName.trim();
  }

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      payments: true,
      orderItems: { include: { menuItem: { select: { name: true } } } },
    },
  });
  if (!order) {
    throw new ApiError(404, "NOT_FOUND", "Pesanan tidak ditemukan.");
  }
  if (order.status === "CANCELLED") {
    throw new ApiError(409, "CONFLICT", "Pesanan sudah dibatalkan.");
  }

  const alreadyPaid = (order.payments ?? []).reduce((sum, payment) => sum + payment.amount, 0);
  const remaining = order.total - alreadyPaid;
  if (remaining <= 0) {
    throw new ApiError(409, "CONFLICT", "Pesanan sudah lunas.");
  }
  if (amount > remaining) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `Jumlah pembayaran melebihi sisa tagihan (${remaining}).`
    );
  }

  const payment = await prisma.payment.create({
    data: {
      orderId,
      method,
      amount,
      cashReceived: method === "CASH" ? cashReceived : null,
      senderName,
    },
  });

  const paidAmount = alreadyPaid + amount;
  const change = method === "CASH" && cashReceived !== null ? cashReceived - amount : 0;
  const isPaidInFull = paidAmount >= order.total;

  emitOrderUpdated({ orderId: order.id, code: order.code, status: order.status });

  return {
    paymentId: payment.id,
    orderId: order.id,
    method,
    total: order.total,
    amount,
    paidAmount,
    cashReceived,
    change,
    isPaidInFull,
    receipt: {
      outletName: config.outlet.name,
      outletAddress: config.outlet.address,
      orderCode: order.code,
      paidAt: payment.paidAt,
      items: (order.orderItems ?? []).map((item) => ({
        name: item.menuItem?.name ?? `Menu #${item.menuItemId}`,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        note: item.note,
        subtotal: item.unitPrice * item.quantity,
      })),
      total: order.total,
      paidAmount,
      cashReceived,
      change,
      isPaidInFull,
    },
  };
}
