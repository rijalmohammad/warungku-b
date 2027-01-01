import { compare } from "bcrypt";
import { sign, verify, type SignOptions } from "jsonwebtoken";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../middleware/errorHandler";

export const JWT_EXPIRES_IN: SignOptions["expiresIn"] = "12h";

const DEV_JWT_SECRET = "warungku-secret-dev";

function getJwtSecret(): string {
  return process.env.JWT_SECRET || DEV_JWT_SECRET;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface LoginUser {
  id: string;
  name: string;
  email: string;
  roles: string[];
}

export interface LoginOutput {
  token: string;
  user: LoginUser;
}

export interface TokenPayload {
  sub: string;
  roles: string[];
}

/**
 * Login staf (FR-USR-01 / NFR-06).
 * Password diverifikasi dengan bcrypt terhadap hash di database.
 * Token JWT berlaku 12 jam.
 */
export async function login(input: Partial<LoginInput>): Promise<LoginOutput> {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (!email || !password) {
    throw new ApiError(400, "VALIDATION_ERROR", "Email dan password wajib diisi.");
  }

  const staff = await prisma.staff.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
  });

  if (!staff || !staff.active) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Email atau password salah.");
  }

  const passwordValid = await compare(password, staff.passwordHash);
  if (!passwordValid) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Email atau password salah.");
  }

  const roles = staff.roles.map(String);
  const token = sign({ sub: staff.id, roles }, getJwtSecret(), {
    expiresIn: JWT_EXPIRES_IN,
  });

  return {
    token,
    user: {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      roles,
    },
  };
}

/**
 * Verifikasi token JWT dan kembalikan payload. Null jika token tidak valid.
 */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = verify(token, getJwtSecret());
    if (typeof decoded !== "object" || decoded === null) return null;

    const { sub, roles } = decoded as { sub?: unknown; roles?: unknown };
    if (typeof sub !== "string" || !Array.isArray(roles)) return null;
    if (!roles.every((role) => typeof role === "string")) return null;

    return { sub, roles };
  } catch {
    return null;
  }
}

/**
 * Ambil profil staf aktif berdasarkan id (untuk GET /api/auth/me).
 */
export async function getStaffProfile(id: string): Promise<LoginUser | null> {
  const staff = await prisma.staff.findUnique({ where: { id } });
  if (!staff || !staff.active) return null;

  return {
    id: staff.id,
    name: staff.name,
    email: staff.email,
    roles: staff.roles.map(String),
  };
}
