// Safe copy of the live database, taken even while the app is running (SQLite "VACUUM INTO").
//   node scripts/office/backup.mjs              -> backups/lavanya-2026-12-19_1400.db, and old ones pruned
//   node scripts/office/backup.mjs startup      -> backups/lavanya-2026-12-19_0912-startup.db
//   node scripts/office/backup.mjs --to <file>  -> one copy to that exact file, nothing pruned
// Copies older than KEEP_DAYS are deleted from backups/. If BACKUP_COPY_TO is set in .env,
// every backup is also copied into that folder (for example a Google Drive or USB folder).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const KEEP_DAYS = 60;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function readEnv() {
  const file = path.join(root, ".env");
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*"?(.*?)"?\s*$/);
    if (m) env[m[1]] = m[2];
  }
  return env;
}

const env = readEnv();
const url = process.env.DATABASE_URL ?? env.DATABASE_URL;
if (!url?.startsWith("file:")) {
  console.log("Backup skipped: DATABASE_URL is not a SQLite file.");
  process.exit(0);
}
// Prisma reads "file:./dev.db" relative to the prisma folder.
const dbFile = path.resolve(root, "prisma", url.slice("file:".length));
if (!fs.existsSync(dbFile)) {
  console.log(`Backup skipped: no database yet at ${dbFile}.`);
  process.exit(0);
}

const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
const args = process.argv.slice(2);
const toIdx = args.indexOf("--to");
const label = toIdx === -1 ? args[0] : undefined;
const backupDir = path.join(root, "backups");
const target = toIdx !== -1 ? path.resolve(args[toIdx + 1]) : path.join(backupDir, `lavanya-${stamp}${label ? `-${label}` : ""}.db`);

fs.mkdirSync(path.dirname(target), { recursive: true });
if (fs.existsSync(target)) fs.rmSync(target);

const prisma = new PrismaClient({ datasources: { db: { url: `file:${dbFile}` } } });
try {
  await prisma.$executeRawUnsafe(`VACUUM INTO '${target.replace(/\\/g, "/").replace(/'/g, "''")}'`);
} finally {
  await prisma.$disconnect();
}
const mb = (fs.statSync(target).size / 1024 / 1024).toFixed(1);
console.log(`Backup saved: ${target} (${mb} MB)`);

if (toIdx === -1) {
  const cutoff = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  for (const f of fs.readdirSync(backupDir)) {
    const p = path.join(backupDir, f);
    if (/^lavanya-.*\.db$/.test(f) && fs.statSync(p).mtimeMs < cutoff) {
      fs.rmSync(p);
      console.log(`Old backup removed: ${f}`);
    }
  }
  const copyTo = process.env.BACKUP_COPY_TO ?? env.BACKUP_COPY_TO;
  if (copyTo) {
    try {
      fs.mkdirSync(copyTo, { recursive: true });
      fs.copyFileSync(target, path.join(copyTo, path.basename(target)));
      console.log(`Also copied to ${copyTo}`);
    } catch (e) {
      console.log(`Could not copy to ${copyTo}: ${e.message}`);
      process.exitCode = 1;
    }
  }
}
