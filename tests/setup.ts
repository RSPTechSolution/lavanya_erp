import { prisma } from "@/lib/db";

// Users referenced by ADMIN / HR in tests/helpers.ts (audit rows need a real user).
await prisma.user.upsert({ where: { id: 1 }, update: {}, create: { id: 1, name: "Admin", username: "t-admin", passwordHash: "x", role: "ADMIN" } });
await prisma.user.upsert({ where: { id: 2 }, update: {}, create: { id: 2, name: "HR", username: "t-hr", passwordHash: "x", role: "HR" } });

// The leave types the migration seeds (tests build the schema with db push, which runs no migration SQL).
for (const [sort, code, nameEn, quota] of [[1, "CL", "Casual Leave", 7], [2, "SL", "Sick Leave", 6], [3, "EL", "Earned Leave", 0]] as const) {
  await prisma.leaveType.upsert({ where: { code }, update: {}, create: { code, nameEn, quota, sort } });
}
