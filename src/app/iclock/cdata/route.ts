import { handshake, receiveAttlog, receiveOperlog, registerDevice } from "@/lib/essl/device";
import { logHit } from "@/lib/essl/traffic";
import { deviceReply, machineRoute } from "@/lib/essl/reply";

export const dynamic = "force-dynamic";

const MAX_ATTLOG = 20_000_000; // a machine's whole stored history on first connect can be a few MB
const MAX_OTHER = 5_000_000; // user lists; bigger pushes (photos, face templates) are acknowledged unread

const text = (body: string, status = 200) => deviceReply(body, { status });

/** Read the body as text, or drain and drop it when it is over `max` (returns null). */
async function readBody(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) {
    await drain(req);
    return null;
  }
  const t = await req.text();
  return t.length > max ? null : t;
}
async function drain(req: Request) {
  const r = req.body?.getReader();
  if (!r) return;
  for (;;) if ((await r.read()).done) break;
}

/** Handshake: the machine says hello on start-up and every few minutes, and asks how to behave. */
async function handshakeReply(req: Request) {
  const q = new URL(req.url).searchParams;
  const sn = q.get("SN");
  if (!sn) return text("ERROR: SN required", 400);
  const info = ["pushver", "language", "pushcommkey", "DeviceType"].map((k) => (q.get(k) ? `${k}=${q.get(k)}` : "")).filter(Boolean).join(" ");
  const d = await registerDevice(sn, info || undefined);
  if (!d) {
    logHit(req, "refused: too many unapproved machines");
    return text("ERROR: too many unapproved devices", 403);
  }
  const reply = await handshake(sn);
  logHit(req, reply);
  return text(reply);
}

/** Uploads. ATTLOG = punches, OPERLOG/USERINFO = user list. Anything else (photos, templates) is acknowledged and dropped. */
async function upload(req: Request) {
  const q = new URL(req.url).searchParams;
  const sn = q.get("SN");
  if (!sn) return text("ERROR: SN required", 400);
  const table = (q.get("table") ?? "").toUpperCase();
  const stamp = q.get("Stamp") ?? q.get("OpStamp");
  if (!(await registerDevice(sn))) {
    await drain(req);
    logHit(req, "refused: too many unapproved machines", 0, table);
    return text("ERROR: too many unapproved devices", 403);
  }
  if (table === "ATTLOG") {
    const body = await readBody(req, MAX_ATTLOG);
    if (body == null) {
      logHit(req, "refused: too large", 0, table);
      return text("ERROR: too large", 413);
    }
    const r = await receiveAttlog(sn, body, stamp);
    const reply = `OK: ${r.received}`;
    logHit(req, `${reply} · ${r.stored} new punches${r.unmapped.length ? ` · unknown IDs ${r.unmapped.slice(0, 5).join(", ")}` : ""}`, r.received, table);
    return text(reply);
  }
  if (table === "OPERLOG" || table === "USERINFO" || table === "USER") {
    const body = await readBody(req, MAX_OTHER);
    const n = body == null ? 0 : await receiveOperlog(sn, body, table === "OPERLOG" ? stamp : null);
    logHit(req, `OK: ${n}`, n, table);
    return text(`OK: ${n}`);
  }
  await drain(req);
  logHit(req, "OK (not used)", 0, table);
  return text("OK");
}

export const GET = machineRoute(handshakeReply);
export const POST = machineRoute(upload);
