/** The last few requests from machines, kept in memory for the devices page. Lost on restart; that is fine. */
export type Hit = { at: string; method: string; path: string; serial: string; table: string; lines: number; reply: string };

const KEY = Symbol.for("lavanya.essl.traffic");
const g = globalThis as unknown as Record<symbol, Hit[]>;

export function logHit(req: Request, reply: string, lines = 0, table = "") {
  const url = new URL(req.url);
  const list = (g[KEY] ??= []);
  list.unshift({ at: new Date().toISOString(), method: req.method, path: url.pathname, serial: url.searchParams.get("SN") ?? "", table, lines, reply: reply.split("\n")[0].slice(0, 60) });
  if (list.length > 40) list.length = 40;
}

export function recentHits(): Hit[] {
  return g[KEY] ?? [];
}
