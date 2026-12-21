/** Parsers for what eSSL / ZKTeco machines send in ADMS ("cloud server") push mode. No database access here. */

export type AttlogRecord = { deviceUserId: string; timestamp: string; status: string; verify: string };

/** ATTLOG body: "PIN<TAB>YYYY-MM-DD HH:MM:SS<TAB>status<TAB>verify…" per line. Malformed lines are skipped. */
export function parseAttlog(body: string): AttlogRecord[] {
  const out: AttlogRecord[] = [];
  for (const line of body.split(/\r?\n/)) {
    const [pin, ts, status, verify] = line.split("\t");
    if (!pin?.trim() || !ts || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(ts.trim())) continue;
    out.push({ deviceUserId: pin.trim(), timestamp: ts.trim(), status: (status ?? "").trim(), verify: (verify ?? "").trim() });
  }
  return out;
}

/** "Key=Value<TAB>Key=Value…" after a leading word such as "USER". */
function fields(rest: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of rest.split("\t")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

/** USER lines from an OPERLOG (or USERINFO) push: the people enrolled on the machine. Other lines are ignored. */
export function parseUsers(body: string): { pin: string; name: string }[] {
  const out: { pin: string; name: string }[] = [];
  for (const line of body.split(/\r?\n/)) {
    const m = /^USER\s+(.*)$/.exec(line);
    if (!m) continue;
    const f = fields(m[1]);
    if (f.PIN) out.push({ pin: f.PIN, name: f.Name ?? "" });
  }
  return out;
}

/** How the person was recognised, from the ATTLOG verify column (ZKTeco codes, used by eSSL). */
export function verifyLabel(code: string): string {
  const map: Record<string, string> = { "0": "Password", "1": "Finger", "2": "Card", "3": "Password", "4": "Card", "15": "Face", "25": "Palm" };
  return map[code.trim()] ?? (code.trim() ? `Code ${code.trim()}` : "");
}
