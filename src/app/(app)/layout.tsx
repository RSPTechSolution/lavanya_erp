import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/db";
import { employeeScope } from "@/lib/access";
import { getHrMissedPunches } from "@/lib/hr/attendance";
import { LogoMark } from "@/components/Logo";
import { Nav } from "@/components/Nav";
import { Avatar } from "@/components/Avatar";
import { RouteProgress } from "@/components/RouteProgress";
import { logout } from "../login/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (user.mustChangePassword) redirect("/change-password");
  const missed =
    user.role === "HR"
      ? (await getHrMissedPunches(await prisma.hrEmployee.findMany({ select: { id: true, sourceEmployeeId: true } }))).length
      : await prisma.attendanceDay.count({ where: { status: "MP", employee: employeeScope(user) } });
  const main = [
    { href: "/", label: "Dashboard", icon: "dashboard" },
    { href: "/employees", label: "Employees", icon: "employees" },
    { href: "/attendance", label: "Attendance", icon: "attendance", badge: missed },
  ];
  const monthEnd = [
    { href: "/payroll", label: "Payroll", icon: "payroll" },
    { href: "/loans", label: "Loans & advances", icon: "loans" },
    { href: "/filings", label: "PF / ESI filings", icon: "filings" },
  ];
  const admin =
    user.role === "ADMIN"
      ? [
          { href: "/shifts", label: "Shifts & holidays", icon: "shifts" },
          { href: "/devices", label: "eSSL devices", icon: "device" },
          { href: "/users", label: "Users", icon: "users" },
          { href: "/settings", label: "Settings", icon: "settings" },
        ]
      : [];
  return (
    <div className="app">
      <RouteProgress />
      <aside className="rail">
        <Link href="/" className="brand"><LogoMark /><div><b>lavanya</b><small>INTERNATIONAL</small></div></Link>
        <Nav main={main} monthEnd={monthEnd} admin={admin} />
        <div className="who">
          <Link href="/profile" className="who-me" title="My profile">
            <Avatar user={user} size={34} />
            <div><b>{user.name}</b>{user.designation || (user.role === "ADMIN" ? "Admin · all employees" : "HR · PF/ESI employees")}</div>
          </Link>
          <form action={logout}><button title="Sign out">Sign out</button></form>
        </div>
        <div className="stripes" aria-hidden="true"><i className="o" /><i className="s" /></div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
