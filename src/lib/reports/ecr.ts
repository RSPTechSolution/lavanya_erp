export type EcrRow = { uan: string | null; name: string; gross: number; pfWage: number; epsWage: number; edliWage: number; pfEmployee: number; eps: number; pfEmployerEpf: number; ncpDays: number; refund: number };

/** EPFO ECR 2.0 text: 11 fields joined by #~#, one member per line. Members without a UAN are listed, not written. */
export function buildEcrLines(rows: EcrRow[]): { text: string; missingUan: string[] } {
  const missingUan: string[] = [];
  const lines: string[] = [];
  for (const r of rows) {
    if (!r.uan) {
      missingUan.push(r.name);
      continue;
    }
    const name = r.name.replace(/#~#/g, " ").trim();
    lines.push([r.uan, name, r.gross, r.pfWage, r.epsWage, r.edliWage, r.pfEmployee, r.eps, r.pfEmployerEpf, Math.round(r.ncpDays), r.refund].join("#~#"));
  }
  return { text: lines.join("\n"), missingUan };
}
