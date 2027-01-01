import { createServer, type AddressInfo, type Server } from "node:http";
import { sign } from "jsonwebtoken";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { initializeConfig, resetConfigForTests } from "../../src/core/config/loader";

const mocks = vi.hoisted(() => ({
  menuFindMany: vi.fn(),
  tableFindUnique: vi.fn(),
  orderFindMany: vi.fn(),
  orderFindUnique: vi.fn(),
  orderCreate: vi.fn(),
  orderUpdate: vi.fn(),
}));

vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    menuItem: { findMany: mocks.menuFindMany },
    diningTable: { findUnique: mocks.tableFindUnique },
    order: {
      findMany: mocks.orderFindMany,
      findUnique: mocks.orderFindUnique,
      create: mocks.orderCreate,
      update: mocks.orderUpdate,
    },
  },
}));

const JWT_SECRET = "test-jwt-secret";
const FEATURE_MODEL_PATH = resolve(process.cwd(), "config/feature-model.json");
const P1_CONFIG_PATH = resolve(process.cwd(), "config/products/p1-warung-basic.json");
const P2_CONFIG_PATH = resolve(process.cwd(), "config/products/p2-kafe-dine-in.json");
const P3_CONFIG_PATH = resolve(process.cwd(), "config/products/p3-cloud-kitchen.json");

const MENU = [
  { id: 1, name: "Nasi Goreng Spesial", price: 25000, soldOut: false },
  { id: 2, name: "Es Teh Manis", price: 5000, soldOut: false },
];

let server: Server;
let baseUrl: string;

function useProduct(path: string) {
  initializeConfig({ featureModelPath: FEATURE_MODEL_PATH, productConfigPath: path });
}

beforeAll(async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  useProduct(P2_CONFIG_PATH);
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
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.menuFindMany.mockResolvedValue(MENU);
  mocks.orderFindMany.mockResolvedValue([]);
  useProduct(P2_CONFIG_PATH);
});

function request(method: string, path: string, roles: string[] | null, body?: unknown) {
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

function mockCreate() {
  mocks.orderCreate.mockImplementation(async ({ data }) => ({
    id: 418,
    code: data.code,
    channel: data.channel,
    status: "NEW",
    total: data.total,
    customerName: data.customerName ?? null,
    cancelReason: null,
    createdAt: new Date().toISOString(),
    orderItems: [],
    deliveryInfo: data.deliveryInfo?.create ?? null,
    table: data.table?.connect ?? null,
    payments: [],
  }));
}

describe("Kanal DINE_IN — Batasan C1 / FR-ORD-05 (P2)", () => {
  it("membuat pesanan DINE_IN yang terhubung ke meja", async () => {
    mocks.tableFindUnique.mockResolvedValue({ id: 4, number: 4, seats: 4, qrToken: "qr" });
    mockCreate();

    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "DINE_IN",
      tableId: 4,
      items: [{ menuItemId: 1, quantity: 2 }],
    });
    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      channel: "DINE_IN",
      status: "NEW",
      total: 50000,
    });

    expect(mocks.tableFindUnique).toHaveBeenCalledWith({ where: { id: 4 } });
    expect(mocks.orderCreate).toHaveBeenCalledWith({
      data: {
        code: "A-001",
        channel: "DINE_IN",
        status: "NEW",
        customerName: null,
        total: 50000,
        table: { connect: { id: 4 } },
        orderItems: {
          create: [{ menuItemId: 1, quantity: 2, unitPrice: 25000, note: null }],
        },
      },
      include: {
        orderItems: { include: { menuItem: { select: { name: true } } } },
        deliveryInfo: true,
        payments: true,
        table: { select: { id: true, number: true } },
      },
    });
  });

  it("menolak DINE_IN tanpa tableId (wajib terhubung ke meja)", async () => {
    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "DINE_IN",
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    expect(mocks.orderCreate).not.toHaveBeenCalled();
  });

  it("menolak DINE_IN bila meja tidak ditemukan", async () => {
    mocks.tableFindUnique.mockResolvedValue(null);

    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "DINE_IN",
      tableId: 99,
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    expect(mocks.orderCreate).not.toHaveBeenCalled();
  });

  it("menolak DINE_IN bila tableId tidak berupa bilangan bulat positif", async () => {
    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "DINE_IN",
      tableId: "empat",
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(400);
  });

  it("DINE_IN tidak tersedia di P1 (kanal tidak aktif)", async () => {
    useProduct(P1_CONFIG_PATH);

    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "DINE_IN",
      tableId: 1,
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
  });

  it("DELIVERY tidak tersedia di P2 (kanal tidak aktif)", async () => {
    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "DELIVERY",
      deliveryInfo: {
        recipientName: "Siti",
        phone: "0812",
        address: "Jl. Mawar",
        fee: 10000,
      },
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(400);
  });

  it("Bayar di Akhir (P2): boleh PREPARING sebelum lunas", async () => {
    mocks.orderFindUnique.mockResolvedValue({
      id: 7,
      code: "A-007",
      status: "NEW",
      total: 25000,
      payments: [],
    });
    mocks.orderUpdate.mockImplementation(async ({ data }) => ({
      id: 7,
      code: "A-007",
      ...data,
    }));

    const res = await request("POST", "/api/orders/7/status", ["CASHIER"], {
      status: "PREPARING",
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ id: 7, status: "PREPARING" });
  });
});

describe("Kanal DELIVERY — FR-ORD-07 / P3", () => {
  beforeEach(() => {
    useProduct(P3_CONFIG_PATH);
  });

  it("membuat pesanan DELIVERY dengan DeliveryInfo dan total termasuk ongkir", async () => {
    mockCreate();

    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "DELIVERY",
      deliveryInfo: {
        recipientName: "Siti",
        phone: "08123456789",
        address: "Jl. Mawar No. 5",
        fee: 10000,
      },
      items: [{ menuItemId: 1, quantity: 2 }],
    });
    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({
      channel: "DELIVERY",
      total: 60000,
    });

    expect(mocks.orderCreate).toHaveBeenCalledWith({
      data: {
        code: "A-001",
        channel: "DELIVERY",
        status: "NEW",
        customerName: null,
        total: 60000,
        orderItems: {
          create: [{ menuItemId: 1, quantity: 2, unitPrice: 25000, note: null }],
        },
        deliveryInfo: {
          create: {
            recipientName: "Siti",
            phone: "08123456789",
            address: "Jl. Mawar No. 5",
            fee: 10000,
          },
        },
      },
      include: {
        orderItems: { include: { menuItem: { select: { name: true } } } },
        deliveryInfo: true,
        payments: true,
        table: { select: { id: true, number: true } },
      },
    });
  });

  it("PATCH pesanan DELIVERY menghitung ulang total dengan tetap memasukkan ongkir", async () => {
    mocks.orderFindUnique.mockResolvedValue({
      id: 5,
      code: "A-005",
      status: "NEW",
      total: 60000,
      deliveryInfo: { fee: 10000 },
    });
    mocks.orderUpdate.mockImplementation(async ({ data }) => ({
      id: 5,
      code: "A-005",
      status: "NEW",
      total: data.total,
      deliveryInfo: { fee: 10000 },
      orderItems: [],
      payments: [],
    }));

    const res = await request("PATCH", "/api/orders/5", ["CASHIER"], {
      items: [{ menuItemId: 2, quantity: 2 }],
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ total: 20000 });
    expect(mocks.orderUpdate).toHaveBeenCalledWith({
      where: { id: 5 },
      data: {
        total: 20000,
        orderItems: {
          deleteMany: {},
          create: [{ menuItemId: 2, quantity: 2, unitPrice: 5000, note: null }],
        },
      },
      include: {
        orderItems: { include: { menuItem: { select: { name: true } } } },
        deliveryInfo: true,
        payments: true,
        table: { select: { id: true, number: true } },
      },
    });
  });

  it("menolak DELIVERY tanpa deliveryInfo atau field wajib kosong", async () => {
    const cases: unknown[] = [
      {},
      { recipientName: "Siti", phone: "0812", address: "Jl. Mawar", fee: -1 },
      { recipientName: "Siti", phone: "0812", address: "Jl. Mawar", fee: 1.5 },
      { recipientName: "", phone: "0812", address: "Jl. Mawar", fee: 0 },
      { recipientName: "Siti", phone: "  ", address: "Jl. Mawar", fee: 0 },
      { recipientName: "Siti", phone: "0812", address: "", fee: 0 },
      { recipientName: "x".repeat(101), phone: "0812", address: "Jl. Mawar", fee: 0 },
    ];
    for (const deliveryInfo of cases) {
      const res = await request("POST", "/api/orders", ["CASHIER"], {
        channel: "DELIVERY",
        deliveryInfo,
        items: [{ menuItemId: 1, quantity: 1 }],
      });
      expect(res.status).toBe(400);
    }
    expect(mocks.orderCreate).not.toHaveBeenCalled();
  });

  it("P1/P2 tidak mengizinkan DELIVERY", async () => {
    const body = {
      channel: "DELIVERY",
      deliveryInfo: {
        recipientName: "Siti",
        phone: "0812",
        address: "Jl. Mawar",
        fee: 0,
      },
      items: [{ menuItemId: 1, quantity: 1 }],
    };
    for (const path of [P1_CONFIG_PATH, P2_CONFIG_PATH]) {
      useProduct(path);
      const res = await request("POST", "/api/orders", ["CASHIER"], body);
      expect(res.status).toBe(400);
    }
  });
});

describe("GET /api/config (FR-CFG-02)", () => {
  it("mengembalikan fitur & outlet aktif sesuai produk", async () => {
    useProduct(P2_CONFIG_PATH);
    const res = await request("GET", "/api/config", ["CASHIER"]);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      product: "Kafe Dine-in",
      productCode: "P2",
      features: {
        channels: ["DINE_IN", "TAKEAWAY"],
        tableManagement: true,
        paymentTiming: "PAY_LATER",
      },
      outlet: { name: "WarungKu Kopi" },
    });
  });

  it("mengembalikan fitur P3 dan menolak tanpa token", async () => {
    useProduct(P3_CONFIG_PATH);
    const res = await request("GET", "/api/config", ["KITCHEN"]);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      product: "Cloud Kitchen",
      productCode: "P3",
      features: { channels: ["TAKEAWAY", "DELIVERY"], paymentMethods: ["CASH", "QRIS", "BANK_TRANSFER"] },
    });

    const noToken = await request("GET", "/api/config", null);
    expect(noToken.status).toBe(401);
  });
});
