"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/i18n/client";
import { findPeople, type PersonOption } from "@/lib/ui/people";

type Props = {
  people: PersonOption[];
  /** Posts the chosen employee's id under this name, as the old <select> did. */
  name?: string;
  id?: string;
  defaultValue?: number | string | null;
  required?: boolean;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  "aria-label"?: string;
  /** Jump mode: called on each pick, and the box empties again (used to find a row). */
  onPick?: (id: number) => void;
};

/** A search box that finds an employee by any part of the name, code or department. */
export function EmployeePicker({ people, name, id, defaultValue, required, placeholder, className = "input", style, onPick, ...aria }: Props) {
  const { t } = useT();
  const start = people.find((p) => String(p.id) === String(defaultValue ?? ""))?.id ?? null;
  const [sel, setSel] = useState<number | null>(start);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [pos, setPos] = useState({ left: 0, top: 0, width: 300, up: false });
  const input = useRef<HTMLInputElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();

  const hits = useMemo(() => findPeople(people, text), [people, text]);
  const chosen = people.find((p) => p.id === sel);
  const label = chosen ? `${chosen.code} · ${chosen.name}` : "";

  // A form reset (React resets a form after its action) goes back to the first choice, like a <select>.
  useEffect(() => {
    const form = hidden.current?.form;
    if (!form) return;
    const onReset = () => { setSel(start); setText(""); };
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [start]);

  const place = useCallback(() => {
    const r = input.current?.getBoundingClientRect();
    if (!r) return;
    const h = list.current?.offsetHeight ?? 320, width = Math.max(r.width, 300);
    const up = r.bottom + h + 8 > window.innerHeight && r.top - h - 8 > 0;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: up ? r.top - h - 6 : r.bottom + 6, width, up });
  }, []);
  useLayoutEffect(() => { if (open) place(); }, [open, hits.length, place]);
  useEffect(() => {
    if (!open) return;
    const move = () => place();
    window.addEventListener("resize", move);
    window.addEventListener("scroll", move, true);
    return () => { window.removeEventListener("resize", move); window.removeEventListener("scroll", move, true); };
  }, [open, place]);
  useEffect(() => { list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  function show() {
    setHost((input.current?.closest("dialog") as HTMLElement | null) ?? document.body);
    setOpen(true);
  }
  function pick(p: PersonOption) {
    if (onPick) { onPick(p.id); setText(""); setOpen(false); return; }
    setSel(p.id); setText(""); setOpen(false);
  }
  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) { show(); return; }
      const n = hits.length;
      if (n) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter") {
      if (open && hits[active]) { e.preventDefault(); pick(hits[active]); }
    } else if (e.key === "Escape") {
      if (open) { e.preventDefault(); setOpen(false); setText(""); }
    }
  }

  const word = text.trim().toLocaleLowerCase().split(/\s+/)[0] ?? "";
  const mark = (s: string) => {
    const i = word ? s.toLocaleLowerCase().indexOf(word) : -1;
    if (i < 0) return s;
    return <>{s.slice(0, i)}<mark>{s.slice(i, i + word.length)}</mark>{s.slice(i + word.length)}</>;
  };

  return (
    <span className="ep" style={style}>
      <span className={`ep-box${open ? " open" : ""}`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        <input
          ref={input} id={id} className={`${className} ep-input`} autoComplete="off" spellCheck={false}
          role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" aria-label={aria["aria-label"]}
          aria-activedescendant={open && hits[active] ? `${listId}-${active}` : undefined}
          placeholder={onPick ? placeholder ?? t("pick.find") : label || placeholder || t("pick.placeholder")}
          value={open || onPick ? text : label}
          onChange={(e) => { setText(e.target.value); setActive(0); if (!open) show(); }}
          onFocus={(e) => { show(); setText(""); e.currentTarget.select(); }}
          onBlur={() => { setOpen(false); setText(""); }}
          onKeyDown={onKey}
        />
      </span>
      {!onPick && <input ref={hidden} className="df-val" tabIndex={-1} aria-hidden="true" name={name} value={sel ?? ""} required={required} onChange={() => {}} onFocus={() => input.current?.focus()} />}
      {open && host && createPortal(
        <div ref={list} id={listId} role="listbox" className={`ep-list${pos.up ? " up" : ""}`} style={{ left: pos.left, top: pos.top, width: pos.width }}>
          {hits.length === 0 ? <div className="ep-none">{t("pick.none")}</div> : hits.map((p, i) => (
            <div key={p.id} id={`${listId}-${i}`} data-i={i} role="option" aria-selected={i === active}
              className={`ep-opt${i === active ? " on" : ""}${p.id === sel ? " sel" : ""}`}
              onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setActive(i)}>
              <span className="code">{mark(p.code)}</span>
              <span className="ep-name"><b>{mark(p.name)}</b>{p.alt && p.alt !== p.name && <small>{mark(p.alt)}</small>}</span>
              {(p.sub || p.note) && <span className="ep-sub">{p.sub && mark(p.sub)}{p.note && <em>{p.note}</em>}</span>}
            </div>
          ))}
        </div>,
        host,
      )}
    </span>
  );
}
