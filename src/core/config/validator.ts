/**
 * Feature Validator Engine — FR-CFG-01.
 *
 * Fungsi murni (tanpa I/O) agar mudah diuji. Validator memeriksa:
 *  1. Kelengkapan & tipe struktural konfigurasi produk.
 *  2. Keanggotaan nilai pada domain variation point.
 *  3. Batasan lintas-pohon C1–C4 yang dimuat dari feature-model.json.
 */
import {
  CHANNELS,
  LANGUAGES,
  PAYMENT_METHODS,
  PAYMENT_TIMINGS,
  type ConfigIssue,
  type FeatureContext,
  type FeatureConstraint,
  type FeatureModel,
  type ProductConfig,
  type ValidationResult,
} from "./types";

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Menurunkan fitur turunan (derived features) dari konfigurasi produk. */
export function deriveFeatureContext(config: ProductConfig): FeatureContext {
  const features = config.features;
  const hasChannel = (channel: string): boolean =>
    Array.isArray(features.channels) && features.channels.includes(channel as never);

  return {
    dineIn: hasChannel("DINE_IN"),
    takeaway: hasChannel("TAKEAWAY"),
    delivery: hasChannel("DELIVERY"),
    payLater: features.paymentTiming === "PAY_LATER",
    payFirst: features.paymentTiming === "PAY_FIRST",
    tableManagement: features.tableManagement === true,
    qrSelfOrder: features.qrSelfOrder === true,
    kitchenDisplay: features.kitchenDisplay === true,
    menuCategories: features.menuCategories === true,
    itemOptions: features.itemOptions === true,
    loyaltyPoints: features.loyaltyPoints === true,
    csvExport: features.csvExport === true,
  };
}

function checkBoolean(
  source: UnknownRecord,
  key: string,
  path: string,
  issues: ConfigIssue[],
): void {
  if (typeof source[key] !== "boolean") {
    issues.push({
      code: "INVALID_FEATURE_FLAG",
      message: `Fitur '${path}' harus berupa boolean (true/false).`,
      path,
    });
  }
}

function checkStringArray(
  value: unknown,
  key: string,
  path: string,
  domain: readonly string[],
  issues: ConfigIssue[],
): void {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push({
      code: "INVALID_VARIATION_POINT",
      message: `'${path}' wajib berisi minimal satu nilai dari: ${domain.join(", ")}.`,
      path,
    });
    return;
  }

  for (const item of value) {
    if (typeof item !== "string" || !domain.includes(item)) {
      issues.push({
        code: "INVALID_VARIATION_VALUE",
        message: `Nilai '${String(item)}' pada '${path}' tidak dikenal. Pilihan valid: ${domain.join(", ")}.`,
        path,
      });
    }
  }

  const duplicates = value.filter((item, index) => value.indexOf(item) !== index);
  if (duplicates.length > 0) {
    issues.push({
      code: "DUPLICATE_VARIATION_VALUE",
      message: `'${path}' mengandung nilai duplikat: ${[...new Set(duplicates)].join(", ")}.`,
      path,
    });
  }
}

/** Validasi struktural terhadap bentuk ProductConfig. */
export function validateStructure(raw: unknown): ConfigIssue[] {
  const issues: ConfigIssue[] = [];

  if (!isRecord(raw)) {
    return [
      {
        code: "INVALID_CONFIG_ROOT",
        message: "Konfigurasi produk harus berupa objek JSON.",
      },
    ];
  }

  if (typeof raw.product !== "string" || raw.product.trim() === "") {
    issues.push({
      code: "INVALID_PRODUCT_ID",
      message: "'product' wajib berupa string tidak kosong (mis. \"P1\").",
      path: "product",
    });
  }

  if (typeof raw.name !== "string" || raw.name.trim() === "") {
    issues.push({
      code: "INVALID_PRODUCT_NAME",
      message: "'name' wajib berupa string tidak kosong.",
      path: "name",
    });
  }

  if (!isRecord(raw.outlet)) {
    issues.push({
      code: "INVALID_OUTLET",
      message: "'outlet' wajib berupa objek.",
      path: "outlet",
    });
  } else {
    if (typeof raw.outlet.name !== "string" || raw.outlet.name.trim() === "") {
      issues.push({
        code: "INVALID_OUTLET_NAME",
        message: "'outlet.name' wajib berupa string tidak kosong.",
        path: "outlet.name",
      });
    }
    if (typeof raw.outlet.address !== "string" || raw.outlet.address.trim() === "") {
      issues.push({
        code: "INVALID_OUTLET_ADDRESS",
        message: "'outlet.address' wajib berupa string tidak kosong.",
        path: "outlet.address",
      });
    }
  }

  if (!isRecord(raw.features)) {
    issues.push({
      code: "INVALID_FEATURES",
      message: "'features' wajib berupa objek.",
      path: "features",
    });
    return issues;
  }

  const features = raw.features;

  checkStringArray(features.channels, "channels", "features.channels", CHANNELS, issues);
  checkStringArray(
    features.paymentMethods,
    "paymentMethods",
    "features.paymentMethods",
    PAYMENT_METHODS,
    issues,
  );

  if (
    typeof features.paymentTiming !== "string" ||
    !PAYMENT_TIMINGS.includes(features.paymentTiming as never)
  ) {
    issues.push({
      code: "INVALID_PAYMENT_TIMING",
      message: `'features.paymentTiming' harus salah satu dari: ${PAYMENT_TIMINGS.join(", ")}.`,
      path: "features.paymentTiming",
    });
  }

  if (
    typeof features.language !== "string" ||
    !LANGUAGES.includes(features.language as never)
  ) {
    issues.push({
      code: "INVALID_LANGUAGE",
      message: `'features.language' harus salah satu dari: ${LANGUAGES.join(", ")}.`,
      path: "features.language",
    });
  }

  const booleanFlags = [
    "tableManagement",
    "qrSelfOrder",
    "kitchenDisplay",
    "menuCategories",
    "itemOptions",
    "loyaltyPoints",
    "csvExport",
  ];
  for (const flag of booleanFlags) {
    checkBoolean(features, flag, `features.${flag}`, issues);
  }

  return issues;
}

function evaluateConstraint(
  constraint: FeatureConstraint,
  context: FeatureContext,
): ConfigIssue | null {
  if (constraint.type === "implies") {
    const antecedentHolds = Object.entries(constraint.when).every(
      ([key, expected]) => context[key as keyof FeatureContext] === expected,
    );
    if (!antecedentHolds) return null;

    const consequentHolds = Object.entries(constraint.require).every(
      ([key, expected]) => context[key as keyof FeatureContext] === expected,
    );
    if (consequentHolds) return null;

    return {
      code: `CONSTRAINT_${constraint.id}`,
      message: `Batasan ${constraint.id} dilanggar — ${constraint.description}`,
      path: "features",
    };
  }

  const activeFeatures = constraint.features.filter(
    (feature) => context[feature] === true,
  );
  if (activeFeatures.length <= 1) return null;

  return {
    code: `CONSTRAINT_${constraint.id}`,
    message: `Batasan ${constraint.id} dilanggar — ${constraint.description}`,
    path: "features",
  };
}

/** Validasi batasan lintas-pohon dari model fitur. */
export function validateConstraints(
  context: FeatureContext,
  model: FeatureModel,
): ConfigIssue[] {
  return model.constraints
    .map((constraint) => evaluateConstraint(constraint, context))
    .filter((issue): issue is ConfigIssue => issue !== null);
}

/**
 * Validasi menyeluruh: struktur + batasan.
 * @param raw hasil parse JSON (belum dipercaya)
 */
export function validateProductConfig(raw: unknown, model: FeatureModel): ValidationResult {
  const structuralIssues = validateStructure(raw);
  if (structuralIssues.length > 0) {
    return { valid: false, issues: structuralIssues };
  }

  const config = raw as ProductConfig;
  const context = deriveFeatureContext(config);
  const constraintIssues = validateConstraints(context, model);

  return {
    valid: constraintIssues.length === 0,
    issues: constraintIssues,
  };
}

export function formatIssues(issues: ConfigIssue[]): string {
  return issues
    .map((issue, index) => `  ${index + 1}. [${issue.code}] ${issue.message}`)
    .join("\n");
}
