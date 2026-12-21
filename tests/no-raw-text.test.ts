import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Words that may stay as they are in every language: the brand, abbreviations and the day codes.
const ALLOWED = [
  "lavanya", "INTERNATIONAL", "PF", "ESI", "UAN", "OT", "IFSC", "PAN", "LWF", "eSSL", "ECR", "EPS", "EN", "IP", "PDF", "Excel",
  "DA", "HRA", "EMI", "ID", "OK", "P", "A", "HD", "L", "WO", "H", "MP", "EPF", "EPFO", "ESIC", "HTTPS", "Proxy",
  // the built-in shift's name, stored in the database
  "General",
];
const ALLOWED_RE = new RegExp(`\\b(${ALLOWED.join("|")})\\b`, "g");
const looksEnglish = (s: string) => /[A-Za-z]{3,}/.test(s.replace(ALLOWED_RE, ""));

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

/** Removes {…} expressions (innermost first) from a piece of JSX text. */
function stripExpr(s: string): { text: string; exprs: string[] } {
  const exprs: string[] = [];
  let prev = "";
  while (prev !== s) {
    prev = s;
    s = s.replace(/\{[^{}]*\}/g, (m) => (exprs.push(m), " "));
  }
  return { text: s, exprs };
}

function findRaw(src: string): string[] {
  const found: string[] = [];
  // JSX text: between a tag's ">" (not "=>") and the next "<".
  for (const m of src.matchAll(/(?<![=-])>([^<>]+)<(?!\{)/g)) {
    const { text, exprs } = stripExpr(m[1]);
    if (/[;=]\s*$|^\s*\)/.test(m[1]) || /\b(const|return|function|await)\b/.test(m[1])) continue; // code, not JSX text
    // A fragment with a lone brace is part of an expression around a tag: only its string literals count.
    // A lone brace, or a ternary / logical operator, means this "text" is code between two tags.
    const partial = /[{}]|\?\s|^\s*:\s|\|\||&&/.test(text);
    if (!partial && looksEnglish(text)) found.push(text.trim().replace(/\s+/g, " "));
    // String literals shown as text inside {…}: "Signing in…", cond ? "Locked" : "Open"
    for (const e of partial ? [m[1]] : exprs) {
      for (const s of e.matchAll(/"([^"\n]*)"/g)) {
        const v = s[1];
        if ((/^[A-Z][a-z]/.test(v) || /[a-z]{3,} [a-z]/i.test(v)) && looksEnglish(v)) found.push(v);
      }
    }
  }
  for (const m of src.matchAll(/\b(placeholder|title|aria-label|label)="([^"]*)"/g)) {
    if (looksEnglish(m[2])) found.push(`${m[1]}="${m[2]}"`);
  }
  return found;
}

describe("translated screens", () => {
  it("no screen has untranslated English text", () => {
    const root = process.cwd();
    const report: string[] = [];
    for (const f of [...files(path.join(root, "src/app")), ...files(path.join(root, "src/components"))]) {
      for (const text of findRaw(fs.readFileSync(f, "utf8"))) report.push(`${path.relative(root, f)}: ${text}`);
    }
    expect(report).toEqual([]);
  });
});
