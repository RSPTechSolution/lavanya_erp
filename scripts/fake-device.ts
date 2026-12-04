/**
 * A pretend eSSL face/finger machine for testing without the real one. It talks to the app exactly the way
 * a machine in ADMS ("cloud server") mode does: handshake, polling for commands, pushing punches.
 *
 *   npm run device:fake                       interactive; type "help"
 *   npm run device:fake -- --server http://192.168.1.20:3000 --sn TEST0001
 *   npm run device:fake -- --punch 1012:face,1015:finger --for 30     punch, then stay online 30 s and exit
 *
 * Options: --server (default http://localhost:3000)  --sn (default FAKE0001)
 *          --users 1012,1015 (IDs enrolled on the pretend machine; default: none until the app sends some)
 *          --backlog  also upload yesterday's punches for its users on start, like a machine with old records
 */
import readline from "node:readline";

const arg = (name: string, def = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : process.argv.includes(`--${name}`) ? "yes" : def;
};
const server = arg("server", "http://localhost:3000").replace(/\/$/, "");
const sn = arg("sn", "FAKE0001");
const VERIFY = { finger: "1", face: "15" } as const;

const users = new Map<string, string>(arg("users").split(",").filter(Boolean).map((p) => [p.trim(), ""]));
const logs: { pin: string; ts: string; verify: string }[] = [];
const p2 = (n: number) => String(n).padStart(2, "0");
const stamp = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
const say = (s: string) => console.log(`[${stamp(new Date()).slice(11)}] ${s}`);

async function call(method: "GET" | "POST", path: string, body?: string) {
  const res = await fetch(`${server}${path}${path.includes("?") ? "&" : "?"}SN=${sn}`, { method, body, headers: body ? { "Content-Type": "text/plain" } : undefined });
  return { status: res.status, text: await res.text() };
}
const attlogLine = (l: { pin: string; ts: string; verify: string }) => `${l.pin}\t${l.ts}\t0\t${l.verify}\t0\t0\t0\t0\t0\t0`;

async function pushAttlog(lines: typeof logs) {
  if (!lines.length) return;
  const r = await call("POST", `/iclock/cdata?table=ATTLOG&Stamp=${Date.now() % 1e9}`, lines.map(attlogLine).join("\n") + "\n");
  say(`sent ${lines.length} punch${lines.length === 1 ? "" : "es"} → ${r.status} ${r.text.trim()}`);
}

async function punch(pin: string, how: "face" | "finger" = "face") {
  if (!users.has(pin)) users.set(pin, "");
  const l = { pin, ts: stamp(new Date()), verify: VERIFY[how] };
  logs.push(l);
  say(`${how} punch for user ${pin}${users.get(pin) ? ` (${users.get(pin)})` : ""}`);
  await pushAttlog([l]);
}

async function runCommand(id: string, cmd: string) {
  let ret = 0;
  if (cmd.startsWith("DATA QUERY ATTLOG")) {
    const from = /StartTime=([\d-]+ [\d:]+)/.exec(cmd)?.[1] ?? "0000";
    const to = /EndTime=([\d-]+ [\d:]+)/.exec(cmd)?.[1] ?? "9999";
    const range = logs.filter((l) => l.ts >= from && l.ts <= to);
    say(`app asked for punches ${from} → ${to}: sending ${range.length}`);
    await pushAttlog(range);
  } else if (cmd.startsWith("DATA QUERY USERINFO")) {
    say(`app asked for the user list: sending ${users.size}`);
    await call("POST", "/iclock/cdata?table=OPERLOG&OpStamp=1", [...users].map(([pin, name]) => `USER PIN=${pin}\tName=${name}\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=0000000100000000\tVerify=0`).join("\n") + "\n");
  } else if (cmd.startsWith("DATA UPDATE USERINFO")) {
    const pin = /PIN=([^\t]+)/.exec(cmd)?.[1];
    const name = /Name=([^\t]*)/.exec(cmd)?.[1] ?? "";
    if (pin) { users.set(pin, name); say(`app added user ${pin} ${name}`); } else ret = -1;
  } else {
    say(`app sent a command this pretend machine does not do: ${cmd}`);
    ret = -1002;
  }
  await call("POST", "/iclock/devicecmd", `ID=${id}&Return=${ret}&CMD=DATA\n`);
}

async function poll() {
  try {
    const r = await call("GET", "/iclock/getrequest");
    for (const line of r.text.split("\n")) {
      const m = /^C:(\d+):(.*)$/.exec(line.trim());
      if (m) await runCommand(m[1], m[2]);
    }
  } catch (e) {
    say(`cannot reach ${server}: ${(e as Error).message}`);
  }
}

async function main() {
  say(`pretend machine ${sn} → ${server}`);
  const h = await call("GET", "/iclock/cdata?options=all&pushver=2.4.1&language=69").catch((e) => ({ status: 0, text: String(e.message) }));
  if (h.status !== 200) {
    say(`handshake failed (${h.status}): ${h.text.trim()}. Is the app running at ${server}?`);
    process.exit(1);
  }
  say(`handshake OK: ${h.text.split("\n").filter((l) => /Stamp|Realtime|TimeZone/.test(l)).join(" ")}`);
  if (arg("backlog")) {
    const y = new Date(); y.setDate(y.getDate() - 1);
    for (const pin of users.keys()) {
      for (const [hh, mm] of [[9, 2], [17, 34]]) { y.setHours(hh, mm + Number(pin) % 9, 0); logs.push({ pin, ts: stamp(y), verify: VERIFY.face }); }
    }
    say(`uploading ${logs.length} old punches (yesterday)`);
    await pushAttlog(logs);
  }
  await poll();
  setInterval(poll, 5000);

  const scripted = arg("punch");
  if (scripted) {
    for (const item of scripted.split(",")) {
      const [pin, how] = item.split(":");
      await punch(pin.trim(), how === "finger" ? "finger" : "face");
    }
  }
  const secs = Number(arg("for"));
  if (secs) { setTimeout(() => { say("done"); process.exit(0); }, secs * 1000); return; }

  console.log('\nType: "p 1012" (face punch), "f 1012" (finger punch), "users", "help", "q"\n');
  const rl = readline.createInterface({ input: process.stdin });
  rl.on("line", async (line) => {
    const [c, pin] = line.trim().split(/\s+/);
    if (c === "p" && pin) await punch(pin, "face");
    else if (c === "f" && pin) await punch(pin, "finger");
    else if (c === "users") say(users.size ? [...users].map(([p, n]) => `${p} ${n}`).join(", ") : "no users yet");
    else if (c === "q") process.exit(0);
    else console.log('p <id> = face punch · f <id> = finger punch · users = list users · q = quit');
  });
}

main();
