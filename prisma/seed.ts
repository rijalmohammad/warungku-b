import { PrismaClient, Role } from "@prisma/client";
import { hash } from "bcrypt";

const prisma = new PrismaClient();

interface SeedStaff {
  name: string;
  email: string;
  password: string;
  roles: Role[];
}

// Akun uji default. Ganti password di produksi.
const seedStaff: SeedStaff[] = [
  {
    name: "Budi Owner",
    email: "owner@warungku.id",
    password: "owner123",
    roles: [Role.OWNER],
  },
  {
    name: "Sari Kasir",
    email: "cashier@warungku.id",
    password: "cashier123",
    roles: [Role.CASHIER],
  },
  {
    name: "Dapur WarungKu",
    email: "kitchen@warungku.id",
    password: "kitchen123",
    roles: [Role.KITCHEN],
  },
];

const seedMenu = [
  { name: "Nasi Goreng Spesial", price: 25000, description: "Nasi goreng dengan telur dan ayam" },
  { name: "Es Teh Manis", price: 5000, description: "Teh manis dingin" },
  { name: "Ayam Geprek", price: 20000, description: "Ayam goreng geprek sambal" },
  { name: "Mie Goreng", price: 18000, description: "Mie goreng sayur" },
];

async function main(): Promise<void> {
  const outletCount = await prisma.outlet.count();
  if (outletCount === 0) {
    await prisma.outlet.create({
      data: {
        name: "Warung Bu Rina",
        address: "Jl. Pasar Baru No. 8, Bandung",
      },
    });
  }

  for (const staff of seedStaff) {
    const passwordHash = await hash(staff.password, 10);
    await prisma.staff.upsert({
      where: { email: staff.email },
      update: { name: staff.name, roles: staff.roles, active: true },
      create: {
        name: staff.name,
        email: staff.email,
        passwordHash,
        roles: staff.roles,
      },
    });
  }

  const menuCount = await prisma.menuItem.count();
  if (menuCount === 0) {
    for (const item of seedMenu) {
      await prisma.menuItem.create({ data: item });
    }
  }

  console.log("[seed] Selesai: outlet, staf, dan menu awal siap digunakan.");
}

main()
  .catch((error) => {
    console.error("[seed] Gagal:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
