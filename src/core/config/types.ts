/**
 * Tipe domain konfigurasi produk (SPL).
 * Acuan: docs/architecture.md §3 dan docs/api-spec.md §1.
 */

export type Language = "id" | "en";
export type ChannelName = "DINE_IN" | "TAKEAWAY" | "DELIVERY";
export type PaymentMethodName = "CASH" | "QRIS" | "BANK_TRANSFER";
export type PaymentTiming = "PAY_FIRST" | "PAY_LATER";

export const CHANNELS: readonly ChannelName[] = ["DINE_IN", "TAKEAWAY", "DELIVERY"];
export const PAYMENT_METHODS: readonly PaymentMethodName[] = [
  "CASH",
  "QRIS",
  "BANK_TRANSFER",
];
export const PAYMENT_TIMINGS: readonly PaymentTiming[] = ["PAY_FIRST", "PAY_LATER"];
export const LANGUAGES: readonly Language[] = ["id", "en"];

export interface ProductFeatures {
  channels: ChannelName[];
  tableManagement: boolean;
  qrSelfOrder: boolean;
  kitchenDisplay: boolean;
  paymentMethods: PaymentMethodName[];
  paymentTiming: PaymentTiming;
  menuCategories: boolean;
  itemOptions: boolean;
  loyaltyPoints: boolean;
  csvExport: boolean;
  language: Language;
}

export interface OutletConfig {
  name: string;
  address: string;
  qrisImage?: string | null;
  bankAccount?: string | null;
}

export interface ProductConfig {
  product: string;
  name: string;
  outlet: OutletConfig;
  features: ProductFeatures;
}

/** Fitur turunan (derived features) yang dipakai untuk evaluasi batasan C1–C4. */
export interface FeatureContext {
  dineIn: boolean;
  takeaway: boolean;
  delivery: boolean;
  payLater: boolean;
  payFirst: boolean;
  tableManagement: boolean;
  qrSelfOrder: boolean;
  kitchenDisplay: boolean;
  menuCategories: boolean;
  itemOptions: boolean;
  loyaltyPoints: boolean;
  csvExport: boolean;
}

export interface ImpliesConstraint {
  id: string;
  type: "implies";
  when: Partial<FeatureContext>;
  require: Partial<FeatureContext>;
  description: string;
}

export interface MutexConstraint {
  id: string;
  type: "mutex";
  features: (keyof FeatureContext)[];
  description: string;
}

export type FeatureConstraint = ImpliesConstraint | MutexConstraint;

export interface FeatureModel {
  name: string;
  version: string;
  description?: string;
  mandatory: string[];
  variationPoints: Record<string, unknown>;
  constraints: FeatureConstraint[];
}

export interface ConfigIssue {
  /** Kode mesin, mis. "CONSTRAINT_C1" atau "INVALID_CHANNEL". */
  code: string;
  /** Pesan manusiawi yang siap ditampilkan saat fail-fast. */
  message: string;
  /** Lokasi masalah pada konfigurasi, mis. "features.channels". */
  path?: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ConfigIssue[];
}
