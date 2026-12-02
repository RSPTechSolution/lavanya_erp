import { prisma } from "@/lib/db";

// Users referenced by ADMIN / HR in tests/helpers.ts (audit rows need a real user).
await prisma.user.upsert({ where: { id: 1 }, update: {}, create: { id: 1, name: "Admin", username: "t-admin", passwordHash: "x", role: "ADMIN" } });
await prisma.user.upsert({ where: { id: 2 }, update: {}, create: { id: 2, name: "HR", username: "t-hr", passwordHash: "x", role: "HR" } });
