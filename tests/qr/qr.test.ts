import { createServer, type AddressInfo, type Server } from "node:http";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { initializeConfig, resetConfigForTests } from "../../src/core/config/loader";
import { onOrderUpdated } from "../../src/core/events/broadcaster";

const mocks = vi.hoisted(() => ({
  tableFindUnique: vi.fn(),
  menuFindMany: vi.fn(),
  orderFindMany: vi.fn(),
  orderCreate: vi.fn(),
}));

vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    diningTable: { findUnique: mocks.tableFindUnique },
    menuItem: { findMany: mocks.menuFindMany },
    order: {
      findMany: mocks.orderFindMany,
      create: mocks.orderCreate,
    },
  },
}));

const FEATURE_MODEL_PATH = resolve(process.cwd(), "config/feature-model.json");
const P1_CONFIG_PATH = resolve(process.cwd(), "config/products/p1-warung-basic.json");
const P2_CONFIG_PATH = resolve(process.cwd(), "config/products/p2-kafe-dine-in.json");
const P3_CONFIG_PATH = resolve(process.cwd(), "config/products/p3-cloud-kitchen.json");

const TABLE = { id: 4, number: 4, seats: 4, qrToken: "qr-meja-4" };
const MENU = [
  {
    id: 1,
    name: "Nasi Goreng Spesial",
    price: 25000,
    description: "Pedas gurih",
    photoUrl: null,
    soldOut: false,
  },
  { id: 2, name: "Es Teh Manis", price: 5000, description: null, photoUrl: null, soldOut: false },
  { id: 3, name: "Ayam Geprek", price: 20000, description: null, photoUrl: null, soldOut: true },
];

let server: Server;
let baseUrl: string;

function useProduct(path: string) {
  initializeConfig({ featureModelPath: FEATURE_MODEL_PATH, productConfigPath: path });
}

beforeAll(async () => {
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
  useProduct(P2_CONFIG_PATH);
  mocks.menuFindMany.mockResolvedValue(MENU);
  mocks.orderFindMany.mockResolvedValue([]);
  mocks.tableFindUnique.mockImplementation(async ({ where }: { where: Record<string, unknown> }) => {
    if (where.qrToken === TABLE.qrToken) return TABLE;
    if (where.id === TABLE.id) return TABLE;
    return null;
  });
});

function mockCreate() {
  mocks.orderCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    id: 418,
    code: data.code,
    channel: data.channel,
    status: "NEW",
    source: data.source ?? "STAFF",
    customerName: data.customerName ?? null,
    total: data.total,
    createdAt: new Date().toISOString(),
    table: { id: TABLE.id, number: TABLE.number },
    orderItems: [],
    payments: [],
    deliveryInfo: null,
  }));
}

describe("GET /api/public/tables/:token/menu (FR-QR-02, NFR-07)", () => {
  it("mengembalikan menu publik + info meja tanpa login", async () => {
    const res = await fetch(`${baseUrl}/api/public/tables/${TABLE.qrToken}/menu`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      table: { id: 4, number: 4, seats: 4 },
      outlet: { name: "WarungKu Kopi", address: "Jl. Merdeka No. 12, Jakarta" },
      menu: [
        {
          id: 1,
          name: "Nasi Goreng Spesial",
          price: 25000,
          description: "Pedas gurih",
          photoUrl: null,
          soldOut: false,
        },
        { id: 2, name: "Es Teh Manis", price: 5000, description: null, photoUrl: null, soldOut: false },
        { id: 3, name: "Ayam Geprek", price: 20000, description: null, photoUrl: null, soldOut: true },
      ],
    });
    // Tidak membocorkan pesanan/order lain.
    expect(body.orders).toBeUndefined();
    expect(mocks.orderFindMany).not.toHaveBeenCalled();
  });

  it("404 untuk token QR tidak dikenal", async () => {
    const res = await fetch(`${baseUrl}/api/public/tables/token-palsu/menu`);
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({ error: "NOT_FOUND" });
  });
});

describe("POST /api/public/tables/:token/orders (FR-QR-02, FR-QR-03, NFR-07)", () => {
  it("membuat pesanan DINE_IN status NEW untuk meja token dengan source QR", async () => {
    mockCreate();

    const res = await fetch(`${baseUrl}/api/public/tables/${TABLE.qrToken}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: "Rian",
        items: [
          { menuItemId: 1, quantity: 2, note: "tanpa bawang" },
          { menuItemId: 2, quantity: 1 },
        ],
      }),
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({
      id: 418,
      code: "A-001",
      channel: "DINE_IN",
      status: "NEW",
      source: "QR",
      customerName: "Rian",
      total: 55000,
      table: { id: 4, number: 4 },
    });
    expect(body.orderItems).toBeUndefined();
    expect(mocks.orderCreate).toHaveBeenCalledWith({
      data: {
        code: "A-001",
        channel: "DINE_IN",
        status: "NEW",
        source: "QR",
        customerName: "Rian",
        total: 55000,
        table: { connect: { id: 4 } },
        orderItems: {
          create: [
            { menuItemId: 1, quantity: 2, unitPrice: 25000, note: "tanpa bawang" },
            { menuItemId: 2, quantity: 1, unitPrice: 5000, note: null },
          ],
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

  it("NFR-07: mengabaikan channel/tableId dari klien dan selalu memakai meja token", async () => {
    mockCreate();

    const res = await fetch(`${baseUrl}/api/public/tables/${TABLE.qrToken}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channel: "TAKEAWAY",
        tableId: 999,
        customerName: "Rian",
        items: [{ menuItemId: 2, quantity: 1 }],
      }),
    });
    expect(res.status).toBe(201);
    const data = mocks.orderCreate.mock.calls[0][0].data;
    expect(data.channel).toBe("DINE_IN");
    expect(data.table).toEqual({ connect: { id: 4 } });
    expect(data.source).toBe("QR");
  });

  it("menerima pesanan tanpa customerName", async () => {
    mockCreate();
    const res = await fetch(`${baseUrl}/api/public/tables/${TABLE.qrToken}/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ menuItemId: 2, quantity: 1 }] }),
    });
    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({ customerName: null, total: 5000 });
  });

  it("menolak token tidak dikenal (404) dan body/items tidak valid (400)", async () => {
    const unknown = await fetch(`${baseUrl}/api/public/tables/token-palsu/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ menuItemId: 1, quantity: 1 }] }),
    });
    expect(unknown.status).toBe(404);

    const invalidBodies: unknown[] = [
      [],
      {},
      { items: [] },
      { items: [{ menuItemId: 1, quantity: 0 }] },
      { items: [{ menuItemId: 999, quantity: 1 }] },
      { items: [{ menuItemId: 3, quantity: 1 }] },
    ];
    for (const body of invalidBodies) {
      const res = await fetch(`${baseUrl}/api/public/tables/${TABLE.qrToken}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    }
    expect(mocks.orderCreate).not.toHaveBeenCalled();
  });

  it("menyiarkan event order_updated ke SSE saat pesanan QR dibuat", async () => {
    mockCreate();
    const events: unknown[] = [];
    const unsubscribe = onOrderUpdated((event) => events.push(event));
    try {
      const res = await fetch(`${baseUrl}/api/public/tables/${TABLE.qrToken}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [{ menuItemId: 2, quantity: 1 }] }),
      });
      expect(res.status).toBe(201);
      expect(events).toEqual([{ orderId: 418, code: "A-001", status: "NEW" }]);
    } finally {
      unsubscribe();
    }
  });
});

describe("Feature gate QR self-order (FR-CFG-02)", () => {
  it("404 pada P1 dan P3 karena qrSelfOrder tidak aktif", async () => {
    for (const path of [P1_CONFIG_PATH, P3_CONFIG_PATH]) {
      useProduct(path);
      const menu = await fetch(`${baseUrl}/api/public/tables/${TABLE.qrToken}/menu`);
      expect(menu.status).toBe(404);
      const order = await fetch(`${baseUrl}/api/public/tables/${TABLE.qrToken}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [{ menuItemId: 1, quantity: 1 }] }),
      });
      expect(order.status).toBe(404);
    }
    expect(mocks.orderCreate).not.toHaveBeenCalled();
  });
});
