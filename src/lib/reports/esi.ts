export type EsiInput = { esiIp: string | null; name: string; paidDays: number; esiWage: number; esiEmployee: number; dol: Date | null; month: string };
export type EsiRow = { "IP Number": string; "IP Name": string; "No of Days": number; "Total Monthly Wages": number; "Reason Code": string; "Last Working Day": string };

/** Rows for the ESIC monthly contribution upload. Reason code 2 = left service; 0 = zero days without reason. */
export function buildEsiRows(list: EsiInput[]): { rows: EsiRow[]; outOfCoverage: string[]; missingIp: string[] } {
  const rows: EsiRow[] = [];
  const outOfCoverage: string[] = [];
  const missingIp: string[] = [];
  for (const e of list) {
    if (e.esiWage === 0 && e.esiEmployee === 0 && e.paidDays > 0) {
      outOfCoverage.push(e.name);
      continue;
    }
    if (!e.esiIp) {
      missingIp.push(e.name);
      continue;
    }
    const leftThisMonth = e.dol && `${e.dol.getFullYear()}-${String(e.dol.getMonth() + 1).padStart(2, "0")}` === e.month;
    const days = Math.floor(e.paidDays);
    rows.push({
      "IP Number": e.esiIp,
      "IP Name": e.name,
      "No of Days": days,
      "Total Monthly Wages": e.esiWage,
      "Reason Code": leftThisMonth ? "2" : days === 0 ? "0" : "",
      "Last Working Day": leftThisMonth && e.dol ? `${String(e.dol.getDate()).padStart(2, "0")}/${String(e.dol.getMonth() + 1).padStart(2, "0")}/${e.dol.getFullYear()}` : "",
    });
  }
  return { rows, outOfCoverage, missingIp };
}
