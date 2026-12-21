import { Submit } from "@/components/Submit";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { toggleUser, resetPassword } from "./actions";
import { UserForm } from "./UserForm";
import Link from "@/components/Link";
import { Avatar } from "@/components/Avatar";
import { getT } from "@/i18n/server";

export default async function UsersPage() {
  const me = await requireAdmin();
  const { t } = await getT();
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" }, omit: { photo: true, passwordHash: true } });
  return (
    <>
      <div className="ph-head"><div><h1>{t("users.title")}</h1><div className="sub">{t("users.sub")}</div></div></div>
      <div style={{ display: "grid", gap: 14 }}>
        <section className="panel">
          <div className="panel-h"><h2>{t("users.accounts")}</h2><span className="m">{users.length}</span></div>
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{t("users.name")}</th><th>{t("auth.username")}</th><th>{t("users.role")}</th><th>{t("users.status")}</th><th>{t("users.resetPassword")}</th><th></th></tr></thead><tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><Link href={`/users/${u.id}`} className="who-cell"><Avatar user={u} size={30} /><span><b>{u.name}</b>{u.designation && <small>{u.designation}</small>}</span></Link></td><td>{u.username}</td>
                <td><span className={u.role === "ADMIN" ? "chip dk" : "chip"}>{u.role === "ADMIN" ? t("profile.admin") : "HR"}</span></td>
                <td>{u.active ? <span className="chip">{t("users.active")}</span> : <span className="chip g">{t("users.disabled")}</span>}{u.mustChangePassword && <span className="chip y" style={{ marginLeft: 6 }}>{t("users.mustChange")}</span>}</td>
                <td><form action={resetPassword} style={{ display: "flex", gap: 6 }}><input type="hidden" name="id" value={u.id} /><input className="input sm" name="password" placeholder={t("users.newPassword8")} minLength={8} required style={{ width: 150 }} /><Submit className="btn sm">{t("users.reset")}</Submit></form></td>
                <td className="r"><div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}><Link href={`/users/${u.id}`} className="btn sm">{t("users.edit")}</Link>{u.id !== me.id && <form action={toggleUser}><input type="hidden" name="id" value={u.id} /><Submit className={u.active ? "btn sm danger" : "btn sm"}>{u.active ? t("users.disable") : t("users.enable")}</Submit></form>}</div></td>
              </tr>
            ))}
          </tbody></table></div>
        </section>
        <section className="panel" style={{ maxWidth: 480 }}><div className="panel-h"><h2>{t("users.addUser")}</h2></div><UserForm /></section>
      </div>
    </>
  );
}
