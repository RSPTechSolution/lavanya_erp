import pdfParse, { type PdfPageData } from "pdf-parse/lib/pdf-parse.js";

export type MusterRow = {
  row: number;
  srNo: number;
  empCode: string;
  name: string;
  dw: number;
  hld: number;
  cl: number;
  el: number;
  total: number;
};

export type ParsedMusterPdf = {
  year?: number;
  month?: number;
  fromDate?: string;
  toDate?: string;
  rows: MusterRow[];
  errors: { row: number; message: string }[];
};

function renderPageWithCoords(pageData: PdfPageData): Promise<string> {
  return pageData.getTextContent().then((tc) => {
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of tc.items) {
      const s = it.str.trim();
      if (!s) continue;
      // Group items sharing roughly the same baseline (2pt tolerance).
      const y = Math.round(it.transform[5] / 2) * 2;
      const x = Math.round(it.transform[4]);
      const arr = rows.get(y) ?? [];
      arr.push({ x, s });
      rows.set(y, arr);
    }
    return [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, arr]) =>
        arr
          .sort((a, b) => a.x - b.x)
          .map((i) => i.s)
          .join("\t"),
      )
      .join("\n");
  });
}

function toIsoDate(ddmmyyyy: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ddmmyyyy.trim());
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = Number(dd), mo = Number(mm), y = Number(yyyy);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export async function parseMusterRollPdf(buf: Buffer): Promise<ParsedMusterPdf> {
  let text = "";
  try {
    const parsed = await pdfParse(buf, { pagerender: renderPageWithCoords });
    text = parsed.text ?? "";
  } catch {
    return { rows: [], errors: [{ row: 0, message: "This file is not a readable PDF." }] };
  }

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let fromDate: string | undefined;
  let toDate: string | undefined;
  for (const line of lines) {
    const m = /Muster\s+Roll\s+from\s*:\s*(\d{2}\/\d{2}\/\d{4})\s+TO\s+(\d{2}\/\d{2}\/\d{4})/i.exec(line);
    if (m) {
      fromDate = toIsoDate(m[1]) ?? undefined;
      toDate = toIsoDate(m[2]) ?? undefined;
      break;
    }
  }

  if (!fromDate || !toDate) {
    return {
      rows: [],
      errors: [{ row: 0, message: 'Could not find the "Muster Roll from : DD/MM/YYYY TO DD/MM/YYYY" period in this PDF.' }],
    };
  }
  if (fromDate.slice(0, 7) !== toDate.slice(0, 7)) {
    return {
      rows: [],
      errors: [{ row: 0, message: `The PDF spans multiple months (${fromDate} to ${toDate}). Upload one month at a time.` }],
    };
  }

  const year = Number(fromDate.slice(0, 4));
  const month = Number(fromDate.slice(5, 7));

  const hasHeader = lines.some((l) => /\bPayroll\b/i.test(l) && /\bDW\b/i.test(l) && /\bTOTAL\b/i.test(l));
  if (!hasHeader) {
    return {
      rows: [],
      errors: [{ row: 0, message: "Could not find the Muster Roll columns (Sr.No, Payroll, Employee's Name, DW, HLD, CL, EL, TOTAL)." }],
    };
  }

  const rows: MusterRow[] = [];
  const errors: { row: number; message: string }[] = [];
  const seenCodes = new Map<string, number>();

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split("\t").map((c) => c.trim()).filter(Boolean);
    if (cols.length < 7) continue;
    // Skip non-data lines (headers, company name)
    if (!/^\d+$/.test(cols[0])) continue;

    const srNo = Number(cols[0]);
    const empCode = cols[1];
    const nums = cols.slice(-5);
    const name = cols.slice(2, -5).join(" ").trim();
    if (!empCode || nums.some((n) => !/^\d+(\.\d+)?$/.test(n))) {
      errors.push({ row: srNo, message: `Row ${srNo} (${empCode || "unknown"}): could not read DW/HLD/CL/EL/TOTAL numbers.` });
      continue;
    }

    const key = empCode.toLowerCase();
    const prev = seenCodes.get(key);
    if (prev !== undefined) {
      errors.push({ row: srNo, message: `Payroll code ${empCode} appears twice in this PDF (also row ${prev}).` });
      continue;
    }
    seenCodes.set(key, srNo);

    const [dw, hld, cl, el, total] = nums.map(Number);
    rows.push({ row: srNo, srNo, empCode, name, dw, hld, cl, el, total });
  }

  if (rows.length === 0 && errors.length === 0) {
    errors.push({ row: 0, message: "No employee rows found in this PDF." });
  }

  return { year, month, fromDate, toDate, rows, errors };
}
