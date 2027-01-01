// Switch the database to WAL mode, where reads and writes no longer block each other: a long import or
// payroll run then cannot make the eSSL machine's polls time out. Run before the app starts (start-server.ps1),
// because the switch needs the database to itself. It is stored in the file, so running it again is harmless.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function envUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const file = path.join(root, ".env");
  if (!fs.existsSync(file)) return undefined;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?(.*?)"?\s*$/);
    if (m) return m[1];
  }
  return undefined;
}

const url = envUrl();
if (!url?.startsWith("file:")) {
  console.log("WAL mode skipped: DATABASE_URL is not a SQLite file.");
  process.exit(0);
}
// Prisma reads "file:./dev.db" relative to the prisma folder; an absolute path stays as it is.
const dbFile = path.resolve(root, "prisma", url.slice("file:".length));
if (!fs.existsSync(dbFile)) {
  console.log(`WAL mode skipped: no database yet at ${dbFile}.`);
  process.exit(0);
}

const prisma = new PrismaClient({ datasources: { db: { url: `file:${dbFile}` } } });
try {
  const rows = await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL");
  const mode = String(rows[0]?.journal_mode ?? "").toUpperCase();
  console.log(mode === "WAL" ? "Database is in WAL mode." : `Database could not switch to WAL mode (still ${mode}).`);
  if (mode !== "WAL") process.exitCode = 1;
} catch (e) {
  console.log(`Database could not switch to WAL mode: ${e.message.split("\n").pop()}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
