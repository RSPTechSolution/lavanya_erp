import type ExcelJS from "exceljs";

const pad = (n: number) => String(n).padStart(2, "0");

function validDay(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** A sheet date as "YYYY-MM-DD". Text is YYYY-MM-DD or day first (DD-MM-YYYY, DD/MM/YYYY), never month first. Null when not a real day. */
export function parseSheetDate(v: ExcelJS.CellValue): string | null {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : validDay(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (v && typeof v === "object" && "result" in v) return parseSheetDate((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return validDay(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return validDay(+m[3], +m[2], +m[1]);
  return null;
}

/** A sheet time as "HH:MM"; "" for a blank cell; null when not a time. Accepts Excel times, whole hours, day fractions, H:MM[:SS] and AM/PM. */
export function parseSheetTime(v: ExcelJS.CellValue): string | null {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return isNaN(v.getTime()) ? null : `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof v === "object" && "result" in v) return parseSheetTime((v as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue);
  if (typeof v === "number") {
    if (Number.isInteger(v)) return v >= 0 && v <= 23 ? `${pad(v)}:00` : null;
    if (v > 0 && v < 1) {
      const mins = Math.round(v * 24 * 60) % (24 * 60);
      return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
    }
    return null;
  }
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return "";
  if (/^\d{1,2}$/.test(s)) return parseSheetTime(Number(s));
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/.exec(s);
  if (!m) return null;
  let h = +m[1];
  const min = +m[2];
  if (min > 59 || (m[3] && +m[3] > 59)) return null;
  if (m[4]) {
    if (h < 1 || h > 12) return null;
    const pm = m[4].toUpperCase() === "PM";
    h = (h % 12) + (pm ? 12 : 0);
  } else if (h > 23) return null;
  return `${pad(h)}:${pad(min)}`;
}
