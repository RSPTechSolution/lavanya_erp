"use server";
import { redirect } from "next/navigation";
import { changeOwnPassword } from "@/lib/password";
import { getSessionUser } from "@/lib/session";

export async function changePassword(_: { error?: string } | undefined, form: FormData): Promise<{ error?: string }> {
  const me = await getSessionUser();
  if (!me) redirect("/login");
  const error = await changeOwnPassword(me.id, String(form.get("current") ?? ""), String(form.get("next") ?? ""), String(form.get("confirm") ?? ""));
  if (error) return { error };
  redirect("/");
}
