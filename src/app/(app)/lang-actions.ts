"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/session";
import { saveUserLanguage } from "@/i18n/server";

/** The side-bar switch: saves the signed-in user's screen language and redraws every page. */
export async function setLanguage(form: FormData): Promise<void> {
  const user = await requireUser();
  await saveUserLanguage(user.id, form.get("lang"));
  revalidatePath("/", "layout");
}
