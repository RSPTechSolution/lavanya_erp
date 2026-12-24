import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createFileLog, installFileLog } from "@/lib/appLog";

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "applog-")); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

const at = new Date(2026, 11, 24, 16, 2, 5);

describe("app log file", () => {
  it("writes one line per message with the local time and the level", () => {
    const file = path.join(dir, "app.log");
    const log = createFileLog({ file, now: () => at });
    log.write("error", ["Login failed for", "hr", { digest: "4159337996" }]);
    log.write("info", ["Ready on port", 8081]);
    const lines = fs.readFileSync(file, "utf8").trimEnd().split(/\r?\n/);
    expect(lines[0]).toBe("2026-12-24 16:02:05 ERROR Login failed for hr { digest: '4159337996' }");
    expect(lines[1]).toBe("2026-12-24 16:02:05 INFO  Ready on port 8081");
  });

  it("keeps the stack of an error, so the failing line can be found", () => {
    const file = path.join(dir, "app.log");
    const log = createFileLog({ file, now: () => at });
    log.write("error", [new Error("no such column: sourceLoanId")]);
    const text = fs.readFileSync(file, "utf8");
    expect(text).toContain("ERROR Error: no such column: sourceLoanId");
    expect(text).toMatch(/\n\s+at /);
  });

  it("starts a new file when the log is full and keeps only the newest old files", () => {
    const file = path.join(dir, "app.log");
    const log = createFileLog({ file, maxBytes: 200, keep: 2, now: () => at });
    for (let i = 1; i <= 20; i++) log.write("info", [`message ${String(i).padStart(2, "0")} `.padEnd(60, ".")]);
    const names = fs.readdirSync(dir).sort();
    expect(names).toEqual(["app.1.log", "app.2.log", "app.log"]);
    for (const n of names) expect(fs.statSync(path.join(dir, n)).size).toBeLessThanOrEqual(200);
    expect(fs.readFileSync(file, "utf8")).toContain("message 20");
    expect(fs.readFileSync(path.join(dir, "app.1.log"), "utf8")).not.toContain("message 20");
    const all = names.map((n) => fs.readFileSync(path.join(dir, n), "utf8")).join("");
    expect(all).not.toContain("message 01");
  });

  it("goes on after a restart without overfilling the existing file", () => {
    const file = path.join(dir, "app.log");
    fs.writeFileSync(file, "x".repeat(190) + "\n");
    createFileLog({ file, maxBytes: 200, keep: 2, now: () => at }).write("info", ["after restart"]);
    expect(fs.readFileSync(file, "utf8")).toContain("after restart");
    expect(fs.readFileSync(path.join(dir, "app.1.log"), "utf8")).toContain("x".repeat(190));
  });

  it("drops the colour codes that look like junk in Notepad", () => {
    const file = path.join(dir, "app.log");
    createFileLog({ file, now: () => at }).write("error", ["\u001b[31m\u001b[1mError\u001b[22m: boom\u001b[39m"]);
    expect(fs.readFileSync(file, "utf8")).toBe("2026-12-24 16:02:05 ERROR Error: boom\n");
  });

  it("marks each start of the app with a line of its own", () => {
    const file = path.join(dir, "app.log");
    const fake = { log: () => {}, info: () => {}, warn: () => {}, error: () => {} };
    installFileLog({ file, now: () => at }, fake as unknown as Console);
    expect(fs.readFileSync(file, "utf8")).toBe("\n2026-12-24 16:02:05 ===== App started =====\n");
  });

  it("never throws when the file cannot be written", () => {
    const log = createFileLog({ file: path.join(dir, "no-such-folder", "app.log"), now: () => at });
    expect(() => log.write("error", ["lost"])).not.toThrow();
  });

  it("copies console messages into the file and still prints them", () => {
    const file = path.join(dir, "app.log");
    const printed: unknown[][] = [];
    const fake = { log: (...a: unknown[]) => printed.push(a), info: (...a: unknown[]) => printed.push(a), warn: (...a: unknown[]) => printed.push(a), error: (...a: unknown[]) => printed.push(a) };
    installFileLog({ file, now: () => at }, fake as unknown as Console);
    fake.error("boom", 1);
    fake.warn("careful");
    fake.log("hello");
    expect(printed).toEqual([["boom", 1], ["careful"], ["hello"]]);
    expect(fs.readFileSync(file, "utf8")).toBe(
      "\n2026-12-24 16:02:05 ===== App started =====\n" +
      "2026-12-24 16:02:05 ERROR boom 1\n2026-12-24 16:02:05 WARN  careful\n2026-12-24 16:02:05 INFO  hello\n",
    );
  });

  it("is installed only once, so a second call does not write every line twice", () => {
    const file = path.join(dir, "app.log");
    const fake = { log: (...a: unknown[]) => void a, info: (...a: unknown[]) => void a, warn: (...a: unknown[]) => void a, error: (...a: unknown[]) => void a };
    installFileLog({ file, now: () => at }, fake as unknown as Console);
    installFileLog({ file, now: () => at }, fake as unknown as Console);
    fake.error("once");
    expect(fs.readFileSync(file, "utf8").match(/once/g)).toHaveLength(1);
  });
});
