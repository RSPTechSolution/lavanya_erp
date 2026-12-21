"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { updateProfile } from "@/lib/profile";
import { changeOwnPassword } from "@/lib/password";
import { audit } from "@/lib/audit";
import type { ProfileState } from "@/components/ProfileForm";
import { getT } from "@/i18n/server";

const str = (f: FormData, k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string) : undefined);

export async function saveMyProfile(_: ProfileState, form: FormData): Promise<ProfileState> {
  const me = await requireUser();
  const r = await updateProfile(me.id, me.id, { name: str(form, "name"), email: str(form, "email"), mobile: str(form, "mobile"), designation: str(form, "designation"), photo: str(form, "photo"), removePhoto: str(form, "removePhoto") });
  if (!r.ok) return { error: r.error, fieldErrors: r.fieldErrors };
  revalidatePath("/", "layout");
  return { ok: (await getT()).t("profile.saved") };
}

export async function changeMyPassword(_: ProfileState, form: FormData): Promise<ProfileState> {
  const me = await requireUser();
  const error = await changeOwnPassword(me.id, str(form, "current") ?? "", str(form, "next") ?? "", str(form, "confirm") ?? "");
  if (error) return { error };
  await audit(me.id, "User", me.id, "UPDATE", { passwordChanged: true });
  return { ok: (await getT()).t("auth.passwordChanged") };
}
