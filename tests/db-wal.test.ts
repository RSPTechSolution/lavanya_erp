import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

// In WAL mode a long write (an import, a payroll run) no longer blocks the machine's reads, and reads
// never block writes, so the machine's polls stop timing out while someone works in the app. The switch
// needs the database to itself, so it runs before the app starts.
const root = path.join(__dirname, "..");

describe("the office start-up", () => {
  it("switches the database to WAL mode", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "wal-"));
    const db = path.join(dir, "copy.db");
    copyFileSync(path.join(root, "prisma", "test.db"), db);
    const url = `file:${db.replace(/\\/g, "/")}`;
    const out = execFileSync(process.execPath, [path.join(root, "scripts/office/db-wal.mjs")], { env: { ...process.env, DATABASE_URL: url }, encoding: "utf8" });
    expect(out).toMatch(/WAL/);
    const p = new PrismaClient({ datasources: { db: { url } } });
    const rows = await p.$queryRawUnsafe<{ journal_mode: string }[]>("PRAGMA journal_mode");
    await p.$disconnect();
    rmSync(dir, { recursive: true, force: true });
    expect(rows[0].journal_mode.toLowerCase()).toBe("wal");
  });

  it("does it before the app starts, after the database updates", () => {
    const s = readFileSync(path.join(root, "scripts/office/start-server.ps1"), "utf8");
    const wal = s.indexOf("db-wal.mjs");
    expect(wal).toBeGreaterThan(s.indexOf("migrate deploy"));
    expect(wal).toBeLessThan(s.indexOf("next start"));
  });
});
