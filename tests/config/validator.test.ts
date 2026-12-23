import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  deriveFeatureContext,
  validateProductConfig,
  validateStructure,
} from "../../src/core/config/validator";
import type { FeatureModel, ProductConfig } from "../../src/core/config/types";

const model = JSON.parse(
  readFileSync(resolve(process.cwd(), "config/feature-model.json"), "utf8"),
) as FeatureModel;

function baseConfig(overrides: Partial<ProductConfig["features"]> = {}): ProductConfig {
  return {
    product: "TEST",
    name: "Produk Uji",
    outlet: { name: "Outlet Uji", address: "Jl. Uji No. 1" },
    features: {
      channels: ["TAKEAWAY"],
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
      ...overrides,
    },
  };
}

function issueCodes(raw: unknown): string[] {
  return validateProductConfig(raw, model).issues.map((issue) => issue.code);
}

describe("deriveFeatureContext", () => {
  it("menurunkan kanal, timing, dan flag fitur dengan benar", () => {
    const context = deriveFeatureContext(
      baseConfig({
        channels: ["DINE_IN", "DELIVERY"],
        tableManagement: true,
        qrSelfOrder: true,
        kitchenDisplay: true,
        paymentTiming: "PAY_LATER",
        loyaltyPoints: true,
      }),
    );

    expect(context).toMatchObject({
      dineIn: true,
      takeaway: false,
      delivery: true,
      payLater: true,
      payFirst: false,
      tableManagement: true,
      qrSelfOrder: true,
      kitchenDisplay: true,
      loyaltyPoints: true,
      menuCategories: false,
    });
  });
});

describe("konfigurasi produk contoh P1/P2/P3", () => {
  it.each([
    "config/products/p1-warung-basic.json",
    "config/products/p2-kafe-dine-in.json",
    "config/products/p3-cloud-kitchen.json",
  ])("%s lolos validasi", (path) => {
    const raw = JSON.parse(readFileSync(resolve(process.cwd(), path), "utf8"));
    const result = validateProductConfig(raw, model);
    expect(result.issues).toEqual([]);
    expect(result.valid).toBe(true);
  });
});

describe("batasan lintas-pohon C1–C4 (FR-CFG-01)", () => {
  it("C1: DineIn tanpa TableManagement ditolak", () => {
    const codes = issueCodes(
      baseConfig({ channels: ["DINE_IN"], tableManagement: false }),
    );
    expect(codes).toContain("CONSTRAINT_C1");
  });

  it("C1: DineIn dengan TableManagement diterima", () => {
    const result = validateProductConfig(
      baseConfig({ channels: ["DINE_IN"], tableManagement: true }),
      model,
    );
    expect(result.valid).toBe(true);
  });

  it("C2: QRSelfOrder tanpa DineIn ditolak", () => {
    const codes = issueCodes(
      baseConfig({ channels: ["TAKEAWAY"], qrSelfOrder: true }),
    );
    expect(codes).toContain("CONSTRAINT_C2");
  });

  it("C3: PayLater tanpa DineIn ditolak", () => {
    const codes = issueCodes(
      baseConfig({ channels: ["TAKEAWAY"], paymentTiming: "PAY_LATER" }),
    );
    expect(codes).toContain("CONSTRAINT_C3");
  });

  it("C3: PayLater dengan DineIn diterima", () => {
    const result = validateProductConfig(
      baseConfig({
        channels: ["DINE_IN"],
        tableManagement: true,
        paymentTiming: "PAY_LATER",
      }),
      model,
    );
    expect(result.valid).toBe(true);
  });

  it("C4: Delivery + PayLater ditolak (beserta C3)", () => {
    const codes = issueCodes(
      baseConfig({ channels: ["DELIVERY"], paymentTiming: "PAY_LATER" }),
    );
    expect(codes).toContain("CONSTRAINT_C4");
    expect(codes).toContain("CONSTRAINT_C3");
  });

  it("C4: Delivery dengan PayFirst diterima", () => {
    const result = validateProductConfig(
      baseConfig({ channels: ["DELIVERY"], paymentTiming: "PAY_FIRST" }),
      model,
    );
    expect(result.valid).toBe(true);
  });

  it("pesan pelanggaran menyebutkan ID batasan dan deskripsi", () => {
    const result = validateProductConfig(
      baseConfig({ channels: ["DINE_IN"], tableManagement: false }),
      model,
    );
    expect(result.issues[0].message).toContain("C1");
    expect(result.issues[0].message).toContain("TableManagement");
  });
});

describe("validasi struktural", () => {
  it("menolak root non-objek", () => {
    expect(validateStructure(null).map((issue) => issue.code)).toEqual([
      "INVALID_CONFIG_ROOT",
    ]);
  });

  it("menolak product/name kosong", () => {
    const codes = validateStructure({
      product: "",
      name: "",
      outlet: { name: "A", address: "B" },
      features: baseConfig().features,
    }).map((issue) => issue.code);

    expect(codes).toContain("INVALID_PRODUCT_ID");
    expect(codes).toContain("INVALID_PRODUCT_NAME");
  });

  it("menolak outlet tanpa nama/alamat", () => {
    const codes = validateStructure({
      product: "P1",
      name: "Warung",
      outlet: { name: "", address: "" },
      features: baseConfig().features,
    }).map((issue) => issue.code);

    expect(codes).toContain("INVALID_OUTLET_NAME");
    expect(codes).toContain("INVALID_OUTLET_ADDRESS");
  });

  it("menolak channels kosong", () => {
    const codes = issueCodes(baseConfig({ channels: [] }));
    expect(codes).toContain("INVALID_VARIATION_POINT");
  });

  it("menolak kanal tidak dikenal", () => {
    const codes = issueCodes(
      baseConfig({ channels: ["PICKUP"] as unknown as ProductConfig["features"]["channels"] }),
    );
    expect(codes).toContain("INVALID_VARIATION_VALUE");
  });

  it("menolak nilai duplikat", () => {
    const codes = issueCodes(
      baseConfig({ channels: ["TAKEAWAY", "TAKEAWAY"] }),
    );
    expect(codes).toContain("DUPLICATE_VARIATION_VALUE");
  });

  it("menolak metode pembayaran tidak dikenal", () => {
    const codes = issueCodes(
      baseConfig({
        paymentMethods: ["CASH", "BITCOIN"] as unknown as ProductConfig["features"]["paymentMethods"],
      }),
    );
    expect(codes).toContain("INVALID_VARIATION_VALUE");
  });

  it("menolak paymentTiming tidak valid", () => {
    const codes = issueCodes(
      baseConfig({ paymentTiming: "PAY_WHENEVER" as unknown as "PAY_FIRST" }),
    );
    expect(codes).toContain("INVALID_PAYMENT_TIMING");
  });

  it("menolak bahasa tidak didukung", () => {
    const codes = issueCodes(
      baseConfig({ language: "fr" as unknown as "id" }),
    );
    expect(codes).toContain("INVALID_LANGUAGE");
  });

  it("menolak feature flag non-boolean", () => {
    const codes = issueCodes(
      baseConfig({ kitchenDisplay: "yes" as unknown as boolean }),
    );
    expect(codes).toContain("INVALID_FEATURE_FLAG");
  });

  it("berhenti mengevaluasi constraint bila struktur tidak valid", () => {
    const result = validateProductConfig(
      baseConfig({
        channels: ["DINE_IN"],
        tableManagement: false,
        paymentMethods: [],
      }),
      model,
    );
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.code)).not.toContain("CONSTRAINT_C1");
  });
});
