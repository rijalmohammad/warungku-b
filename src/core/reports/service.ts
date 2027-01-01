import { prisma } from "../../lib/prisma";
import { ApiError } from "../middleware/errorHandler";

export interface SalesReport {
  totalOrders: number;
  totalRevenue: number;
  revenueByMethod: Record<string, number>;
  revenueByChannel: Record<string, number>;
  topItems: Array<{ name: string; quantitySold: number; revenue: number }>;
}

function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateParam(value: unknown, field: string): Date {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, "VALIDATION_ERROR", `Query '${field}' harus berformat YYYY-MM-DD.`);
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new ApiError(400, "VALIDATION_ERROR", `Query '${field}' tidak valid.`);
  }
  return date;
}

function resolveRange(query: { from?: unknown; to?: unknown }): { start: Date; end: Date } {
  const today = toDateString(new Date());
  const fromRaw =
    query.from !== undefined && query.from !== ""
      ? query.from
      : query.to !== undefined && query.to !== ""
        ? query.to
        : today;
  const toRaw =
    query.to !== undefined && query.to !== ""
      ? query.to
      : query.from !== undefined && query.from !== ""
        ? query.from
        : today;

  const start = parseDateParam(fromRaw, "from");
  const endDay = parseDateParam(toRaw, "to");
  if (start.getTime() > endDay.getTime()) {
    throw new ApiError(400, "VALIDATION_ERROR", "Query 'from' tidak boleh setelah 'to'.");
  }
  const end = new Date(endDay);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

/**
 * GET /api/reports/sales — laporan penjualan harian (FR-REP-01, FR-REP-02).
 */
export async function getSalesReport(query: {
  from?: unknown;
  to?: unknown;
}): Promise<SalesReport> {
  const { start, end } = resolveRange(query);

  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: start, lt: end },
      status: { not: "CANCELLED" },
    },
    include: {
      payments: true,
      orderItems: { include: { menuItem: { select: { name: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });

  let totalRevenue = 0;
  const revenueByMethod: Record<string, number> = {};
  const revenueByChannel: Record<string, number> = {};
  const itemTotals = new Map<string, { name: string; quantitySold: number; revenue: number }>();

  for (const order of orders) {
    const payments = order.payments ?? [];
    const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
    if (paid <= 0) continue;

    totalRevenue += paid;
    revenueByChannel[order.channel] = (revenueByChannel[order.channel] ?? 0) + paid;
    for (const payment of payments) {
      revenueByMethod[payment.method] = (revenueByMethod[payment.method] ?? 0) + payment.amount;
    }
    for (const item of order.orderItems ?? []) {
      const name = item.menuItem?.name ?? `Menu #${item.menuItemId}`;
      const current = itemTotals.get(name) ?? { name, quantitySold: 0, revenue: 0 };
      current.quantitySold += item.quantity;
      current.revenue += item.unitPrice * item.quantity;
      itemTotals.set(name, current);
    }
  }

  const topItems = [...itemTotals.values()]
    .sort((a, b) => b.quantitySold - a.quantitySold || b.revenue - a.revenue)
    .slice(0, 5);

  return {
    totalOrders: orders.length,
    totalRevenue,
    revenueByMethod,
    revenueByChannel,
    topItems,
  };
}
