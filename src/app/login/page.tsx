"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState } from "react";
import { login } from "./actions";
import { LogoMark } from "@/components/Logo";
import { PasswordInput } from "@/components/PasswordInput";
import { useT } from "@/i18n/client";
import type { MsgKey } from "@/i18n";

const FEATS: { key: MsgKey; icon: string }[] = [
  { key: "auth.feat1", icon: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
  { key: "auth.feat2", icon: "M3 6h18v12H3zM3 10h18M7 15h4" },
  { key: "auth.feat3", icon: "M4 5h16M4 12h10M4 19h7M17 15l2 2 3-4" },
];
const SPARKS = Array.from({ length: 9 }, (_, i) => i);

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  const { t } = useT();
  return (
    <div className="login">
      <div className="login-art">
        <div className="la-glow a" aria-hidden="true" /><div className="la-glow b" aria-hidden="true" />
        <div className="band1" /><div className="band2" />
        <div className="la-sparks" aria-hidden="true">{SPARKS.map((i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}</div>
        <div className="la-brand">
          <LogoMark size={46} />
          <div><b>lavanya</b><small>INTERNATIONAL</small></div>
        </div>
        <div className="la-hero">
          <div className="la-ring" aria-hidden="true">
            <svg viewBox="0 0 200 200"><defs><linearGradient id="la-g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" className="la-s1" /><stop offset=".55" className="la-s2" /><stop offset="1" className="la-s3" /></linearGradient></defs>
              <circle className="r1" cx="100" cy="100" r="92" /><circle className="r2" cx="100" cy="100" r="72" /><circle className="r3" cx="100" cy="100" r="52" />
            </svg>
            <span><LogoMark size={44} /></span>
          </div>
          <h2>{t("auth.tagline")}</h2>
          <p>{t("auth.motto")}</p>
          <ul className="la-feats">
            {FEATS.map((f, i) => (
              <li key={f.key} style={{ "--i": i } as React.CSSProperties}>
                <i><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={f.icon} /></svg></i>
                {t(f.key)}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="login-form">
        <form onSubmit={keepValues(action)} className="login-card">
          <div className="lc-logo"><LogoMark size={40} /></div>
          <div>
            <h1>{t("auth.welcome")}</h1>
            <p className="muted">{t("auth.useAccount")}</p>
          </div>
          {state?.error && <div className="notice err lc-err" role="alert">{state.error}</div>}
          <div className="field">
            <label htmlFor="username">{t("auth.username")}</label>
            <span className="lc-in">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5" /></svg>
              <input className="input" id="username" name="username" autoComplete="username" required autoFocus />
            </span>
          </div>
          <div className="field">
            <label htmlFor="password">{t("auth.password")}</label>
            <span className="lc-in">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></svg>
              <PasswordInput id="password" name="password" autoComplete="current-password" required />
            </span>
          </div>
          <button className="btn p lc-go" disabled={pending} aria-busy={pending}>
            {pending ? t("auth.signingIn") : t("auth.signIn")}
            {!pending && <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>}
          </button>
        </form>
      </div>
    </div>
  );
}
