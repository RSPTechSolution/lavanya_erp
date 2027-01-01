import { describe, it, expect, vi } from "vitest";
// When the database is slow or locked, a machine request fails. The reply to it must still carry this
// PC's clock time: Next's own error page carries real UTC, and the machine would set its clock 5½ hours back.
vi.mock("@/lib/db", () => {
  const fail = () => Promise.reject(Object.assign(new Error("Socket timeout"), { code: "P1008" }));
  const table = new Proxy({}, { get: () => fail });
  return { prisma: new Proxy({}, { get: () => table }) };
});

import { GET as cdataGet, POST as cdataPost } from "@/app/iclock/cdata/route";
import { GET as getrequest } from "@/app/iclock/getrequest/route";
import { GET as ping } from "@/app/iclock/ping/route";
import { POST as registry } from "@/app/iclock/registry/route";
import { POST as devicecmd } from "@/app/iclock/devicecmd/route";
import { GET as push } from "@/app/iclock/push/route";

const wallClock = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toUTCString();
const near = (header: string | null) => Math.abs(Date.parse(header!) - Date.parse(wallClock(new Date())));
const req = (path: string, body?: string) => new Request(`http://pc/iclock/${path}`, body == null ? {} : { method: "POST", body });

describe("a machine request the database cannot answer", () => {
  const calls: [string, () => Promise<Response>][] = [
    ["handshake", () => cdataGet(req("cdata?SN=DBDOWN"))],
    ["punches", () => cdataPost(req("cdata?SN=DBDOWN&table=ATTLOG", "1\t2026-12-26 13:44:00\t0\t1"))],
    ["poll", () => getrequest(req("getrequest?SN=DBDOWN"))],
    ["ping", () => ping(req("ping?SN=DBDOWN"))],
    ["registry", () => registry(req("registry?SN=DBDOWN", ""))],
    ["command result", () => devicecmd(req("devicecmd?SN=DBDOWN", "ID=1&Return=0&CMD=DATA"))],
    ["options", () => push(req("push?SN=DBDOWN"))],
  ];

  for (const [name, call] of calls) {
    it(`gets an error reply with this PC's clock time: ${name}`, async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const r = await call();
      expect(r.status).toBe(500); // the machine keeps the punches and sends them again
      expect(await r.text()).toBe("ERROR");
      expect(near(r.headers.get("Date"))).toBeLessThan(5000);
    });
  }
});

describe("every machine route", () => {
  it("is wrapped, so a new one cannot send Next's UTC error page", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f === "route.ts") files.push(p); } };
    walk(join(process.cwd(), "src/app/iclock"));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) expect(readFileSync(f, "utf8"), f).toMatch(/machineRoute\(/);
  });
});
