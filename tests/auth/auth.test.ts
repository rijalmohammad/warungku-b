import { createServer, type AddressInfo, type Server } from "node:http";
import { hash } from "bcrypt";
import { decode, sign } from "jsonwebtoken";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app";

const mocks = vi.hoisted(() => ({
  staffFindFirst: vi.fn(),
  staffFindUnique: vi.fn(),
}));

vi.mock("../../src/lib/prisma", () => ({
  prisma: {
    staff: {
      findFirst: mocks.staffFindFirst,
      findUnique: mocks.staffFindUnique,
    },
  },
}));

const JWT_SECRET = "test-jwt-secret";

interface StaffRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  roles: string[];
  active: boolean;
}

let staff: StaffRecord;
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  process.env.JWT_SECRET = JWT_SECRET;
  staff = {
    id: "usr-01",
    name: "Budi Owner",
    email: "owner@warungku.id",
    passwordHash: await hash("secret123", 4),
    roles: ["OWNER"],
    active: true,
  };
  server = createServer(createApp());
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((done) => server.close(() => done()));
});

beforeEach(() => {
  mocks.staffFindFirst.mockReset();
  mocks.staffFindUnique.mockReset();
});

function postLogin(body: unknown) {
  return fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/login (FR-USR-01)", () => {
  it("berhasil login dan mengeluarkan JWT 12 jam", async () => {
    mocks.staffFindFirst.mockResolvedValue(staff);

    const response = await postLogin({ email: "Owner@Warungku.id", password: "secret123" });
    expect(response.status).toBe(200);

    const data = await response.json();
    expect(data.user).toEqual({
      id: "usr-01",
      name: "Budi Owner",
      email: "owner@warungku.id",
      roles: ["OWNER"],
    });

    const decoded = decode(data.token) as { sub: string; roles: string[]; iat: number; exp: number };
    expect(decoded.sub).toBe("usr-01");
    expect(decoded.roles).toEqual(["OWNER"]);
    expect(decoded.exp - decoded.iat).toBe(12 * 60 * 60);

    expect(mocks.staffFindFirst).toHaveBeenCalledWith({
      where: { email: { equals: "owner@warungku.id", mode: "insensitive" } },
    });
  });

  it("menolak password salah dengan 401", async () => {
    mocks.staffFindFirst.mockResolvedValue(staff);

    const response = await postLogin({ email: "owner@warungku.id", password: "salah" });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "INVALID_CREDENTIALS" });
  });

  it("menolak email tidak terdaftar dengan 401", async () => {
    mocks.staffFindFirst.mockResolvedValue(null);

    const response = await postLogin({ email: "tidakada@warungku.id", password: "secret123" });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "INVALID_CREDENTIALS" });
  });

  it("menolak staf nonaktif dengan 401", async () => {
    mocks.staffFindFirst.mockResolvedValue({ ...staff, active: false });

    const response = await postLogin({ email: "owner@warungku.id", password: "secret123" });
    expect(response.status).toBe(401);
  });

  it("mengembalikan 400 bila email/password kosong", async () => {
    const response = await postLogin({ email: "", password: "" });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "VALIDATION_ERROR" });
    expect(mocks.staffFindFirst).not.toHaveBeenCalled();
  });

  it("mengembalikan 400 bila tipe email/password bukan string", async () => {
    const response = await postLogin({ email: 123, password: null });
    expect(response.status).toBe(400);
  });
});

describe("GET /api/auth/me", () => {
  function tokenFor(id = "usr-01") {
    return sign({ sub: id, roles: ["OWNER"] }, JWT_SECRET, { expiresIn: "12h" });
  }

  it("mengembalikan profil staf untuk token valid", async () => {
    mocks.staffFindUnique.mockResolvedValue(staff);

    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tokenFor()}` },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      user: {
        id: "usr-01",
        name: "Budi Owner",
        email: "owner@warungku.id",
        roles: ["OWNER"],
      },
    });
    expect(mocks.staffFindUnique).toHaveBeenCalledWith({ where: { id: "usr-01" } });
  });

  it("401 bila token tidak ada", async () => {
    const response = await fetch(`${baseUrl}/api/auth/me`);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "UNAUTHORIZED" });
  });

  it("401 bila token tidak valid", async () => {
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: "Bearer token-palsu" },
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "INVALID_TOKEN" });
  });

  it("401 bila token kedaluwarsa", async () => {
    const expired = sign({ sub: "usr-01", roles: ["OWNER"] }, JWT_SECRET, { expiresIn: -10 });
    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${expired}` },
    });
    expect(response.status).toBe(401);
  });

  it("401 bila staf tidak ditemukan atau nonaktif", async () => {
    mocks.staffFindUnique.mockResolvedValue({ ...staff, active: false });

    const response = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${tokenFor()}` },
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "UNAUTHORIZED" });
  });
});
