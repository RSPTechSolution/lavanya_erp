"use client";
import { useEffect, useRef, useState } from "react";
import type { DayPoint } from "@/lib/dashboard";
import type { GateFeed as Feed } from "@/lib/gate";
import { useT } from "@/i18n/client";
import { MESSAGES, viaIn, type MsgKey } from "@/i18n";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (p: number) => 1 - Math.pow(1 - p, 4);

/** A number that counts up from zero on first paint. */
export function CountUp({ to, format = "plain" }: { to: number; format?: "plain" | "inr" }) {
  const [v, setV] = useState(to);
  useEffect(() => {
    if (reduced() || to === 0) return setV(to);
    let raf = 0;
    const t0 = performance.now();
    const f = (t: number) => {
      const p = Math.min(1, (t - t0) / 1400);
      setV(Math.round(to * ease(p)));
      if (p < 1) raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{format === "inr" ? "₹" + new Intl.NumberFormat("en-IN").format(v) : v}</>;
}

/** Sparks drifting up through the hero, like a forge. Off when motion is reduced or the tab is hidden. */
export function Embers() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || reduced()) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    let W = 0, H = 0, raf = 0;
    const size = () => { W = cv.width = cv.offsetWidth * dpr; H = cv.height = cv.offsetHeight * dpr; };
    size();
    window.addEventListener("resize", size);
    type P = { x: number; y: number; r: number; vy: number; vx: number; life: number; max: number; hue: string };
    const spawn = (): P => ({ x: W * (0.4 + Math.random() * 0.6), y: H + 10, r: (0.8 + Math.random() * 1.8) * dpr, vy: (0.25 + Math.random() * 0.6) * dpr, vx: (Math.random() - 0.5) * 0.3, life: 0, max: 220 + Math.random() * 200, hue: Math.random() < 0.7 ? "255,122,46" : "245,177,74" });
    const ps: P[] = Array.from({ length: 26 }, () => { const p = spawn(); p.y = Math.random() * H; p.life = Math.random() * p.max; return p; });
    const tick = () => {
      ctx.clearRect(0, 0, W, H);
      ps.forEach((p, i) => {
        p.life++; p.y -= p.vy; p.x += p.vx + Math.sin((p.life + i * 20) / 30) * 0.25;
        const a = Math.sin(Math.min(1, p.life / p.max) * Math.PI) * 0.8;
        ctx.beginPath(); ctx.fillStyle = `rgba(${p.hue},${a})`; ctx.shadowColor = `rgba(${p.hue},${a})`; ctx.shadowBlur = 12;
        ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
        if (p.life > p.max || p.y < -10) ps[i] = spawn();
      });
      raf = requestAnimationFrame(tick);
    };
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(tick); };
    document.addEventListener("visibilitychange", vis);
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); document.removeEventListener("visibilitychange", vis); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" />;
}

/** Hook: false on the server and first paint, true right after, so CSS transitions run from the empty state. */
function useArmed() {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 60); return () => clearTimeout(t); }, []);
  return on;
}

/** Ring of today's headcount: leaf for in, orange for missed punches. */
export function Gauge({ inCount, missed, total }: { inCount: number; missed: number; total: number }) {
  const on = useArmed();
  const { t: tr } = useT();
  const C = 2 * Math.PI * 82;
  const t = total || 1;
  const leaf = C * (inCount / t), orange = C * (missed / t);
  const gap = inCount && missed ? 6 : 0;
  return (
    <div className="gauge" role="img" aria-label={tr("dash.gaugeLabel", { inToday: inCount + missed, total, missed })}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs><linearGradient id="gLeaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5f7d5a" /><stop offset="1" stopColor="#8fd14f" /></linearGradient></defs>
        <circle className="trk" cx="100" cy="100" r="82" />
        {inCount > 0 && <circle className="g1" cx="100" cy="100" r="82" style={{ strokeDasharray: C, strokeDashoffset: on ? C - Math.max(0, leaf - gap) : C }} />}
        {missed > 0 && <circle className="g2" cx="100" cy="100" r="82" style={{ strokeDasharray: C, strokeDashoffset: on ? C - Math.max(2, orange - gap) : C, transform: `rotate(${(inCount / t) * 360}deg)`, transformOrigin: "100px 100px" }} />}
      </svg>
      <div className="mid"><b className="n"><CountUp to={inCount + missed} /></b><span>{tr("dash.inTodayOf", { total })}</span></div>
      <div className="lg"><span><i style={{ background: "var(--leaf)" }} />{tr("dash.in")}</span><span><i style={{ background: "var(--or)" }} />{tr("dash.missed")}</span></div>
    </div>
  );
}

/** Countdown ring for the PF/ESI filing. */
export function DueRing({ daysLeft, fill }: { daysLeft: number; fill: number }) {
  const on = useArmed();
  const C = 2 * Math.PI * 40;
  return (
    <div className="k">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="40" stroke="#ffffff0d" />
        <circle className="ring" cx="50" cy="50" r="40" stroke={daysLeft <= 3 ? "#ff8494" : "#ff7a2e"} style={{ strokeDasharray: C, strokeDashoffset: on ? C * (1 - fill) : C }} />
      </svg>
      <b className="n">{daysLeft}</b>
    </div>
  );
}

type Mode = "present" | "late" | "ot";
const MODES: { key: Mode; label: MsgKey; color: string }[] = [
  { key: "present", label: "dash.modePresent", color: "#8fd14f" },
  { key: "late", label: "dash.modeLate", color: "#f5b14a" },
  { key: "ot", label: "dash.modeOt", color: "#ff7a2e" },
];

/** Smooth area chart of each day of the payroll month, with a hover readout. */
export function MonthChart({ points, headcount, monthLabel, monthShort }: { points: DayPoint[]; headcount: number; monthLabel: string; monthShort: string }) {
  const { t: tr } = useT();
  const [mode, setMode] = useState<Mode>("present");
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const W = 640, H = 230, pl = 34, pb = 22, pt = 10;
  const cfg = MODES.find((m) => m.key === mode)!;
  const val = (p: DayPoint) => (mode === "present" ? p.present : mode === "late" ? p.late : Math.round(p.otMinutes / 6) / 10);
  const work = points.filter((p) => !p.off && (p.present > 0 || p.late > 0 || p.otMinutes > 0));
  const vals = work.map(val);
  const maxV = mode === "present" ? Math.max(headcount, ...vals, 1) : Math.max(...vals, 1) * 1.15;
  const minV = mode === "present" && vals.length ? Math.max(0, Math.floor((Math.min(...vals) * 0.85) / 5) * 5) : 0;
  const n = points.length;
  const x = (i: number) => pl + (n > 1 ? (i / (n - 1)) * (W - pl - 8) : 0);
  const y = (v: number) => pt + (1 - (v - minV) / (maxV - minV || 1)) * (H - pt - pb);
  const idx = new Map(points.map((p, i) => [p.date, i]));
  const pts = work.map((p) => [x(idx.get(p.date)!), y(val(p)), p] as const);
  let d = "";
  pts.forEach(([px, py], i) => {
    if (i === 0) { d = `M${px} ${py}`; return; }
    const [x0, y0] = pts[i - 1]; const cx = (x0 + px) / 2;
    d += ` C${cx} ${y0} ${cx} ${py} ${px} ${py}`;
  });
  const ticks = [minV, (minV + maxV) / 2, maxV].map((v) => (mode === "ot" ? Math.round(v * 10) / 10 : Math.round(v)));
  const fmt = (p: DayPoint) => {
    const day = Number(p.date.slice(8));
    if (mode === "present") return [tr("dash.presentOf", { n: p.present, total: headcount }), `${day} ${monthLabel} · ${Math.round((p.present / (headcount || 1)) * 100)}%`];
    if (mode === "late") return [tr("dash.cameLate", { n: p.late }), `${day} ${monthLabel}`];
    return [tr("dash.otAmount", { time: `${Math.floor(p.otMinutes / 60)}h ${String(p.otMinutes % 60).padStart(2, "0")}m` }), `${day} ${monthLabel}`];
  };
  const onMove = (e: React.PointerEvent) => {
    if (!box.current || !pts.length) return;
    const r = box.current.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    pts.forEach(([px], i) => { if (Math.abs(px - mx) < Math.abs(pts[best][0] - mx)) best = i; });
    setHover(best);
  };
  const h = hover != null ? pts[hover] : null;
  return (
    <>
      <h3>{tr("dash.attendanceOf", { month: monthLabel })} <span>{mode === "present" ? tr("dash.presentEach") : mode === "late" ? tr("dash.lateEach") : tr("dash.otEach")}</span>
        <div className="seg" role="group" aria-label={tr("dash.chartMeasure")}>{MODES.map((m) => <button key={m.key} type="button" className={mode === m.key ? "on" : ""} aria-pressed={mode === m.key} onClick={() => setMode(m.key)}>{tr(m.label)}</button>)}</div>
      </h3>
      <div className="area" ref={box} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        {pts.length === 0 ? <div className="empty"><b>{tr("dash.noAttendance")}</b>{tr("dash.willChart", { month: monthLabel })}</div> : (
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label={tr("dash.perDay", { measure: tr(cfg.label), month: monthLabel })}>
            <defs><linearGradient id={`ag-${mode}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={cfg.color} stopOpacity=".38" /><stop offset="1" stopColor={cfg.color} stopOpacity="0" /></linearGradient></defs>
            {ticks.map((v, i) => <g key={i}><line className="gl" x1={pl} x2={W - 8} y1={y(v)} y2={y(v)} /><text x={0} y={y(v) + 4}>{v}</text></g>)}
            {points.map((p, i) => p.off ? <rect key={p.date} x={x(i) - 7} y={pt} width={14} height={H - pt - pb} rx={4} fill="#ffffff06" /> : null)}
            {points.map((p, i) => (i % 7 === 0 ? <text key={"l" + p.date} x={x(i) - 8} y={H - 4}>{Number(p.date.slice(8))} {monthShort}</text> : null))}
            <path key={"a" + mode} className="fadein" style={{ ["--d" as string]: ".9s" }} d={`${d} L${pts[pts.length - 1][0]} ${H - pb} L${pts[0][0]} ${H - pb} Z`} fill={`url(#ag-${mode})`} />
            <path key={"l" + mode} className="draw" pathLength={1000} style={{ ["--len" as string]: 1000, ["--d" as string]: ".3s", filter: `drop-shadow(0 4px 10px ${cfg.color}55)` }} d={d} fill="none" stroke={cfg.color} strokeWidth={2.5} strokeLinecap="round" />
            {h && <><line x1={h[0]} x2={h[0]} y1={pt} y2={H - pb} stroke="#ffffff22" strokeDasharray="3 4" /><circle cx={h[0]} cy={h[1]} r={5} fill="#0e1411" stroke={cfg.color} strokeWidth={2.5} /></>}
          </svg>
        )}
        {h && box.current && (
          <div className="tip" style={{ opacity: 1, left: `${(h[0] / W) * 100}%`, top: `${(h[1] / H) * 100}%` }}><b>{fmt(h[2])[0]}</b>{fmt(h[2])[1]}</div>
        )}
      </div>
    </>
  );
}

const FLOW_COLORS: Record<string, string> = { net: "#8fd14f", pf: "#ff7a2e", loans: "#d0566a", esi: "#f5b14a", lwf: "#7d9c77", other: "#9aaa9f" };

/** Gross pay flowing into net pay and each deduction; reveals left to right. */
export function PayFlow({ gross, parts }: { gross: number; parts: { key: string; label: string; value: number }[] }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    if (reduced()) return setW(300);
    let raf = 0;
    const t0 = performance.now() + 500;
    const f = (t: number) => { const p = Math.max(0, Math.min(1, (t - t0) / 1600)); setW(300 * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, []);
  const H = 200, gap = 7, avail = H - gap * (parts.length - 1);
  let ly = 0, ry = 0;
  const shapes = parts.map((p) => {
    const h = Math.max(3, (p.value / (gross || 1)) * avail), lh = (p.value / (gross || 1)) * H;
    const s = { ...p, ly, ry, h, lh };
    ly += lh; ry += h + gap;
    return s;
  });
  const fmt = new Intl.NumberFormat("en-IN");
  const { t: tr } = useT();
  const label = (p: { key: string; label: string }) => (`dash.flow.${p.key}` in MESSAGES ? tr(`dash.flow.${p.key}` as MsgKey) : p.label);
  return (
    <div className="flow">
      <svg viewBox="0 0 300 200" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <clipPath id="flowReveal"><rect x={0} y={0} width={w} height={H} /></clipPath>
          {shapes.map((s) => <linearGradient key={s.key} id={`fl-${s.key}`} x1="0" x2="1"><stop offset="0" stopColor="#eaf0eb" stopOpacity=".25" /><stop offset="1" stopColor={FLOW_COLORS[s.key]} stopOpacity=".9" /></linearGradient>)}
        </defs>
        <rect x={0} y={0} width={12} height={H} rx={4} fill="#eaf0eb" />
        <g clipPath="url(#flowReveal)">
          {shapes.map((s) => (
            <g key={s.key}>
              <path d={`M12 ${s.ly} C150 ${s.ly} 150 ${s.ry} 288 ${s.ry} L288 ${s.ry + s.h} C150 ${s.ry + s.h} 150 ${s.ly + s.lh} 12 ${s.ly + s.lh} Z`} fill={`url(#fl-${s.key})`} />
              <rect x={288} y={s.ry} width={12} height={s.h} rx={3} fill={FLOW_COLORS[s.key]} />
            </g>
          ))}
        </g>
      </svg>
      <div className="lab">
        {parts.map((p) => <div key={p.key}><span><i style={{ background: FLOW_COLORS[p.key] }} />{label(p)}</span><b className="n">₹{fmt.format(p.value)}</b></div>)}
      </div>
    </div>
  );
}

const AV = ["#f5b14a", "#8fd14f", "#7d9c77", "#ff7a2e", "#a9c6f0"];

/** Latest punches today; refreshes every 20 seconds while the tab is visible. */
export function GateFeed({ initial }: { initial: Feed }) {
  const [feed, setFeed] = useState(initial);
  const { t: tr, lang } = useT();
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/gate", { cache: "no-store" });
        if (r.ok) setFeed(await r.json());
      } catch { /* keep the last feed */ }
    }, 20000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <h4>{tr("dash.gateToday")} {feed.live ? <span className="live">{tr("dash.live")}</span> : <span>{feed.lastSync ? tr("dash.lastSync", { time: feed.lastSync }) : tr("dash.noDevice")}</span>}</h4>
      {feed.items.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>{tr("dash.noPunches")}</div> : (
        <ul className="feed" aria-live="polite">
          {feed.items.map((p, i) => (
            <li key={p.id} style={{ animationDelay: `${0.5 + i * 0.08}s` }}>
              <i className="av" style={{ background: AV[p.employeeId % AV.length] }}>{p.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</i>
              <div>{p.name}<br /><span>{p.dept} · {p.kind === "In" ? tr("dash.kindIn") : tr("dash.kindOut")}{p.via ? ` · ${viaIn(lang, p.via)}` : ""}</span></div>
              <time>{p.time}</time>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
