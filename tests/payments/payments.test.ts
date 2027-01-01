import { createServer, type AddressInfo, type Server } from "node:http";
import { sign } from "jsonwebtoken";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { initializeConfig, resetConfigForTests } from "../../src/core/config/loader";
import { onOrderUpdated } from "../../src/core/events/broadcaster";

const mocks = vi.hoisted(() => ({
  orderFindUnique: vi.fn(),
  paymentCreate: vi.fn(),
}));

vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    order: { findUnique: mocks.orderFindUnique },
    payment: { create: mocks.paymentCreate },
  },
}));

const JWT_SECRET = "test-jwt-secret";
const FEATURE_MODEL_PATH = resolve(process.cwd(), "config/feature-model.json");
const P1_CONFIG_PATH = resolve(process.cwd(), "config/products/p1-warung-basic.json");
const PAID_AT = new Date("2026-12-12T10:35:00.000Z");

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  initializeConfig({
    featureModelPath: FEATURE_MODEL_PATH,
    productConfigPath: P1_CONFIG_PATH,
  });
  server = createServer(createApp());
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((done) => server.close(() => done()));
  resetConfigForTests();
});

beforeEach(() => {
  mocks.orderFindUnique.mockReset();
  mocks.paymentCreate.mockReset();
});

function request(
  method: string,
  path: string,
  roles: string[] | null,
  body?: unknown
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (roles) {
    headers.Authorization = `Bearer ${sign({ sub: "usr-01", roles }, JWT_SECRET, { expiresIn: "12h" })}`;
  }
  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function baseOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    code: "A-001",
    status: "NEW",
    total: 50000,
    payments: [],
    orderItems: [
      {
        menuItemId: 1,
        quantity: 2,
        unitPrice: 25000,
        note: "tanpa bawang",
        menuItem: { name: "Nasi Goreng Spesial" },
      },
    ],
    ...overrides,
  };
}

function mockPaymentCreated(method = "CASH", amount = 50000, cashReceived: number | null = 100000) {
  mocks.paymentCreate.mockImplementation(async ({ data }) => ({
    id: 89,
    orderId: data.orderId,
    method: data.method,
    amount: data.amount,
    cashReceived: data.cashReceived,
    senderName: data.senderName,
    paidAt: PAID_AT,
  }));
  return method;
}

describe("POST /api/orders/:id/payments (FR-PAY-01, FR-PAY-02)", () => {
  it("mencatat pembayaran tunai dan menghitung kembalian", async () => {
    mocks.orderFindUnique.mockResolvedValue(baseOrder());
    mockPaymentCreated();

    const res = await request("POST", "/api/orders/1/payments", ["CASHIER"], {
      method: "CASH",
      amount: 50000,
      cashReceived: 100000,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({
      paymentId: 89,
      orderId: 1,
      method: "CASH",
      total: 50000,
      paidAmount: 50000,
      cashReceived: 100000,
      change: 50000,
      isPaidInFull: true,
    });
    expect(body.receipt).toMatchObject({
      outletName: "Warung Bu Rina",
      outletAddress: "Jl. Pasar Baru No. 8, Bandung",
      orderCode: "A-001",
      items: [
        {
          name: "Nasi Goreng Spesial",
          quantity: 2,
          unitPrice: 25000,
          note: "tanpa bawang",
          subtotal: 50000,
        },
      ],
      total: 50000,
      paidAmount: 50000,
      cashReceived: 100000,
      change: 50000,
      isPaidInFull: true,
    });

    expect(mocks.paymentCreate).toHaveBeenCalledWith({
      data: {
        orderId: 1,
        method: "CASH",
        amount: 50000,
        cashReceived: 100000,
        senderName: null,
      },
    });
  });

  it("mendukung pembayaran sebagian dan menghitung sisa", async () => {
    mocks.orderFindUnique.mockResolvedValue(
      baseOrder({ payments: [{ amount: 10000 }] })
    );
    mockPaymentCreated("CASH", 20000, 50000);

    const res = await request("POST", "/api/orders/1/payments", ["OWNER"], {
      method: "CASH",
      amount: 20000,
      cashReceived: 50000,
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      paidAmount: 30000,
      change: 30000,
      isPaidInFull: false,
    });
  });

  it("menolak uang tunai kurang dari jumlah pembayaran", async () => {
    mocks.orderFindUnique.mockResolvedValue(baseOrder());

    const res = await request("POST", "/api/orders/1/payments", ["CASHIER"], {
      method: "CASH",
      amount: 50000,
      cashReceived: 40000,
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    expect(mocks.paymentCreate).not.toHaveBeenCalled();
  });

  it("menolak jumlah pembayaran melebihi sisa tagihan", async () => {
    mocks.orderFindUnique.mockResolvedValue(baseOrder());

    const res = await request("POST", "/api/orders/1/payments", ["CASHIER"], {
      method: "CASH",
      amount: 60000,
      cashReceived: 100000,
    });
    expect(res.status).toBe(400);
  });

  it("menolak pesanan yang sudah lunas atau dibatalkan (409)", async () => {
    mocks.orderFindUnique.mockResolvedValue(
      baseOrder({ payments: [{ amount: 50000 }] })
    );
    const paid = await request("POST", "/api/orders/1/payments", ["CASHIER"], {
      method: "CASH",
      amount: 10000,
      cashReceived: 10000,
    });
    expect(paid.status).toBe(409);

    mocks.orderFindUnique.mockResolvedValue(baseOrder({ status: "CANCELLED" }));
    const cancelled = await request("POST", "/api/orders/1/payments", ["CASHIER"], {
      method: "CASH",
      amount: 10000,
      cashReceived: 10000,
    });
    expect(cancelled.status).toBe(409);
  });

  it("404 bila pesanan tidak ditemukan", async () => {
    mocks.orderFindUnique.mockResolvedValue(null);
    const res = await request("POST", "/api/orders/99/payments", ["CASHIER"], {
      method: "CASH",
      amount: 50000,
      cashReceived: 50000,
    });
    expect(res.status).toBe(404);
  });

  it("memvalidasi body, id, dan metode pembayaran produk", async () => {
    const cases: Array<{ path: string; body: unknown }> = [
      { path: "/api/orders/abc/payments", body: { method: "CASH", amount: 50000, cashReceived: 50000 } },
      { path: "/api/orders/1/payments", body: [] },
      { path: "/api/orders/1/payments", body: { method: "CASH", amount: 50000 } },
      { path: "/api/orders/1/payments", body: { method: "CASH", amount: 0, cashReceived: 0 } },
      { path: "/api/orders/1/payments", body: { method: "CASH", amount: 10.5, cashReceived: 100 } },
      { path: "/api/orders/1/payments", body: { method: "CASH", amount: "50000", cashReceived: 100000 } },
      { path: "/api/orders/1/payments", body: { method: "CASH", amount: 50000, cashReceived: -1 } },
      { path: "/api/orders/1/payments", body: { method: "TRANSFER", amount: 50000 } },
      { path: "/api/orders/1/payments", body: { method: "QRIS", amount: 50000 } },
      { path: "/api/orders/1/payments", body: { method: "BANK_TRANSFER", amount: 50000, senderName: "Budi" } },
    ];

    for (const c of cases) {
      const res = await request("POST", c.path, ["CASHIER"], c.body);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    }
    expect(mocks.orderFindUnique).not.toHaveBeenCalled();
  });

  it("RBAC: KITCHEN 403, tanpa token 401", async () => {
    const kitchen = await request("POST", "/api/orders/1/payments", ["KITCHEN"], {
      method: "CASH",
      amount: 50000,
      cashReceived: 50000,
    });
    expect(kitchen.status).toBe(403);

    const noToken = await request("POST", "/api/orders/1/payments", null, {});
    expect(noToken.status).toBe(401);
  });

  it("menyiarkan event order_updated setelah pembayaran", async () => {
    mocks.orderFindUnique.mockResolvedValue(baseOrder());
    mockPaymentCreated();
    const listener = vi.fn();
    const unsubscribe = onOrderUpdated(listener);
    try {
      const res = await request("POST", "/api/orders/1/payments", ["CASHIER"], {
        method: "CASH",
        amount: 50000,
        cashReceived: 50000,
      });
      expect(res.status).toBe(200);
      expect(listener).toHaveBeenCalledWith({ orderId: 1, code: "A-001", status: "NEW" });
    } finally {
      unsubscribe();
    }
  });
});
