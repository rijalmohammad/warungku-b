import { createServer, type AddressInfo, type Server } from "node:http";
import { sign } from "jsonwebtoken";
import { resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";
import { initializeConfig, resetConfigForTests } from "../../src/core/config/loader";

const mocks = vi.hoisted(() => ({
  orderFindMany: vi.fn(),
  orderFindUnique: vi.fn(),
  orderUpdate: vi.fn(),
}));

vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    order: {
      findMany: mocks.orderFindMany,
      findUnique: mocks.orderFindUnique,
      update: mocks.orderUpdate,
    },
  },
}));

const JWT_SECRET = "test-jwt-secret";
const FEATURE_MODEL_PATH = resolve(process.cwd(), "config/feature-model.json");
const P1_CONFIG_PATH = resolve(process.cwd(), "config/products/p1-warung-basic.json");
const P2_CONFIG_PATH = resolve(process.cwd(), "config/products/p2-kafe-dine-in.json");
const P3_CONFIG_PATH = resolve(process.cwd(), "config/products/p3-cloud-kitchen.json");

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
  useProduct(P2_CONFIG_PATH);
});

function request(method: string, path: string, roles: string[] | null, body?: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (roles) {
    headers.Authorization = `Bearer ${sign({ sub: "usr-kitchen", roles }, JWT_SECRET, { expiresIn: "12h" })}`;
  }
  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("Layar Dapur / KDS (FR-KDS-01, FR-KDS-02)", () => {
  it("KITCHEN dapat membaca antrean pesanan saat kitchenDisplay aktif (P2)", async () => {
    const orders = [
      { id: 1, code: "A-001", status: "NEW", source: "QR", orderItems: [] },
      { id: 2, code: "A-002", status: "PREPARING", source: "STAFF", orderItems: [] },
    ];
    mocks.orderFindMany.mockResolvedValue(orders);

    const res = await request("GET", "/api/orders?status=NEW,PREPARING", ["KITCHEN"]);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual(orders);

    const query = mocks.orderFindMany.mock.calls[0][0];
    expect(query.where.status).toEqual({ in: ["NEW", "PREPARING"] });
  });

  it("KITCHEN juga dapat membaca antrean pada P3 (kitchenDisplay aktif)", async () => {
    useProduct(P3_CONFIG_PATH);
    mocks.orderFindMany.mockResolvedValue([]);
    const res = await request("GET", "/api/orders", ["KITCHEN"]);
    expect(res.status).toBe(200);
  });

  it("KITCHEN tetap ditolak 403 membaca pesanan bila kitchenDisplay tidak aktif (P1)", async () => {
    useProduct(P1_CONFIG_PATH);
    const res = await request("GET", "/api/orders", ["KITCHEN"]);
    expect(res.status).toBe(403);
    expect(mocks.orderFindMany).not.toHaveBeenCalled();
  });

  it("KITCHEN memajukan status NEW -> PREPARING -> READY pada pesanan belum lunas (PAY_LATER P2)", async () => {
    const existing = {
      id: 7,
      code: "A-007",
      status: "NEW",
      total: 50000,
      payments: [],
    };
    mocks.orderFindUnique.mockResolvedValue(existing);
    mocks.orderUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      ...existing,
      ...data,
    }));

    const start = await request("POST", "/api/orders/7/status", ["KITCHEN"], {
      status: "PREPARING",
    });
    expect(start.status).toBe(200);
    await expect(start.json()).resolves.toEqual({ id: 7, status: "PREPARING" });

    mocks.orderFindUnique.mockResolvedValue({ ...existing, status: "PREPARING" });
    const ready = await request("POST", "/api/orders/7/status", ["KITCHEN"], {
      status: "READY",
    });
    expect(ready.status).toBe(200);
    await expect(ready.json()).resolves.toEqual({ id: 7, status: "READY" });
  });

  it("KITCHEN tidak boleh menyelesaikan atau membatalkan pesanan (403)", async () => {
    const complete = await request("POST", "/api/orders/7/status", ["KITCHEN"], {
      status: "COMPLETED",
    });
    expect(complete.status).toBe(403);

    const cancel = await request("POST", "/api/orders/7/status", ["KITCHEN"], {
      status: "CANCELLED",
      cancelReason: "x",
    });
    expect(cancel.status).toBe(403);
    expect(mocks.orderUpdate).not.toHaveBeenCalled();
  });

  it("KITCHEN tetap butuh autentikasi (401 tanpa token)", async () => {
    const res = await request("GET", "/api/orders", null);
    expect(res.status).toBe(401);
  });
});
