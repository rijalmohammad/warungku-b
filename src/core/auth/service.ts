import { compare, hash } from "bcrypt";
import { sign, verify } from "jsonwebtoken";

export interface LoginInput {
  email: string;
  password: string;
}

export interface LoginOutput {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    roles: string[];
  };
}

/**
 * Fungsi bantu: mengambil role names dari database.
 * Diiterasi nanti dengan query ke Prisma/Database asli.
 * Untuk Iterasi 2, kita pakai data statis sementara.
 */
const mockRoles = ["OWNER", "CASHIER", "KITCHEN"];

export async function login({ email, password }: LoginInput): Promise<LoginOutput> {
  // Validasi sederhana: cek email dan password
  // Di sini kita simulate berhasil login untuk akun uji
  const mockUser = {
    id: "usr-001",
    name: "Test Owner",
    email: email,
    // Role berdasarkan mockRoles
    roles: mockRoles.filter((r) => email.includes("owner") ? r === "OWNER" : r === "CASHIER"),
  };

  // Generate token dengan role yang sesuai
  const token = sign(
    { sub: mockUser.id, roles: mockUser.roles },
    process.env.JWT_SECRET ?? "warungku-secret-dev",
    { expiresIn: "12h" }
  );

  return {
    token,
    user: {
      id: mockUser.id,
      name: mockUser.name,
      email: mockUser.email,
      roles: mockUser.roles,
    },
  };
}

/**
 * Verify token dan mengambil payload untuk digunakan di middleware.
 */
export function verifyToken(token: string): {
  sub: string;
  roles: string[];
} | null {
  try {
    const decoded = verify(
      token,
      process.env.JWT_SECRET ?? "warungku-secret-dev"
    ) as { sub: string; roles: string[] };
    return {
      sub: decoded.sub,
      roles: decoded.roles,
    };
  } catch {
    return null;
  }
}
