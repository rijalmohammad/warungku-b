import { createServer, type AddressInfo, type Server } from "node:http";
import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";

const mocks = vi.hoisted(() => ({
  orderFindMany: vi.fn(),
}));

vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    order: { findMany: mocks.orderFindMany },
  },
}));

const JWT_SECRET = "test-jwt-secret";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  server = createServer(createApp());
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((done) => server.close(() => done()));
});

beforeEach(() => {
  mocks.orderFindMany.mockReset();
});

function request(path: string, roles: string[] | null) {
  const headers: Record<string, string> = {};
  if (roles) {
    headers.Authorization = `Bearer ${sign({ sub: "usr-01", roles }, JWT_SECRET, { expiresIn: "12h" })}`;
  }
  return fetch(`${baseUrl}${path}`, { headers });
}

describe("GET /api/reports/sales (FR-REP-01, FR-REP-02)", () => {
  it("menghitung total, pendapatan per metode/kanal, dan top items", async () => {
    mocks.orderFindMany.mockResolvedValue([
      {
        id: 1,
        channel: "TAKEAWAY",
        status: "COMPLETED",
        payments: [{ method: "CASH", amount: 50000 }],
        orderItems: [
          { menuItemId: 1, quantity: 2, unitPrice: 25000, menuItem: { name: "Nasi Goreng" } },
        ],
      },
      {
        id: 2,
        channel: "DINE_IN",
        status: "COMPLETED",
        payments: [
          { method: "CASH", amount: 20000 },
          { method: "QRIS", amount: 10000 },
        ],
        orderItems: [
          { menuItemId: 2, quantity: 1, unitPrice: 30000, menuItem: { name: "Es Teh" } },
        ],
      },
      {
        id: 3,
        channel: "TAKEAWAY",
        status: "NEW",
        payments: [],
        orderItems: [
          { menuItemId: 1, quantity: 5, unitPrice: 25000, menuItem: { name: "Nasi Goreng" } },
        ],
      },
    ]);

    const res = await request(
      "/api/reports/sales?from=2026-12-12&to=2026-12-12",
      ["OWNER"]
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      totalOrders: 3,
      totalRevenue: 80000,
      revenueByMethod: { CASH: 70000, QRIS: 10000 },
      revenueByChannel: { TAKEAWAY: 50000, DINE_IN: 30000 },
      topItems: [
        { name: "Nasi Goreng", quantitySold: 2, revenue: 50000 },
        { name: "Es Teh", quantitySold: 1, revenue: 30000 },
      ],
    });
  });

  it("memfilter rentang tanggal dan mengecualikan pesanan CANCELLED", async () => {
    mocks.orderFindMany.mockResolvedValue([]);

    const res = await request(
      "/api/reports/sales?from=2026-12-01&to=2026-12-07",
      ["OWNER"]
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      totalOrders: 0,
      totalRevenue: 0,
      revenueByMethod: {},
      revenueByChannel: {},
      topItems: [],
    });

    const args = mocks.orderFindMany.mock.calls[0][0];
    expect(args.where.status).toEqual({ not: "CANCELLED" });
    expect(args.where.createdAt.gte).toEqual(new Date(2026, 11, 1));
    expect(args.where.createdAt.lt).toEqual(new Date(2026, 11, 8));
  });

  it("default ke hari ini bila query tidak diberikan; single param = satu hari", async () => {
    mocks.orderFindMany.mockResolvedValue([]);

    await request("/api/reports/sales", ["OWNER"]);
    const todayArgs = mocks.orderFindMany.mock.calls[0][0];
    expect(todayArgs.where.createdAt.gte).toBeInstanceOf(Date);
    expect(todayArgs.where.createdAt.lt).toBeInstanceOf(Date);

    await request("/api/reports/sales?from=2026-12-05", ["OWNER"]);
    const fromArgs = mocks.orderFindMany.mock.calls[1][0];
    expect(fromArgs.where.createdAt.gte).toEqual(new Date(2026, 11, 5));
    expect(fromArgs.where.createdAt.lt).toEqual(new Date(2026, 11, 6));

    await request("/api/reports/sales?to=2026-12-05", ["OWNER"]);
    const toArgs = mocks.orderFindMany.mock.calls[2][0];
    expect(toArgs.where.createdAt.gte).toEqual(new Date(2026, 11, 5));
    expect(toArgs.where.createdAt.lt).toEqual(new Date(2026, 11, 6));
  });

  it("mengurutkan top items dan membatasi 5 teratas", async () => {
    const items = Array.from({ length: 6 }, (_, index) => ({
      menuItemId: index + 1,
      quantity: index + 1,
      unitPrice: 1000,
      menuItem: { name: `Menu ${index + 1}` },
    }));
    mocks.orderFindMany.mockResolvedValue([
      {
        channel: "TAKEAWAY",
        payments: [{ method: "CASH", amount: 1000 }],
        orderItems: items,
      },
    ]);

    const res = await request("/api/reports/sales?from=2026-12-12&to=2026-12-12", ["OWNER"]);
    const body = await res.json();
    expect(body.topItems).toHaveLength(5);
    expect(body.topItems[0]).toEqual({ name: "Menu 6", quantitySold: 6, revenue: 6000 });
    expect(body.topItems[4]).toEqual({ name: "Menu 2", quantitySold: 2, revenue: 2000 });
  });

  it("menggunakan fallback nama item bila relasi menuItem tidak ada", async () => {
    mocks.orderFindMany.mockResolvedValue([
      {
        channel: "TAKEAWAY",
        payments: [{ method: "CASH", amount: 10000 }],
        orderItems: [{ menuItemId: 9, quantity: 1, unitPrice: 10000 }],
      },
    ]);
    const res = await request("/api/reports/sales?from=2026-12-12&to=2026-12-12", ["OWNER"]);
    const body = await res.json();
    expect(body.topItems).toEqual([{ name: "Menu #9", quantitySold: 1, revenue: 10000 }]);
  });

  it("menolak parameter tanggal tidak valid dengan 400", async () => {
    const bad = [
      "?from=12-12-2026&to=2026-12-12",
      "?from=2026-12-12&to=2026-02-31",
      "?from=2026-12-10&to=2026-12-01",
    ];
    for (const query of bad) {
      const res = await request(`/api/reports/sales${query}`, ["OWNER"]);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    }
    expect(mocks.orderFindMany).not.toHaveBeenCalled();
  });

  it("RBAC: hanya OWNER", async () => {
    expect((await request("/api/reports/sales", ["CASHIER"])).status).toBe(403);
    expect((await request("/api/reports/sales", ["KITCHEN"])).status).toBe(403);
    expect((await request("/api/reports/sales", null)).status).toBe(401);
  });
});
