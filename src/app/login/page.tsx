"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState } from "react";
import { login } from "./actions";
import { LogoMark } from "@/components/Logo";
import { useT } from "@/i18n/client";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  const { t } = useT();
  return (
    <div className="login">
      <div className="login-art">
        <div className="band1" /><div className="band2" />
        <div style={{ display: "flex", gap: 14, alignItems: "center", position: "relative" }}>
          <LogoMark size={46} />
          <div><div style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-.02em" }}>lavanya</div><div style={{ fontSize: 12, color: "#9fb0a4", letterSpacing: ".06em" }}>INTERNATIONAL</div></div>
        </div>
        <div style={{ position: "relative", maxWidth: 380 }}>
          <div style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-.03em", lineHeight: 1.15 }}>{t("auth.tagline")}</div>
          <div style={{ color: "#a9b8ad", marginTop: 10, fontSize: 15 }}>{t("auth.motto")}</div>
        </div>
      </div>
      <div className="login-form">
        <form onSubmit={keepValues(action)}>
          <div><h1 style={{ fontSize: 24, margin: 0, letterSpacing: "-.02em" }}>{t("auth.signIn")}</h1><p className="muted" style={{ margin: "4px 0 0" }}>{t("auth.useAccount")}</p></div>
          {state?.error && <div className="notice err" role="alert">{state.error}</div>}
          <div className="field"><label htmlFor="username">{t("auth.username")}</label><input className="input" id="username" name="username" autoComplete="username" required autoFocus /></div>
          <div className="field"><label htmlFor="password">{t("auth.password")}</label><input className="input" id="password" name="password" type="password" autoComplete="current-password" required /></div>
          <button className="btn p" disabled={pending} aria-busy={pending} style={{ justifyContent: "center", height: 42 }}>{pending ? t("auth.signingIn") : t("auth.signIn")}</button>
        </form>
      </div>
    </div>
  );
}
