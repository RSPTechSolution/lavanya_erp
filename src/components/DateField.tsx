"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/i18n/client";
import { monthNames } from "@/i18n";
import { monthGrid, shiftMonth, addDaysYmd, isYmd, isYm } from "@/lib/ui/calendar";

type Props = {
  /** "date" sends YYYY-MM-DD, "month" sends YYYY-MM: the same values the old native boxes sent. */
  kind?: "date" | "month";
  name?: string;
  id?: string;
  defaultValue?: string;
  /** Controlled use: pass value and onChange together. */
  value?: string;
  onChange?: (v: string) => void;
  required?: boolean;
  min?: string;
  max?: string;
  clearable?: boolean;
  className?: string;
  style?: React.CSSProperties;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
};

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** A themed date (or month) picker that posts the same value a native <input type="date|month"> would. */
export function DateField({ kind = "date", name, id, defaultValue = "", value, onChange, required, min, max, clearable, className = "input", style, ...aria }: Props) {
  const { lang, t } = useT();
  const months = monthNames(lang);
  const short = (m: number) => (lang === "en" ? months[m].slice(0, 3) : months[m]);
  const ok = kind === "date" ? isYmd : isYm;
  const [own, setOwn] = useState(ok(defaultValue) ? defaultValue : "");
  const val = value !== undefined ? (ok(value) ? value : "") : own;
  const today = todayYmd();
  const [open, setOpen] = useState(false);
  // The popup lives outside the page flow (a moving or clipped parent would cut or shift it): in the open dialog it sits in, else in <body>.
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [view, setView] = useState<"days" | "months">(kind === "date" ? "days" : "months");
  const [ym, setYm] = useState((val || today).slice(0, 7)); // the month shown (days view)
  const [year, setYear] = useState(Number((val || today).slice(0, 4))); // the year shown (months view)
  const [focus, setFocus] = useState(val || today);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean }>({ left: 0, top: 0, up: false });
  const wrap = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLInputElement>(null);

  const set = useCallback((v: string) => { if (value === undefined) setOwn(v); onChange?.(v); }, [value, onChange]);

  // A form reset (React resets a form after its action) puts the box back to where it started, like a native input.
  useEffect(() => {
    const form = hidden.current?.form;
    if (!form) return;
    const onReset = () => setOwn(ok(defaultValue) ? defaultValue : "");
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue, ok]);

  const place = useCallback(() => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const h = pop.current?.offsetHeight ?? 340, w = pop.current?.offsetWidth ?? 296;
    const up = r.bottom + h + 8 > window.innerHeight && r.top - h - 8 > 0;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), top: up ? r.top - h - 6 : r.bottom + 6, up });
  }, []);

  function show() {
    const base = val || today;
    setYm(base.slice(0, 7)); setYear(Number(base.slice(0, 4))); setFocus(kind === "date" ? base : base.slice(0, 7));
    setView(kind === "date" ? "days" : "months");
    setHost((trigger.current?.closest("dialog") as HTMLElement | null) ?? document.body);
    setOpen(true);
  }
  const close = useCallback((back = true) => { setOpen(false); if (back) trigger.current?.focus(); }, []);

  useLayoutEffect(() => { if (open) place(); }, [open, view, ym, place]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) close(false); };
    const move = () => place();
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("resize", move);
    window.addEventListener("scroll", move, true);
    return () => { document.removeEventListener("pointerdown", away, true); window.removeEventListener("resize", move); window.removeEventListener("scroll", move, true); };
  }, [open, close, place]);
  // keep keyboard focus on the highlighted day or month
  useEffect(() => { if (open) pop.current?.querySelector<HTMLButtonElement>("[data-focus]")?.focus(); }, [open, focus, view]);

  const out = (v: string) => (!!min && v < min.slice(0, v.length)) || (!!max && v > max.slice(0, v.length));
  const pick = (v: string) => { if (out(v)) return; set(v); close(); };

  function onDayKey(e: React.KeyboardEvent) {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next = focus;
    if (e.key in step) next = addDaysYmd(focus, step[e.key]);
    else if (e.key === "PageUp" || e.key === "PageDown") {
      const m = shiftMonth(focus.slice(0, 7), e.key === "PageUp" ? -1 : 1);
      next = `${m}-${focus.slice(8)}`;
      while (!isYmd(next)) next = addDaysYmd(`${m}-01`, Number(next.slice(8)) - 2);
    } else if (e.key === "Home") next = addDaysYmd(focus, -((new Date(focus + "T00:00:00Z").getUTCDay() + 6) % 7));
    else if (e.key === "End") next = addDaysYmd(focus, 6 - ((new Date(focus + "T00:00:00Z").getUTCDay() + 6) % 7));
    else return;
    e.preventDefault();
    setFocus(next); setYm(next.slice(0, 7));
  }
  function onMonthKey(e: React.KeyboardEvent) {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
    if (!(e.key in step)) return;
    e.preventDefault();
    const next = shiftMonth(focus.length === 7 ? focus : focus.slice(0, 7), step[e.key]);
    setFocus(next); setYear(Number(next.slice(0, 4)));
  }

  const label = !val ? "" : kind === "month"
    ? `${months[Number(val.slice(5, 7)) - 1]} ${val.slice(0, 4)}`
    : `${Number(val.slice(8))} ${short(Number(val.slice(5, 7)) - 1)} ${val.slice(0, 4)}`;
  const [vy, vm] = ym.split("-").map(Number);
  const wd = t("cal.wdShort").split(",");
  const thisMonth = today.slice(0, 7);

  return (
    <span className="df" ref={wrap} style={style}>
      <button
        ref={trigger} type="button" id={id} className={`${className} df-trigger${open ? " open" : ""}`}
        aria-haspopup="dialog" aria-expanded={open} aria-label={aria["aria-label"]} data-invalid={aria["aria-invalid"] ? "" : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); show(); } }}
      >
        <span className={val ? "df-text" : "df-text df-ph"}>{label || t(kind === "date" ? "cal.pick" : "cal.pickMonth")}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>
      </button>
      <input ref={hidden} className="df-val" tabIndex={-1} aria-hidden="true" name={name} value={val} required={required} onChange={() => {}} onFocus={() => { trigger.current?.focus(); show(); }} />
      {open && host && createPortal(
        <div ref={pop} className={`df-pop${pos.up ? " up" : ""}`} role="dialog" aria-label={aria["aria-label"] ?? t(kind === "date" ? "cal.pick" : "cal.pickMonth")}
          style={{ left: pos.left, top: pos.top }} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } }}>
          {view === "days" ? (
            <>
              <div className="df-head">
                <button type="button" className="df-nav" aria-label={t("cal.prevMonth")} onClick={() => setYm(shiftMonth(ym, -1))}>‹</button>
                <button type="button" className="df-title" onClick={() => { setYear(vy); setFocus(ym); setView("months"); }}>{months[vm - 1]} {vy}</button>
                <button type="button" className="df-nav" aria-label={t("cal.nextMonth")} onClick={() => setYm(shiftMonth(ym, 1))}>›</button>
              </div>
              <div className="df-grid" role="grid" onKeyDown={onDayKey} key={ym}>
                {wd.map((w, i) => <span key={w + i} className={`df-wd${i === 6 ? " sun" : ""}`}>{w}</span>)}
                {monthGrid(vy, vm).map((d, i) => {
                  const cls = ["df-day", d.slice(0, 7) !== ym && "out", d === today && "today", d === val && "sel", i % 7 === 6 && "sun"].filter(Boolean).join(" ");
                  return (
                    <button key={d} type="button" className={cls} tabIndex={d === focus ? 0 : -1} data-focus={d === focus ? "" : undefined}
                      disabled={out(d)} aria-pressed={d === val} aria-label={`${Number(d.slice(8))} ${months[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`}
                      onClick={() => pick(d)} onFocus={() => setFocus(d)} style={{ animationDelay: `${Math.floor(i / 7) * 18}ms` }}>
                      {Number(d.slice(8))}
                    </button>
                  );
                })}
              </div>
              <div className="df-foot">
                <button type="button" className="df-link" onClick={() => pick(today)} disabled={out(today)}>{t("cal.today")}</button>
                {clearable && val && <button type="button" className="df-link quiet" onClick={() => { set(""); close(); }}>{t("cal.clear")}</button>}
              </div>
            </>
          ) : (
            <>
              <div className="df-head">
                <button type="button" className="df-nav" aria-label={t("cal.prevYear")} onClick={() => setYear(year - 1)}>‹</button>
                <span className="df-title static">{year}</span>
                <button type="button" className="df-nav" aria-label={t("cal.nextYear")} onClick={() => setYear(year + 1)}>›</button>
              </div>
              <div className="df-months" onKeyDown={onMonthKey} key={year}>
                {months.map((m, i) => {
                  const v = `${year}-${String(i + 1).padStart(2, "0")}`;
                  const f = (focus.length === 7 ? focus : focus.slice(0, 7)) === v;
                  const cls = ["df-mon", v === thisMonth && "today", v === val.slice(0, 7) && "sel"].filter(Boolean).join(" ");
                  return (
                    <button key={v} type="button" className={cls} tabIndex={f ? 0 : -1} data-focus={f ? "" : undefined} disabled={kind === "month" && out(v)}
                      onFocus={() => setFocus(v)} style={{ animationDelay: `${Math.floor(i / 3) * 24}ms` }}
                      onClick={() => { if (kind === "month") pick(v); else { setYm(v); setFocus(`${v}-01`); setView("days"); } }}>
                      {short(i)}
                    </button>
                  );
                })}
              </div>
              <div className="df-foot">
                {kind === "month"
                  ? <button type="button" className="df-link" onClick={() => pick(thisMonth)}>{t("cal.thisMonth")}</button>
                  : <button type="button" className="df-link" onClick={() => setView("days")}>{t("cal.back")}</button>}
                {clearable && val && <button type="button" className="df-link quiet" onClick={() => { set(""); close(); }}>{t("cal.clear")}</button>}
              </div>
            </>
          )}
        </div>,
        host,
      )}
    </span>
  );
}
