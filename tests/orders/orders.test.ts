import { createServer, type AddressInfo, type Server } from "node:http";
import { sign } from "jsonwebtoken";
import { resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { initializeConfig, resetConfigForTests } from "../../src/core/config/loader";
import { emitOrderUpdated, onOrderUpdated } from "../../src/core/events/broadcaster";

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

const MENU = [
  { id: 1, name: "Nasi Goreng Spesial", price: 25000, soldOut: false },
  { id: 2, name: "Es Teh Manis", price: 5000, soldOut: false },
  { id: 3, name: "Ayam Geprek", price: 20000, soldOut: true },
];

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
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.menuFindMany.mockResolvedValue(MENU);
  mocks.orderFindMany.mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function token(roles: string[]) {
  return sign({ sub: "usr-01", roles }, JWT_SECRET, { expiresIn: "12h" });
}

function request(
  method: string,
  path: string,
  roles: string[] | null,
  body?: unknown
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (roles) headers.Authorization = `Bearer ${token(roles)}`;
  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function fakeCreatedOrder(data: {
  code: string;
  channel: string;
  total: number;
  customerName: string | null;
}) {
  return {
    id: 418,
    code: data.code,
    channel: data.channel,
    status: "NEW",
    total: data.total,
    customerName: data.customerName,
    cancelReason: null,
    createdAt: new Date().toISOString(),
    orderItems: [],
    deliveryInfo: null,
  };
}

function mockCreate() {
  mocks.orderCreate.mockImplementation(async ({ data }) => fakeCreatedOrder(data));
}

describe("POST /api/orders (FR-ORD-01, FR-ORD-02)", () => {
  it("membuat pesanan TAKEAWAY, kode harian unik, total dihitung server", async () => {
    mocks.orderFindMany.mockResolvedValue([{ code: "A-023" }]);
    mockCreate();

    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "TAKEAWAY",
      customerName: "Budi",
      items: [
        { menuItemId: 1, quantity: 2, note: "tanpa bawang" },
        { menuItemId: 2, quantity: 3 },
      ],
    });

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({
      id: 418,
      code: "A-024",
      channel: "TAKEAWAY",
      status: "NEW",
      total: 65000,
    });

    expect(mocks.orderCreate).toHaveBeenCalledWith({
      data: {
        code: "A-024",
        channel: "TAKEAWAY",
        status: "NEW",
        customerName: "Budi",
        total: 65000,
        orderItems: {
          create: [
            { menuItemId: 1, quantity: 2, unitPrice: 25000, note: "tanpa bawang" },
            { menuItemId: 2, quantity: 3, unitPrice: 5000, note: null },
          ],
        },
      },
      include: { orderItems: { include: { menuItem: { select: { name: true } } } }, deliveryInfo: true, payments: true, table: { select: { id: true, number: true } } },
    });
  });

  it("reset kode harian ke A-001 bila belum ada pesanan hari ini", async () => {
    mockCreate();

    const res = await request("POST", "/api/orders", ["OWNER"], {
      channel: "TAKEAWAY",
      customerName: "Siti",
      items: [{ menuItemId: 2, quantity: 1 }],
    });

    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toMatchObject({ code: "A-001", total: 5000 });

    const codeQuery = mocks.orderFindMany.mock.calls[0][0];
    expect(codeQuery.where.createdAt.gte).toBeInstanceOf(Date);
    expect(codeQuery.where.createdAt.lt).toBeInstanceOf(Date);
    expect(codeQuery.select).toEqual({ code: true });
  });

  it("mengabaikan kode yang tidak berpola A-XXX saat menghitung nomor", async () => {
    mocks.orderFindMany.mockResolvedValue([{ code: "B-999" }, { code: "A-009" }]);
    mockCreate();

    const res = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "TAKEAWAY",
      customerName: "Budi",
      items: [{ menuItemId: 2, quantity: 1 }],
    });
    await expect(res.json()).resolves.toMatchObject({ code: "A-010" });
  });

  it("menolak input tidak valid dengan 400", async () => {
    const cases: Array<Record<string, unknown>> = [
      {},
      { channel: "TAKEAWAY", customerName: "Budi", items: [] },
      { channel: "TAKEAWAY", items: [{ menuItemId: 1, quantity: 1 }] },
      { channel: "TAKEAWAY", customerName: "   ", items: [{ menuItemId: 1, quantity: 1 }] },
      { channel: "DINE_IN", tableId: 1, items: [{ menuItemId: 1, quantity: 1 }] },
      { channel: "DELIVERY", items: [{ menuItemId: 1, quantity: 1 }] },
      { channel: "UNKNOWN", customerName: "Budi", items: [{ menuItemId: 1, quantity: 1 }] },
      { channel: "TAKEAWAY", customerName: "Budi", items: [{ menuItemId: 1, quantity: 0 }] },
      { channel: "TAKEAWAY", customerName: "Budi", items: [{ menuItemId: 1, quantity: 1.5 }] },
      { channel: "TAKEAWAY", customerName: "Budi", items: [{ menuItemId: 999, quantity: 1 }] },
      { channel: "TAKEAWAY", customerName: "Budi", items: [{ menuItemId: 3, quantity: 1 }] },
      { channel: "TAKEAWAY", customerName: "Budi", items: [{ menuItemId: 1, quantity: 1, note: 5 }] },
      {
        channel: "TAKEAWAY",
        customerName: "Budi",
        items: [{ menuItemId: 1, quantity: 1, optionChoiceIds: [1] }],
      },
    ];

    for (const body of cases) {
      const res = await request("POST", "/api/orders", ["CASHIER"], body);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    }
    expect(mocks.orderCreate).not.toHaveBeenCalled();
  });

  it("menolak body bukan objek dan array item tidak valid", async () => {
    const arrayBody = await request("POST", "/api/orders", ["CASHIER"], []);
    expect(arrayBody.status).toBe(400);

    const badItem = await request("POST", "/api/orders", ["CASHIER"], {
      channel: "TAKEAWAY",
      customerName: "Budi",
      items: ["salah"],
    });
    expect(badItem.status).toBe(400);
  });

  it("RBAC: KITCHEN ditolak 403, tanpa token 401", async () => {
    const kitchen = await request("POST", "/api/orders", ["KITCHEN"], {
      channel: "TAKEAWAY",
      customerName: "Budi",
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(kitchen.status).toBe(403);

    const noToken = await request("POST", "/api/orders", null, {});
    expect(noToken.status).toBe(401);
  });

  it("mengirim event SSE order_updated setelah pesanan dibuat", async () => {
    mockCreate();
    const events: unknown[] = [];
    const unsubscribe = onOrderUpdated((event) => events.push(event));
    try {
      const res = await request("POST", "/api/orders", ["CASHIER"], {
        channel: "TAKEAWAY",
        customerName: "Budi",
        items: [{ menuItemId: 2, quantity: 1 }],
      });
      expect(res.status).toBe(201);
      expect(events).toEqual([{ orderId: 418, code: "A-001", status: "NEW" }]);
    } finally {
      unsubscribe();
    }
  });
});

describe("GET /api/orders", () => {
  it("CASHIER dapat melihat daftar pesanan dengan filter status dan tanggal", async () => {
    const orders = [{ id: 1, code: "A-001", status: "NEW" }];
    mocks.orderFindMany.mockResolvedValue(orders);

    const res = await request(
      "GET",
      "/api/orders?status=NEW,PREPARING&date=2026-12-12",
      ["CASHIER"]
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual(orders);

    const query = mocks.orderFindMany.mock.calls[0][0];
    expect(query.where.status).toEqual({ in: ["NEW", "PREPARING"] });
    expect(query.where.createdAt.gte).toBeInstanceOf(Date);
    expect(query.where.createdAt.lt).toBeInstanceOf(Date);
    expect(query.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
  });

  it("tanpa filter mengembalikan semua pesanan", async () => {
    const res = await request("GET", "/api/orders", ["OWNER"]);
    expect(res.status).toBe(200);
    expect(mocks.orderFindMany.mock.calls[0][0].where).toEqual({});
  });

  it("menolak query status/date tidak valid dengan 400", async () => {
    const badStatus = await request("GET", "/api/orders?status=SALAH", ["CASHIER"]);
    expect(badStatus.status).toBe(400);

    const badDate = await request("GET", "/api/orders?date=12-12-2026", ["CASHIER"]);
    expect(badDate.status).toBe(400);

    const invalidCalendarDate = await request("GET", "/api/orders?date=2026-99-99", ["CASHIER"]);
    expect(invalidCalendarDate.status).toBe(400);
  });

  it("KITCHEN ditolak 403", async () => {
    const res = await request("GET", "/api/orders", ["KITCHEN"]);
    expect(res.status).toBe(403);
  });
});

describe("PATCH /api/orders/:id (FR-ORD-04)", () => {
  const existingNew = {
    id: 5,
    code: "A-005",
    status: "NEW",
    total: 5000,
    deliveryInfo: null,
  };

  it("mengganti item dan menghitung ulang total pada status NEW", async () => {
    mocks.orderFindUnique.mockResolvedValue(existingNew);
    mocks.orderUpdate.mockImplementation(async ({ data }) => ({
      ...existingNew,
      total: data.total,
      orderItems: [],
    }));

    const res = await request("PATCH", "/api/orders/5", ["CASHIER"], {
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ id: 5, total: 25000 });
    expect(mocks.orderUpdate).toHaveBeenCalledWith({
      where: { id: 5 },
      data: {
        total: 25000,
        orderItems: {
          deleteMany: {},
          create: [{ menuItemId: 1, quantity: 1, unitPrice: 25000, note: null }],
        },
      },
      include: { orderItems: { include: { menuItem: { select: { name: true } } } }, deliveryInfo: true, payments: true, table: { select: { id: true, number: true } } },
    });
  });

  it("menolak perubahan bila status bukan NEW (409)", async () => {
    mocks.orderFindUnique.mockResolvedValue({ ...existingNew, status: "PREPARING" });

    const res = await request("PATCH", "/api/orders/5", ["CASHIER"], {
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ error: "CONFLICT" });
    expect(mocks.orderUpdate).not.toHaveBeenCalled();
  });

  it("404 bila pesanan tidak ada, 400 untuk id/body tidak valid", async () => {
    mocks.orderFindUnique.mockResolvedValue(null);
    const notFound = await request("PATCH", "/api/orders/99", ["CASHIER"], {
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(notFound.status).toBe(404);

    const badId = await request("PATCH", "/api/orders/abc", ["CASHIER"], {
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(badId.status).toBe(400);

    const badBody = await request("PATCH", "/api/orders/5", ["CASHIER"], {});
    expect(badBody.status).toBe(400);
  });

  it("KITCHEN ditolak 403", async () => {
    const res = await request("PATCH", "/api/orders/5", ["KITCHEN"], {
      items: [{ menuItemId: 1, quantity: 1 }],
    });
    expect(res.status).toBe(403);
  });
});

describe("POST /api/orders/:id/status (FR-ORD-03)", () => {
  function setupOrder(status: string, paid = true) {
    const existing = {
      id: 7,
      code: "A-007",
      status,
      total: 5000,
      payments: paid ? [{ amount: 5000 }] : [],
    };
    mocks.orderFindUnique.mockResolvedValue(existing);
    mocks.orderUpdate.mockImplementation(async ({ data }) => ({ ...existing, ...data }));
  }

  it("transisi valid NEW -> PREPARING -> READY -> COMPLETED", async () => {
    const steps: Array<[string, string, string[]]> = [
      ["NEW", "PREPARING", ["CASHIER"]],
      ["PREPARING", "READY", ["KITCHEN"]],
      ["READY", "COMPLETED", ["CASHIER"]],
    ];

    for (const [from, to, roles] of steps) {
      setupOrder(from);
      const res = await request("POST", "/api/orders/7/status", roles, { status: to });
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual({ id: 7, status: to });
    }
  });

  it("FR-PAY-05 (Bayar di Awal): menolak NEW -> PREPARING bila belum lunas", async () => {
    setupOrder("NEW", false);
    const res = await request("POST", "/api/orders/7/status", ["CASHIER"], {
      status: "PREPARING",
    });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ error: "PAYMENT_REQUIRED" });
    expect(mocks.orderUpdate).not.toHaveBeenCalled();
  });

  it("FR-PAY-06 (Bayar di Akhir): menolak READY -> COMPLETED bila belum lunas", async () => {
    try {
      initializeConfig({
        featureModelPath: FEATURE_MODEL_PATH,
        productConfigPath: resolve(process.cwd(), "config/products/p2-kafe-dine-in.json"),
      });
      setupOrder("READY", false);
      const res = await request("POST", "/api/orders/7/status", ["CASHIER"], {
        status: "COMPLETED",
      });
      expect(res.status).toBe(409);
      await expect(res.json()).resolves.toMatchObject({ error: "PAYMENT_REQUIRED" });
    } finally {
      initializeConfig({
        featureModelPath: FEATURE_MODEL_PATH,
        productConfigPath: P1_CONFIG_PATH,
      });
    }
  });

  it("menolak transisi tidak diizinkan dengan 409", async () => {
    setupOrder("NEW");
    const skip = await request("POST", "/api/orders/7/status", ["CASHIER"], {
      status: "READY",
    });
    expect(skip.status).toBe(409);

    setupOrder("COMPLETED");
    const afterDone = await request("POST", "/api/orders/7/status", ["CASHIER"], {
      status: "CANCELLED",
      cancelReason: "x",
    });
    expect(afterDone.status).toBe(409);
  });

  it("pembatalan wajib menyertakan cancelReason", async () => {
    setupOrder("NEW");
    const missing = await request("POST", "/api/orders/7/status", ["CASHIER"], {
      status: "CANCELLED",
    });
    expect(missing.status).toBe(400);

    const ok = await request("POST", "/api/orders/7/status", ["CASHIER"], {
      status: "CANCELLED",
      cancelReason: "Stok bahan habis",
    });
    expect(ok.status).toBe(200);
    expect(mocks.orderUpdate).toHaveBeenLastCalledWith({
      where: { id: 7 },
      data: { status: "CANCELLED", cancelReason: "Stok bahan habis" },
    });
  });

  it("KITCHEN hanya boleh PREPARING/READY", async () => {
    setupOrder("READY");
    const forbidden = await request("POST", "/api/orders/7/status", ["KITCHEN"], {
      status: "COMPLETED",
    });
    expect(forbidden.status).toBe(403);
  });

  it("status target tidak valid 400, pesanan tidak ada 404", async () => {
    const invalid = await request("POST", "/api/orders/7/status", ["CASHIER"], {
      status: "NEW",
    });
    expect(invalid.status).toBe(400);

    mocks.orderFindUnique.mockResolvedValue(null);
    const notFound = await request("POST", "/api/orders/99/status", ["CASHIER"], {
      status: "PREPARING",
    });
    expect(notFound.status).toBe(404);
  });

  it("mengirim event SSE dengan status terbaru", async () => {
    setupOrder("NEW");
    const listener = vi.fn();
    const unsubscribe = onOrderUpdated(listener);
    try {
      const res = await request("POST", "/api/orders/7/status", ["CASHIER"], {
        status: "PREPARING",
      });
      expect(res.status).toBe(200);
      expect(listener).toHaveBeenCalledWith({
        orderId: 7,
        code: "A-007",
        status: "PREPARING",
      });
    } finally {
      unsubscribe();
    }
  });
});

describe("GET /api/events (SSE, NFR-02)", () => {
  it("401 tanpa token dan token tidak valid", async () => {
    const noToken = await fetch(`${baseUrl}/api/events`);
    expect(noToken.status).toBe(401);

    const badToken = await fetch(`${baseUrl}/api/events?token=palsu`);
    expect(badToken.status).toBe(401);
  });

  it("mengirim event order_updated ke klien SSE terautentikasi", async () => {
    const controller = new AbortController();
    const sseToken = token(["CASHIER"]);
    const res = await fetch(`${baseUrl}/api/events?token=${sseToken}`, {
      signal: controller.signal,
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";

    const first = await reader.read();
    text += decoder.decode(first.value, { stream: true });

    emitOrderUpdated({ orderId: 418, code: "A-023", status: "PREPARING" });

    while (!text.includes("order_updated")) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value, { stream: true });
    }

    expect(text).toContain("event: order_updated");
    expect(text).toContain('"orderId":418');
    expect(text).toContain('"status":"PREPARING"');

    controller.abort();
    await reader.cancel().catch(() => undefined);
    await new Promise((done) => setTimeout(done, 30));
  });
});
