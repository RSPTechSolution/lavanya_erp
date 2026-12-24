import fs from "node:fs";
import path from "node:path";
import { format, stripVTControlCharacters } from "node:util";

/**
 * The app's own log file: every console message, with the local time and level, in one file that
 * anyone can open in Notepad. When it is full it becomes app.1.log (app.1 becomes app.2, and so on)
 * and only the newest `keep` old files stay.
 */
export type FileLogOptions = { file: string; maxBytes?: number; keep?: number; now?: () => Date };
export type Level = "info" | "warn" | "error";

const LABEL: Record<Level, string> = { info: "INFO ", warn: "WARN ", error: "ERROR" };
const p2 = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date) =>
  `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;

export function createFileLog({ file, maxBytes = 5 * 1024 * 1024, keep = 5, now = () => new Date() }: FileLogOptions) {
  const ext = path.extname(file);
  const base = file.slice(0, file.length - ext.length);
  const old = (i: number) => `${base}.${i}${ext}`;
  let size = -1; // read from disk on the first write, so a restart carries on from the existing file

  function rotate() {
    fs.rmSync(old(keep), { force: true });
    for (let i = keep - 1; i >= 1; i--) if (fs.existsSync(old(i))) fs.renameSync(old(i), old(i + 1));
    fs.renameSync(file, old(1));
    size = 0;
  }

  function append(line: string) {
    // A log that cannot be written must never stop the app.
    try {
      const bytes = Buffer.byteLength(line);
      if (size < 0) size = fs.existsSync(file) ? fs.statSync(file).size : 0;
      if (size > 0 && size + bytes > maxBytes) rotate();
      fs.appendFileSync(file, line);
      size += bytes;
    } catch {
      size = -1;
    }
  }

  return {
    // Colour codes from Next.js look like junk in Notepad, so they are dropped.
    write: (level: Level, args: unknown[]) => append(`${stamp(now())} ${LABEL[level]} ${stripVTControlCharacters(format(...args))}\n`),
    /** A line of its own, with a blank line before it, to mark where something new begins. */
    mark: (text: string) => append(`\n${stamp(now())} ===== ${text} =====\n`),
  };
}

const INSTALLED = Symbol.for("lavanya.appLog");

/** Copy console.log/info/warn/error into the file; the console still prints as before. */
export function installFileLog(options: FileLogOptions, target: Console = console) {
  const marked = target as Console & { [INSTALLED]?: boolean };
  if (marked[INSTALLED]) return;
  marked[INSTALLED] = true;
  const log = createFileLog(options);
  log.mark("App started");
  const levels: [keyof Console & ("log" | "info" | "warn" | "error"), Level][] = [["log", "info"], ["info", "info"], ["warn", "warn"], ["error", "error"]];
  for (const [method, level] of levels) {
    const original = target[method].bind(target);
    target[method] = (...args: unknown[]) => {
      original(...args);
      log.write(level, args);
    };
  }
}
