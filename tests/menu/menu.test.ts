import { createServer, type AddressInfo, type Server } from "node:http";
import { sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    menuItem: {
      findMany: mocks.findMany,
      findUnique: mocks.findUnique,
      create: mocks.create,
      update: mocks.update,
      delete: mocks.delete,
    },
  },
}));

const JWT_SECRET = "test-jwt-secret";

interface MenuRecord {
  id: number;
  name: string;
  price: number;
  description: string | null;
  photoUrl: string | null;
  soldOut: boolean;
  categoryId: number | null;
}

const nasiGoreng: MenuRecord = {
  id: 1,
  name: "Nasi Goreng Spesial",
  price: 25000,
  description: "Nasi goreng dengan telur",
  photoUrl: null,
  soldOut: false,
  categoryId: null,
};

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
  for (const mock of Object.values(mocks)) mock.mockReset();
});

function token(roles: string[]) {
  return sign({ sub: "usr-01", roles }, JWT_SECRET, { expiresIn: "12h" });
}

function auth(roles: string[]) {
  return { Authorization: `Bearer ${token(roles)}` };
}

function jsonRequest(method: string, path: string, roles: string[] | null, body?: unknown) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (roles) Object.assign(headers, auth(roles));
  return fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("RBAC middleware (FR-USR-02)", () => {
  it("401 tanpa token", async () => {
    const res = await fetch(`${baseUrl}/api/menu-items`);
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toMatchObject({ error: "UNAUTHORIZED" });
  });

  it("401 dengan token tidak valid", async () => {
    const res = await fetch(`${baseUrl}/api/menu-items`, {
      headers: { Authorization: "Bearer bukan-jwt" },
    });
    expect(res.status).toBe(401);
    await expect(res.json()).resolves.toMatchObject({ error: "INVALID_TOKEN" });
  });

  it("403 bila peran tidak diizinkan", async () => {
    const res = await jsonRequest("POST", "/api/menu-items", ["CASHIER"], {
      name: "Es Teh",
      price: 5000,
    });
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({ error: "FORBIDDEN" });
  });
});

describe("GET /api/menu-items", () => {
  it("semua staf terautentikasi dapat membaca menu", async () => {
    mocks.findMany.mockResolvedValue([nasiGoreng]);

    for (const roles of [["OWNER"], ["CASHIER"], ["KITCHEN"]]) {
      const res = await jsonRequest("GET", "/api/menu-items", roles);
      expect(res.status).toBe(200);
      await expect(res.json()).resolves.toEqual([nasiGoreng]);
    }
    expect(mocks.findMany).toHaveBeenCalledWith({ orderBy: { id: "asc" } });
  });
});

describe("POST /api/menu-items", () => {
  it("OWNER dapat membuat item menu (201)", async () => {
    mocks.create.mockImplementation(async ({ data }) => ({ id: 2, soldOut: false, ...data }));

    const res = await jsonRequest("POST", "/api/menu-items", ["OWNER"], {
      name: "  Es Teh Manis  ",
      price: 5000,
      description: "Teh manis dingin",
      photoUrl: "https://cdn.warungku.id/esteh.jpg",
      categoryId: 2,
    });
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(body).toMatchObject({ id: 2, name: "Es Teh Manis", price: 5000, soldOut: false });
    expect(mocks.create).toHaveBeenCalledWith({
      data: {
        name: "Es Teh Manis",
        price: 5000,
        description: "Teh manis dingin",
        photoUrl: "https://cdn.warungku.id/esteh.jpg",
        categoryId: 2,
      },
    });
  });

  it("CASHIER dan KITCHEN ditolak 403", async () => {
    for (const roles of [["CASHIER"], ["KITCHEN"]]) {
      const res = await jsonRequest("POST", "/api/menu-items", roles, {
        name: "Es Teh",
        price: 5000,
      });
      expect(res.status).toBe(403);
    }
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("validasi input menolak body tidak valid", async () => {
    const invalidBodies = [
      {},
      { name: "", price: 5000 },
      { name: "   ", price: 5000 },
      { name: "x".repeat(101), price: 5000 },
      { name: "Es Teh", price: 0 },
      { name: "Es Teh", price: -1 },
      { name: "Es Teh", price: 10.5 },
      { name: "Es Teh", price: "5000" },
      { name: "Es Teh", price: 5000, description: 12 },
      { name: "Es Teh", price: 5000, photoUrl: 12 },
      { name: "Es Teh", price: 5000, categoryId: "2" },
      { name: "Es Teh", price: 5000, categoryId: 0 },
      [],
    ];

    for (const body of invalidBodies) {
      const res = await jsonRequest("POST", "/api/menu-items", ["OWNER"], body);
      expect(res.status).toBe(400);
      await expect(res.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    }
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("menerima description/photoUrl/categoryId null", async () => {
    mocks.create.mockImplementation(async ({ data }) => ({ id: 3, soldOut: false, ...data }));

    const res = await jsonRequest("POST", "/api/menu-items", ["OWNER"], {
      name: "Kopi",
      price: 8000,
      description: null,
      photoUrl: null,
      categoryId: null,
    });
    expect(res.status).toBe(201);
  });
});

describe("PATCH /api/menu-items/:id", () => {
  it("CASHIER hanya dapat menandai soldOut", async () => {
    mocks.findUnique.mockResolvedValue(nasiGoreng);
    mocks.update.mockResolvedValue({ ...nasiGoreng, soldOut: true });

    const res = await jsonRequest("PATCH", "/api/menu-items/1", ["CASHIER"], { soldOut: true });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({ id: 1, soldOut: true });
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { soldOut: true },
    });
  });

  it("CASHIER ditolak 403 saat mengubah atribut lain", async () => {
    const res = await jsonRequest("PATCH", "/api/menu-items/1", ["CASHIER"], { price: 30000 });
    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({ error: "FORBIDDEN" });
  });

  it("KITCHEN ditolak 403", async () => {
    const res = await jsonRequest("PATCH", "/api/menu-items/1", ["KITCHEN"], { soldOut: true });
    expect(res.status).toBe(403);
  });

  it("OWNER dapat mengubah semua atribut", async () => {
    mocks.findUnique.mockResolvedValue(nasiGoreng);
    mocks.update.mockResolvedValue({
      ...nasiGoreng,
      name: "Nasi Goreng Biasa",
      price: 20000,
      description: null,
      photoUrl: null,
      categoryId: 3,
    });

    const res = await jsonRequest("PATCH", "/api/menu-items/1", ["OWNER"], {
      name: "Nasi Goreng Biasa",
      price: 20000,
      description: null,
      photoUrl: null,
      categoryId: 3,
      soldOut: true,
    });
    expect(res.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        name: "Nasi Goreng Biasa",
        price: 20000,
        description: null,
        photoUrl: null,
        soldOut: true,
        category: { connect: { id: 3 } },
      },
    });
  });

  it("OWNER dapat melepas categoryId (null)", async () => {
    mocks.findUnique.mockResolvedValue({ ...nasiGoreng, categoryId: 2 });
    mocks.update.mockResolvedValue({ ...nasiGoreng, categoryId: null });

    const res = await jsonRequest("PATCH", "/api/menu-items/1", ["OWNER"], { categoryId: null });
    expect(res.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { category: { disconnect: true } },
    });
  });

  it("memvalidasi id, body, dan field", async () => {
    const cases: Array<{ path: string; body: unknown; roles: string[]; status: number }> = [
      { path: "/api/menu-items/abc", body: { soldOut: true }, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/0", body: { soldOut: true }, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: {}, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: [], roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: { warning: "x" }, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: { soldOut: "ya" }, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: { name: "" }, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: { price: 0 }, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: { description: 5 }, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: { photoUrl: 5 }, roles: ["OWNER"], status: 400 },
      { path: "/api/menu-items/1", body: { categoryId: "x" }, roles: ["OWNER"], status: 400 },
    ];

    for (const c of cases) {
      const res = await jsonRequest("PATCH", c.path, c.roles, c.body);
      expect(res.status).toBe(c.status);
    }
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("404 bila item tidak ditemukan", async () => {
    mocks.findUnique.mockResolvedValue(null);

    const res = await jsonRequest("PATCH", "/api/menu-items/99", ["OWNER"], { soldOut: true });
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({ error: "NOT_FOUND" });
  });

  it("404 bila update gagal karena data hilang (P2025)", async () => {
    mocks.findUnique.mockResolvedValue(nasiGoreng);
    mocks.update.mockRejectedValue({ code: "P2025", message: "not found" });

    const res = await jsonRequest("PATCH", "/api/menu-items/1", ["OWNER"], { soldOut: true });
    expect(res.status).toBe(404);
  });

  it("500 bila terjadi error tak terduga", async () => {
    mocks.findUnique.mockRejectedValue(new Error("db down"));

    const res = await jsonRequest("PATCH", "/api/menu-items/1", ["OWNER"], { soldOut: true });
    expect(res.status).toBe(500);
  });
});

describe("DELETE /api/menu-items/:id", () => {
  it("OWNER dapat menghapus item", async () => {
    mocks.findUnique.mockResolvedValue(nasiGoreng);
    mocks.delete.mockResolvedValue(nasiGoreng);

    const res = await jsonRequest("DELETE", "/api/menu-items/1", ["OWNER"]);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ deleted: true });
    expect(mocks.delete).toHaveBeenCalledWith({ where: { id: 1 } });
  });

  it("CASHIER ditolak 403", async () => {
    const res = await jsonRequest("DELETE", "/api/menu-items/1", ["CASHIER"]);
    expect(res.status).toBe(403);
  });

  it("400 untuk id tidak valid dan 404 bila tidak ditemukan", async () => {
    const invalid = await jsonRequest("DELETE", "/api/menu-items/abc", ["OWNER"]);
    expect(invalid.status).toBe(400);

    mocks.findUnique.mockResolvedValue(null);
    const notFound = await jsonRequest("DELETE", "/api/menu-items/99", ["OWNER"]);
    expect(notFound.status).toBe(404);
  });

  it("409 bila item sudah dipakai pesanan (P2003)", async () => {
    mocks.findUnique.mockResolvedValue(nasiGoreng);
    mocks.delete.mockRejectedValue({ code: "P2003", message: "fk" });

    const res = await jsonRequest("DELETE", "/api/menu-items/1", ["OWNER"]);
    expect(res.status).toBe(409);
    await expect(res.json()).resolves.toMatchObject({ error: "CONFLICT" });
  });

  it("404 bila data hilang saat delete (P2025)", async () => {
    mocks.findUnique.mockResolvedValue(nasiGoreng);
    mocks.delete.mockRejectedValue({ code: "P2025", message: "not found" });

    const res = await jsonRequest("DELETE", "/api/menu-items/1", ["OWNER"]);
    expect(res.status).toBe(404);
  });
});
