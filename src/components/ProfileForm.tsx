"use client";
import { keepValues } from "./keepForm";
import { BusyButton } from "@/components/Submit";
/* eslint-disable @next/next/no-img-element -- preview is a local data URL */
import { useActionState, useEffect, useRef, useState } from "react";
import { photoUrl } from "./Avatar";
import { useT } from "@/i18n/client";

export type ProfileState = { error?: string; ok?: string; fieldErrors?: Record<string, string> } | undefined;
type U = { id: number; name: string; username: string; role: "ADMIN" | "HR"; email: string | null; mobile: string | null; designation: string | null; photoAt: Date | null };

/** Crop the middle square and shrink to 256 px, so uploads stay small whatever the camera made. */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  img.close();
  return c.toDataURL("image/jpeg", 0.86);
}

function Field({ name, label, value, s, type = "text", hint }: { name: string; label: string; value: string | null; s: ProfileState; type?: string; hint?: string }) {
  const err = s?.fieldErrors?.[name];
  return (
    <div className="field">
      <label htmlFor={`p-${name}`}>{label}</label>
      <input className="input" id={`p-${name}`} name={name} type={type} defaultValue={value ?? ""} aria-invalid={!!err} />
      {err ? <span className="err">{err}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function ProfileForm({ user, action, canSetRole }: { user: U; action: (s: ProfileState, f: FormData) => Promise<ProfileState>; canSetRole?: boolean }) {
  const [s, formAction, pending] = useActionState(action, undefined);
  const { t } = useT();
  const [photo, setPhoto] = useState<string>("");
  const [removed, setRemoved] = useState(false);
  const [photoErr, setPhotoErr] = useState("");
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const current = removed ? null : photo || photoUrl(user);
  // Once saved, the page shows the stored photo again; drop the pending one.
  useEffect(() => {
    if (s?.ok) { setPhoto(""); setRemoved(false); }
  }, [s]);

  async function take(file?: File) {
    setPhotoErr("");
    if (!file) return;
    if (!file.type.startsWith("image/")) return setPhotoErr(t("profile.choosePhoto"));
    if (file.size > 15 * 1024 * 1024) return setPhotoErr(t("profile.tooBig"));
    try {
      setPhoto(await shrink(file));
      setRemoved(false);
    } catch {
      setPhotoErr(t("profile.cantRead"));
    }
  }

  return (
    <form onSubmit={keepValues(formAction)} className="profile">
      <input type="hidden" name="id" value={user.id} />
      <input type="hidden" name="photo" value={photo} />
      {removed && <input type="hidden" name="removePhoto" value="on" />}

      <div
        className={`pf-photo${drag ? " drag" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); take(e.dataTransfer.files[0]); }}
      >
        <button type="button" className="pf-pic" onClick={() => fileRef.current?.click()} aria-label={t("profile.changePhoto")}>
          {current ? <img src={current} alt="" /> : <span>{user.name.trim().slice(0, 1).toUpperCase() || "?"}</span>}
          <i aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
          </i>
        </button>
        <div className="pf-photo-t">
          <b>{user.name}</b>
          <span className="muted">@{user.username} · {user.role === "ADMIN" ? t("profile.admin") : "HR"}</span>
          <div className="pf-photo-a">
            <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>{current ? t("profile.changePhoto") : t("profile.uploadPhoto")}</button>
            {current && <button type="button" className="btn sm ghost" onClick={() => { setPhoto(""); setRemoved(true); }}>{t("profile.remove")}</button>}
          </div>
          <span className="hint">{photoErr ? <span className="err">{photoErr}</span> : photo ? t("profile.photoReady") : removed ? t("profile.photoWillGo") : t("profile.photoHint")}</span>
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      </div>

      {s?.error && <div className="notice err" role="alert">{s.error}</div>}
      {s?.ok && <div className="notice" role="status">{s.ok}</div>}

      <div className="form-grid">
        <Field name="name" label={t("profile.fullName")} value={user.name} s={s} />
        <Field name="designation" label={t("profile.designation")} value={user.designation} s={s} hint={t("profile.designationHint")} />
        {canSetRole ? (
          <div className="field">
            <label htmlFor="p-role">{t("profile.role")}</label>
            <select className="select" id="p-role" name="role" defaultValue={user.role}><option value="HR">{t("profile.roleHr")}</option><option value="ADMIN">{t("profile.roleAdmin")}</option></select>
          </div>
        ) : <div />}
        <Field name="email" label={t("profile.email")} value={user.email} s={s} type="email" />
        <Field name="mobile" label={t("profile.mobile")} value={user.mobile} s={s} type="tel" />
      </div>
      <div><BusyButton className="btn p" pending={pending}>{pending ? t("common.saving") : t("profile.save")}</BusyButton></div>
    </form>
  );
}

export function PasswordForm({ action }: { action: (s: ProfileState, f: FormData) => Promise<ProfileState> }) {
  const [s, formAction, pending] = useActionState(action, undefined);
  const { t } = useT();
  return (
    <form action={formAction} className="profile" key={s?.ok}>
      {s?.error && <div className="notice err" role="alert">{s.error}</div>}
      {s?.ok && <div className="notice" role="status">{s.ok}</div>}
      <div className="form-grid">
        <div className="field"><label htmlFor="pw-c">{t("auth.currentPassword")}</label><input className="input" id="pw-c" name="current" type="password" autoComplete="current-password" required /></div>
        <div className="field"><label htmlFor="pw-n">{t("auth.newPassword")}</label><input className="input" id="pw-n" name="next" type="password" autoComplete="new-password" minLength={8} required /></div>
        <div className="field"><label htmlFor="pw-r">{t("auth.repeatPassword")}</label><input className="input" id="pw-r" name="confirm" type="password" autoComplete="new-password" minLength={8} required /></div>
      </div>
      <div><BusyButton className="btn" pending={pending}>{pending ? t("common.saving") : t("auth.changePassword")}</BusyButton></div>
    </form>
  );
}
