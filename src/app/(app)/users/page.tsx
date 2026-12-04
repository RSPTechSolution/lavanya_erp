import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { toggleUser, resetPassword } from "./actions";
import { UserForm } from "./UserForm";
import Link from "next/link";
import { Avatar } from "@/components/Avatar";

export default async function UsersPage() {
  const me = await requireAdmin();
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" }, omit: { photo: true, passwordHash: true } });
  return (
    <>
      <div className="ph-head"><div><h1>Users</h1><div className="sub">Who can sign in, and what they can see</div></div></div>
      <div style={{ display: "grid", gap: 14 }}>
        <section className="panel">
          <div className="panel-h"><h2>Accounts</h2><span className="m">{users.length}</span></div>
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th>Reset password</th><th></th></tr></thead><tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td><Link href={`/users/${u.id}`} className="who-cell"><Avatar user={u} size={30} /><span><b>{u.name}</b>{u.designation && <small>{u.designation}</small>}</span></Link></td><td>{u.username}</td>
                <td><span className={u.role === "ADMIN" ? "chip dk" : "chip"}>{u.role === "ADMIN" ? "Admin" : "HR"}</span></td>
                <td>{u.active ? <span className="chip">Active</span> : <span className="chip g">Disabled</span>}{u.mustChangePassword && <span className="chip y" style={{ marginLeft: 6 }}>Must change password</span>}</td>
                <td><form action={resetPassword} style={{ display: "flex", gap: 6 }}><input type="hidden" name="id" value={u.id} /><input className="input sm" name="password" placeholder="New password (8+)" minLength={8} required style={{ width: 150 }} /><button className="btn sm">Reset</button></form></td>
                <td className="r"><div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}><Link href={`/users/${u.id}`} className="btn sm">Edit</Link>{u.id !== me.id && <form action={toggleUser}><input type="hidden" name="id" value={u.id} /><button className={u.active ? "btn sm danger" : "btn sm"}>{u.active ? "Disable" : "Enable"}</button></form>}</div></td>
              </tr>
            ))}
          </tbody></table></div>
        </section>
        <section className="panel" style={{ maxWidth: 480 }}><div className="panel-h"><h2>Add a user</h2></div><UserForm /></section>
      </div>
    </>
  );
}
