import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var __warungkuPrisma: PrismaClient | undefined;
}

export const prisma = global.__warungkuPrisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  global.__warungkuPrisma = prisma;
}
