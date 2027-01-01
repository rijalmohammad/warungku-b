import type { MenuItem, Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../middleware/errorHandler";

const OWNER_ONLY_FIELDS = ["name", "price", "description", "photoUrl", "categoryId"] as const;
const UPDATABLE_FIELDS = ["soldOut", ...OWNER_ONLY_FIELDS] as const;

type UpdatableField = (typeof UPDATABLE_FIELDS)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseId(raw: unknown): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "ID menu tidak valid.");
  }
  return id;
}

function validateName(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Field 'name' wajib diisi.");
  }
  const name = value.trim();
  if (name.length > 100) {
    throw new ApiError(400, "VALIDATION_ERROR", "Field 'name' maksimal 100 karakter.");
  }
  return name;
}

function validatePrice(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Field 'price' wajib berupa bilangan bulat positif (IDR)."
    );
  }
  return value;
}

function validateOptionalString(value: unknown, field: string): string | null {
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new ApiError(400, "VALIDATION_ERROR", `Field '${field}' harus berupa teks.`);
  }
  return value;
}

function validateCategoryId(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Field 'categoryId' harus berupa bilangan bulat positif."
    );
  }
  return value;
}

function isPrismaError(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

export async function listMenuItems(): Promise<MenuItem[]> {
  return prisma.menuItem.findMany({ orderBy: { id: "asc" } });
}

export async function createMenuItem(body: unknown): Promise<MenuItem> {
  if (!isRecord(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Body permintaan tidak valid.");
  }

  const data: Prisma.MenuItemUncheckedCreateInput = {
    name: validateName(body.name),
    price: validatePrice(body.price),
  };

  if (body.description !== undefined) {
    data.description = validateOptionalString(body.description, "description");
  }
  if (body.photoUrl !== undefined) {
    data.photoUrl = validateOptionalString(body.photoUrl, "photoUrl");
  }
  if (body.categoryId !== undefined) {
    data.categoryId = validateCategoryId(body.categoryId);
  }

  return prisma.menuItem.create({ data });
}

export async function updateMenuItem(
  rawId: unknown,
  body: unknown,
  actorRoles: string[]
): Promise<MenuItem> {
  const id = parseId(rawId);
  if (!isRecord(body)) {
    throw new ApiError(400, "VALIDATION_ERROR", "Body permintaan tidak valid.");
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "Tidak ada field yang diperbarui.");
  }

  const isOwner = actorRoles.includes("OWNER");
  if (!isOwner) {
    if (!actorRoles.includes("CASHIER")) {
      throw new ApiError(403, "FORBIDDEN", "Peran tidak memiliki izin mengubah menu.");
    }
    const forbiddenField = keys.find((key) => key !== "soldOut");
    if (forbiddenField) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Kasir hanya dapat mengubah status 'soldOut'."
      );
    }
  }

  const unknownField = keys.find(
    (key) => !(UPDATABLE_FIELDS as readonly string[]).includes(key)
  );
  if (unknownField) {
    throw new ApiError(400, "VALIDATION_ERROR", `Field '${unknownField}' tidak dikenal.`);
  }

  const data: Prisma.MenuItemUpdateInput = {};
  for (const key of keys as UpdatableField[]) {
    const value = body[key];
    switch (key) {
      case "name":
        data.name = validateName(value);
        break;
      case "price":
        data.price = validatePrice(value);
        break;
      case "description":
        data.description = validateOptionalString(value, "description");
        break;
      case "photoUrl":
        data.photoUrl = validateOptionalString(value, "photoUrl");
        break;
      case "categoryId": {
        const categoryId = validateCategoryId(value);
        data.category = categoryId === null ? { disconnect: true } : { connect: { id: categoryId } };
        break;
      }
      case "soldOut":
        if (typeof value !== "boolean") {
          throw new ApiError(400, "VALIDATION_ERROR", "Field 'soldOut' harus boolean.");
        }
        data.soldOut = value;
        break;
    }
  }

  const existing = await prisma.menuItem.findUnique({ where: { id } });
  if (!existing) {
    throw new ApiError(404, "NOT_FOUND", "Item menu tidak ditemukan.");
  }

  try {
    return await prisma.menuItem.update({ where: { id }, data });
  } catch (error) {
    if (isPrismaError(error, "P2025")) {
      throw new ApiError(404, "NOT_FOUND", "Item menu tidak ditemukan.");
    }
    throw error;
  }
}

export async function deleteMenuItem(rawId: unknown): Promise<{ deleted: true }> {
  const id = parseId(rawId);

  const existing = await prisma.menuItem.findUnique({ where: { id } });
  if (!existing) {
    throw new ApiError(404, "NOT_FOUND", "Item menu tidak ditemukan.");
  }

  try {
    await prisma.menuItem.delete({ where: { id } });
  } catch (error) {
    if (isPrismaError(error, "P2025")) {
      throw new ApiError(404, "NOT_FOUND", "Item menu tidak ditemukan.");
    }
    if (isPrismaError(error, "P2003")) {
      throw new ApiError(
        409,
        "CONFLICT",
        "Item menu tidak dapat dihapus karena sudah digunakan pada pesanan."
      );
    }
    throw error;
  }

  return { deleted: true };
}
