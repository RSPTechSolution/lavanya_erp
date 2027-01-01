"use client";
import { useEffect, useState } from "react";

type Kind = "ok" | "err";
type Item = { id: number; msg: string; kind: Kind; out?: boolean };

/** Show a short message at the bottom right. Works from any client component. */
export function toast(msg: string, kind: Kind = "ok") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("toast", { detail: { msg, kind } }));
}

let seq = 0;

/** The toast stack; mounted once in the app layout. */
export function Toasts() {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const { msg, kind } = (e as CustomEvent<{ msg: string; kind: Kind }>).detail;
      const id = ++seq;
      setItems((x) => [...x.slice(-3), { id, msg, kind }]);
      const stay = kind === "err" ? 5000 : 2600;
      setTimeout(() => setItems((x) => x.map((i) => (i.id === id ? { ...i, out: true } : i))), stay);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), stay + 260);
    };
    window.addEventListener("toast", on);
    return () => window.removeEventListener("toast", on);
  }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((i) => (
        <div key={i.id} className={`toast ${i.kind}${i.out ? " out" : ""}`}>
          <span className="toast-ic" aria-hidden>{i.kind === "ok" ? "✓" : "!"}</span>
          <span>{i.msg}</span>
          {i.kind === "ok" && <span className="toast-sparks" aria-hidden><i /><i /><i /></span>}
        </div>
      ))}
    </div>
  );
}
