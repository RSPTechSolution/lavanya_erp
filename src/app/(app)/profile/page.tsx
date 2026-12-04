import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { PasswordForm, ProfileForm } from "@/components/ProfileForm";
import { saveMyProfile, changeMyPassword } from "./actions";

export default async function ProfilePage() {
  const me = await requireUser();
  const u = await prisma.user.findUniqueOrThrow({ where: { id: me.id }, select: { id: true, name: true, username: true, role: true, email: true, mobile: true, designation: true, photoAt: true } });
  return (
    <>
      <div className="ph-head"><div><h1>My profile</h1><div className="sub">Your name and photo appear in the menu and in the change history</div></div></div>
      <section className="panel"><div className="panel-b"><ProfileForm user={u} action={saveMyProfile} /></div></section>
      <section className="panel">
        <div className="panel-h"><h2>Password</h2><span className="m">At least 8 characters</span></div>
        <div className="panel-b"><PasswordForm action={changeMyPassword} /></div>
      </section>
    </>
  );
}
