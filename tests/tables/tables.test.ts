import { createServer, type AddressInfo, type Server } from "node:http";
import { sign } from "jsonwebtoken";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { initializeConfig, resetConfigForTests } from "../../src/core/config/loader";

const mocks = vi.hoisted(() => ({
  tableFindMany: vi.fn(),
  tableCreate: vi.fn(),
}));

vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    diningTable: {
      findMany: mocks.tableFindMany,
      create: mocks.tableCreate,
    },
  },
}));

const JWT_SECRET = "test-jwt-secret";
const FEATURE_MODEL_PATH = resolve(process.cwd(), "config/feature-model.json");
const P1_CONFIG_PATH = resolve(process.cwd(), "config/products/p1-warung-basic.json");
const P2_CONFIG_PATH = resolve(process.cwd(), "config/products/p2-kafe-dine-in.json");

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
  mocks.tableFindMany.mockReset();
  mocks.tableCreate.mockReset();
  useProduct(P2_CONFIG_PATH);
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

describe("Manajemen Meja (FR-TBL-01, FR-TBL-02)", () => {
  it("GET /api/tables menandai meja Terisi bila punya pesanan aktif dan Kosong jika tidak", async () => {
    mocks.tableFindMany.mockResolvedValue([
      {
        id: 1,
        number: 1,
        seats: 4,
        qrToken: "qr-1",
        orders: [{ id: 9, code: "A-009", status: "PREPARING" }],
      },
      { id: 2, number: 2, seats: 2, qrToken: "qr-2", orders: [] },
    ]);

    const res = await request("GET", "/api/tables", ["CASHIER"]);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([
      {
        id: 1,
        number: 1,
        seats: 4,
        qrToken: "qr-1",
        status: "Terisi",
        activeOrders: [{ id: 9, code: "A-009", status: "PREPARING" }],
      },
      {
        id: 2,
        number: 2,
        seats: 2,
        qrToken: "qr-2",
        status: "Kosong",
        activeOrders: [],
      },
    ]);

    const args = mocks.tableFindMany.mock.calls[0][0];
    expect(args.include.orders.where).toEqual({
      status: { in: ["NEW", "PREPARING", "READY"] },
    });
    expect(args.orderBy).toEqual({ number: "asc" });
  });

  it("meja kembali Kosong setelah pesanan selesai/dibatalkan (tidak termasuk status aktif)", async () => {
    mocks.tableFindMany.mockResolvedValue([
      { id: 1, number: 1, seats: 4, qrToken: "qr-1", orders: [] },
    ]);

    const res = await request("GET", "/api/tables", ["OWNER"]);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject([
      { id: 1, status: "Kosong", activeOrders: [] },
    ]);
  });

  it("POST /api/tables membuat meja baru dengan qrToken unik", async () => {
    mocks.tableCreate.mockImplementation(async ({ data }) => ({ id: 7, ...data }));

    const res = await request("POST", "/api/tables", ["OWNER"], {
      number: 4,
      seats: 4,
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({ id: 7, number: 4, seats: 4, status: "Kosong" });
    expect(typeof body.qrToken).toBe("string");
    expect(body.qrToken.length).toBeGreaterThan(10);
    expect(mocks.tableCreate).toHaveBeenCalledWith({
      data: { number: 4, seats: 4, qrToken: body.qrToken },
    });
  });

  it("POST /api/tables menolak nomor meja duplikat dengan 409", async () => {
    mocks.tableCreate.mockRejectedValue({ code: "P2002" });

    const res = await request("POST", "/api/tables", ["OWNER"], {
      number: 1,
      seats: 2,
    });
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ error: "CONFLICT" });
  });

  it("POST /api/tables memvalidasi body dengan 400", async () => {
    const cases: unknown[] = [
      [],
      {},
      { number: 0, seats: 4 },
      { number: 2, seats: 0 },
      { number: 2.5, seats: 4 },
      { number: "2", seats: 4 },
      { number: 2 },
    ];
    for (const body of cases) {
      const res = await request("POST", "/api/tables", ["OWNER"], body);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    }
    expect(mocks.tableCreate).not.toHaveBeenCalled();
  });

  it("RBAC: hanya OWNER yang boleh menambah meja, KITCHEN ditolak membaca", async () => {
    const cashierCreate = await request("POST", "/api/tables", ["CASHIER"], {
      number: 5,
      seats: 4,
    });
    expect(cashierCreate.status).toBe(403);

    const kitchenRead = await request("GET", "/api/tables", ["KITCHEN"]);
    expect(kitchenRead.status).toBe(403);

    const noToken = await request("GET", "/api/tables", null);
    expect(noToken.status).toBe(401);
  });

  it("modul tersembunyi (404) bila tableManagement tidak aktif (P1)", async () => {
    useProduct(P1_CONFIG_PATH);

    expect((await request("GET", "/api/tables", ["OWNER"])).status).toBe(404);
    expect(
      (await request("POST", "/api/tables", ["OWNER"], { number: 1, seats: 2 })).status
    ).toBe(404);
    expect(mocks.tableFindMany).not.toHaveBeenCalled();
  });
});
