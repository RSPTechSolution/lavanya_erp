"use client";
import { keepValues } from "@/components/keepForm";
import { useActionState } from "react";
import { createUser } from "./actions";

export function UserForm() {
  const [state, action, pending] = useActionState(createUser, undefined);
  return (
    <form key={state?.ok} onSubmit={keepValues(action)} className="panel-b" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {state?.error && <div className="notice err">{state.error}</div>}
      {state?.ok && <div className="notice">{state.ok}</div>}
      <div className="field"><label htmlFor="u-name">Full name</label><input className="input" id="u-name" name="name" required /></div>
      <div className="field"><label htmlFor="u-username">Username</label><input className="input" id="u-username" name="username" required /></div>
      <div className="field"><label htmlFor="u-pass">Starting password</label><input className="input" id="u-pass" name="password" type="text" minLength={8} required /></div>
      <div className="field"><label htmlFor="u-role">Role</label>
        <select className="select" id="u-role" name="role" defaultValue="HR"><option value="HR">HR — PF/ESI employees only</option><option value="ADMIN">Admin — everything</option></select></div>
      <button className="btn p" disabled={pending} style={{ justifyContent: "center" }}>{pending ? "Adding…" : "Add user"}</button>
    </form>
  );
}
