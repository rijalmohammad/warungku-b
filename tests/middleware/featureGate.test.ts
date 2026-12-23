import { createServer, type AddressInfo, type Server } from "node:http";
import { resolve } from "node:path";
import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  initializeConfig,
  resetConfigForTests,
} from "../../src/core/config/loader";
import {
  ApiError,
  errorHandler,
  notFoundHandler,
} from "../../src/core/middleware/errorHandler";
import {
  featureEnabled,
  requireFeature,
} from "../../src/core/middleware/featureGate";

const FEATURE_MODEL_PATH = resolve(process.cwd(), "config/feature-model.json");

function configPath(file: string): string {
  return resolve(process.cwd(), "config/products", file);
}

let server: Server | undefined;

async function withServer(app: Express, fn: (baseUrl: string) => Promise<void>) {
  server = createServer(app);
  await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((done) => server!.close(() => done()));
    server = undefined;
  }
}

function buildApp(): Express {
  const app = express();
  app.get("/api/core", (_req, res) => {
    res.json({ ok: true });
  });
  app.get("/api/table", requireFeature("tableManagement"), (_req, res) => {
    res.json({ ok: true });
  });
  app.get(
    "/api/csv",
    requireFeature("csvExport", "kitchenDisplay"),
    (_req, res) => {
      res.json({ ok: true });
    },
  );
  app.get("/api/unauthorized", () => {
    throw new ApiError(401, "UNAUTHORIZED", "Sesi tidak valid.");
  });
  app.get("/api/crash", () => {
    throw new Error("boom");
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

beforeEach(() => {
  resetConfigForTests();
});

afterEach(() => {
  resetConfigForTests();
});

describe("feature gate (FR-CFG-02)", () => {
  it("meloloskan endpoint bila fitur aktif (P2: tableManagement)", async () => {
    initializeConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: configPath("p2-kafe-dine-in.json"),
    });

    await withServer(buildApp(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/table`);
      expect(response.status).toBe(200);
    });
  });

  it("mengembalikan 404 untuk fitur non-aktif (P2 tanpa csvExport)", async () => {
    initializeConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: configPath("p2-kafe-dine-in.json"),
    });

    await withServer(buildApp(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/csv`);
      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toMatchObject({ error: "NOT_FOUND" });
    });
  });

  it("mengharuskan SEMUA fitur pada requireFeature aktif", async () => {
    // P3: kitchenDisplay aktif, tetapi csvExport... juga aktif. Gunakan route
    // yang meminta kombinasi tidak lengkap pada P1.
    initializeConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: configPath("p1-warung-basic.json"),
    });

    await withServer(buildApp(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/csv`);
      expect(response.status).toBe(404);
    });
  });

  it("featureEnabled membaca konfigurasi aktif", () => {
    initializeConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: configPath("p3-cloud-kitchen.json"),
    });

    expect(featureEnabled("csvExport")).toBe(true);
    expect(featureEnabled("loyaltyPoints")).toBe(false);
  });
});

describe("error handler", () => {
  it("mengembalikan 404 standar untuk route tak dikenal", async () => {
    initializeConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: configPath("p1-warung-basic.json"),
    });

    await withServer(buildApp(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/tidak-ada`);
      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({
        error: "NOT_FOUND",
        message: "Endpoint tidak ditemukan.",
      });
    });
  });

  it("meneruskan status ApiError", async () => {
    initializeConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: configPath("p1-warung-basic.json"),
    });

    await withServer(buildApp(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/unauthorized`);
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({
        error: "UNAUTHORIZED",
        message: "Sesi tidak valid.",
      });
    });
  });

  it("menyamarkan error tak terduga sebagai 500", async () => {
    initializeConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: configPath("p1-warung-basic.json"),
    });

    await withServer(buildApp(), async (baseUrl) => {
      const response = await fetch(`${baseUrl}/api/crash`);
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toMatchObject({
        error: "INTERNAL_SERVER_ERROR",
      });
    });
  });
});
