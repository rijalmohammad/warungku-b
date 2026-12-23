import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FeatureConfigError,
  getActiveConfig,
  getFeatureContext,
  initializeConfig,
  loadAndValidateConfig,
  resetConfigForTests,
} from "../../src/core/config/loader";

const FEATURE_MODEL_PATH = resolve(process.cwd(), "config/feature-model.json");
const P2_CONFIG_PATH = resolve(process.cwd(), "config/products/p2-kafe-dine-in.json");

let tempDir: string;

function writeConfig(contents: unknown, filename = "product-config.json"): string {
  const path = join(tempDir, filename);
  writeFileSync(
    path,
    typeof contents === "string" ? contents : JSON.stringify(contents, null, 2),
  );
  return path;
}

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "warungku-config-"));
  resetConfigForTests();
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
  resetConfigForTests();
});

describe("loadAndValidateConfig", () => {
  it("memuat konfigurasi P2 yang valid beserta context turunannya", () => {
    const loaded = loadAndValidateConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: P2_CONFIG_PATH,
    });

    expect(loaded.product.product).toBe("P2");
    expect(loaded.context.dineIn).toBe(true);
    expect(loaded.context.payLater).toBe(true);
    expect(loaded.model.constraints).toHaveLength(4);
  });

  it("gagal fail-fast bila file konfigurasi tidak ada", () => {
    expect(() =>
      loadAndValidateConfig({
        featureModelPath: FEATURE_MODEL_PATH,
        productConfigPath: join(tempDir, "tidak-ada.json"),
      }),
    ).toThrow(FeatureConfigError);

    try {
      loadAndValidateConfig({
        featureModelPath: FEATURE_MODEL_PATH,
        productConfigPath: join(tempDir, "tidak-ada.json"),
      });
    } catch (error) {
      expect((error as FeatureConfigError).issues[0].code).toBe("CONFIG_FILE_MISSING");
    }
  });

  it("gagal fail-fast bila JSON rusak", () => {
    const path = writeConfig("{ ini bukan json }");
    expect(() =>
      loadAndValidateConfig({
        featureModelPath: FEATURE_MODEL_PATH,
        productConfigPath: path,
      }),
    ).toThrow(/bukan JSON yang valid/);
  });

  it("gagal fail-fast bila batasan C1 dilanggar", () => {
    const path = writeConfig({
      product: "BAD",
      name: "Rusak",
      outlet: { name: "Outlet", address: "Jl. X" },
      features: {
        channels: ["DINE_IN"],
        tableManagement: false,
        qrSelfOrder: false,
        kitchenDisplay: false,
        paymentMethods: ["CASH"],
        paymentTiming: "PAY_FIRST",
        menuCategories: false,
        itemOptions: false,
        loyaltyPoints: false,
        csvExport: false,
        language: "id",
      },
    });

    try {
      loadAndValidateConfig({
        featureModelPath: FEATURE_MODEL_PATH,
        productConfigPath: path,
      });
      throw new Error("seharusnya gagal");
    } catch (error) {
      expect(error).toBeInstanceOf(FeatureConfigError);
      expect((error as FeatureConfigError).issues.map((i) => i.code)).toContain(
        "CONSTRAINT_C1",
      );
      expect((error as Error).message).toContain("Aplikasi dihentikan");
    }
  });

  it("gagal bila feature model tidak punya constraints", () => {
    const modelPath = writeConfig({ name: "rusak" }, "feature-model.json");
    const path = writeConfig(JSON.parse(readFileSync(P2_CONFIG_PATH, "utf8")));

    try {
      loadAndValidateConfig({
        featureModelPath: modelPath,
        productConfigPath: path,
      });
      throw new Error("seharusnya gagal");
    } catch (error) {
      expect((error as FeatureConfigError).issues[0].code).toBe("INVALID_FEATURE_MODEL");
    }
  });
});

describe("initializeConfig (singleton runtime)", () => {
  it("mengisi getter setelah inisialisasi berhasil", () => {
    initializeConfig({
      featureModelPath: FEATURE_MODEL_PATH,
      productConfigPath: P2_CONFIG_PATH,
    });

    expect(getActiveConfig().name).toBe("Kafe Dine-in");
    expect(getFeatureContext().qrSelfOrder).toBe(true);
  });

  it("getter melempar error bila belum diinisialisasi", () => {
    expect(() => getActiveConfig()).toThrow(/belum diinisialisasi/);
  });
});
