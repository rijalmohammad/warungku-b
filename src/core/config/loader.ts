/**
 * Config Loader & Bootstrap (FR-CFG-01).
 *
 * Membaca feature-model.json dan product-config.json, memvalidasi, lalu
 * menyimpan konfigurasi aktif sebagai singleton. Bila tidak valid, aplikasi
 * WAJIB gagal start (fail-fast) dengan pesan yang spesifik.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  deriveFeatureContext,
  formatIssues,
  validateProductConfig,
} from "./validator";
import type {
  ConfigIssue,
  FeatureContext,
  FeatureModel,
  ProductConfig,
  ValidationResult,
} from "./types";

export class FeatureConfigError extends Error {
  readonly issues: ConfigIssue[];
  readonly source: string;

  constructor(source: string, issues: ConfigIssue[]) {
    super(
      `Konfigurasi produk tidak valid (${source}). Aplikasi dihentikan.\n${formatIssues(issues)}`,
    );
    this.name = "FeatureConfigError";
    this.issues = issues;
    this.source = source;
  }
}

interface RuntimeConfig {
  product: ProductConfig;
  model: FeatureModel;
  context: FeatureContext;
}

let runtime: RuntimeConfig | null = null;

function readJsonFile<T>(absolutePath: string, label: string): T {
  let contents: string;

  try {
    contents = readFileSync(absolutePath, "utf8");
  } catch {
    throw new FeatureConfigError(absolutePath, [
      {
        code: "CONFIG_FILE_MISSING",
        message: `File ${label} tidak ditemukan atau tidak dapat dibaca di '${absolutePath}'.`,
      },
    ]);
  }

  try {
    return JSON.parse(contents) as T;
  } catch (error) {
    throw new FeatureConfigError(absolutePath, [
      {
        code: "CONFIG_INVALID_JSON",
        message: `File ${label} bukan JSON yang valid: ${(error as Error).message}`,
      },
    ]);
  }
}

function validateFeatureModel(model: unknown, source: string): FeatureModel {
  if (
    typeof model !== "object" ||
    model === null ||
    !Array.isArray((model as FeatureModel).constraints)
  ) {
    throw new FeatureConfigError(source, [
      {
        code: "INVALID_FEATURE_MODEL",
        message: "Feature model wajib memiliki array 'constraints'.",
      },
    ]);
  }
  return model as FeatureModel;
}

export function resolveConfigPaths(options?: {
  featureModelPath?: string;
  productConfigPath?: string;
}): { featureModelPath: string; productConfigPath: string } {
  return {
    featureModelPath:
      options?.featureModelPath ??
      process.env.FEATURE_MODEL_PATH ??
      resolve(process.cwd(), "config/feature-model.json"),
    productConfigPath:
      options?.productConfigPath ??
      process.env.PRODUCT_CONFIG_PATH ??
      resolve(process.cwd(), "config/product-config.json"),
  };
}

/**
 * Memuat + memvalidasi konfigurasi. Tidak mengubah singleton (aman untuk tes).
 * @throws FeatureConfigError bila konfigurasi tidak valid.
 */
export function loadAndValidateConfig(options?: {
  featureModelPath?: string;
  productConfigPath?: string;
}): RuntimeConfig & { result: ValidationResult } {
  const paths = resolveConfigPaths(options);

  const model = validateFeatureModel(
    readJsonFile<unknown>(paths.featureModelPath, "feature model"),
    paths.featureModelPath,
  );

  const rawProduct = readJsonFile<unknown>(paths.productConfigPath, "product config");
  const result = validateProductConfig(rawProduct, model);

  if (!result.valid) {
    throw new FeatureConfigError(paths.productConfigPath, result.issues);
  }

  const product = rawProduct as ProductConfig;

  return {
    product,
    model,
    context: deriveFeatureContext(product),
    result,
  };
}

/**
 * Inisialisasi konfigurasi runtime sekali saat startup.
 * @throws FeatureConfigError (fail-fast).
 */
export function initializeConfig(options?: {
  featureModelPath?: string;
  productConfigPath?: string;
}): RuntimeConfig {
  const loaded = loadAndValidateConfig(options);
  runtime = { product: loaded.product, model: loaded.model, context: loaded.context };
  return runtime;
}

function requireRuntime(): RuntimeConfig {
  if (!runtime) {
    throw new Error(
      "Konfigurasi runtime belum diinisialisasi. Panggil initializeConfig() saat startup.",
    );
  }
  return runtime;
}

export function getActiveConfig(): ProductConfig {
  return requireRuntime().product;
}

export function getFeatureContext(): FeatureContext {
  return requireRuntime().context;
}

export function getFeatureModel(): FeatureModel {
  return requireRuntime().model;
}

/** Hanya untuk pengujian: reset singleton. */
export function resetConfigForTests(): void {
  runtime = null;
}
