import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { ProfileForm } from "@/components/ProfileForm";
import { saveUserProfile } from "../actions";

export default async function EditUserPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const id = Number((await params).id);
  const u = Number.isInteger(id) ? await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, username: true, role: true, email: true, mobile: true, designation: true, photoAt: true, active: true } }) : null;
  if (!u) notFound();
  return (
    <>
      <div className="ph-head"><div><h1>{u.name}</h1><div className="sub"><Link href="/users">Users</Link> · edit{!u.active && " · disabled"}</div></div></div>
      <section className="panel"><div className="panel-b"><ProfileForm user={u} action={saveUserProfile} canSetRole={u.id !== me.id} /></div></section>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Passwords are reset from the <Link href="/users">Users</Link> list. People change their own password on their profile page.</p>
    </>
  );
}
