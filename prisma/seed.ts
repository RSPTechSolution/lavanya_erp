import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEFAULT_SETTINGS } from "../src/lib/settings";

const prisma = new PrismaClient();

async function main() {
  await prisma.user.upsert({
    where: { username: "admin" },
    update: {},
    create: { name: "Admin", username: "admin", passwordHash: await bcrypt.hash("admin123", 10), role: "ADMIN", mustChangePassword: true },
  });
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.setting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
  await prisma.shift.upsert({
    where: { name: "General" },
    update: {},
    create: { name: "General", start: "09:00", end: "17:00", fullDayHours: 8, halfDayHours: 4, graceMinutes: 15, otAllowed: false, otAfterHours: 8 },
  });
  console.log("Seeded: admin/admin123 (must change on first login), settings, General shift.");
}

main().finally(() => prisma.$disconnect());
