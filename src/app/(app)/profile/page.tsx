import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { PasswordForm, ProfileForm } from "@/components/ProfileForm";
import { saveMyProfile, changeMyPassword } from "./actions";
import { getT } from "@/i18n/server";

export default async function ProfilePage() {
  const me = await requireUser();
  const { t } = await getT();
  const u = await prisma.user.findUniqueOrThrow({ where: { id: me.id }, select: { id: true, name: true, username: true, role: true, email: true, mobile: true, designation: true, photoAt: true } });
  return (
    <>
      <div className="ph-head"><div><h1>{t("profile.title")}</h1><div className="sub">{t("profile.sub")}</div></div></div>
      <section className="panel"><div className="panel-b"><ProfileForm user={u} action={saveMyProfile} /></div></section>
      <section className="panel">
        <div className="panel-h"><h2>{t("auth.password")}</h2><span className="m">{t("profile.atLeast8")}</span></div>
        <div className="panel-b"><PasswordForm action={changeMyPassword} /></div>
      </section>
    </>
  );
}
