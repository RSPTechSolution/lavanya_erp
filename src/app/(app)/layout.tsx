import { Submit } from "@/components/Submit";
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/db";
import { employeeScope } from "@/lib/access";
import { getHrMissedPunches } from "@/lib/hr/attendance";
import { LogoMark } from "@/components/Logo";
import { Nav } from "@/components/Nav";
import { Avatar } from "@/components/Avatar";
import { RouteProgress } from "@/components/RouteProgress";
import { Toasts } from "@/components/Toasts";
import { Spotlight } from "@/components/Spotlight";
import { logout } from "../login/actions";
import { LangSwitch } from "@/components/LangSwitch";
import { getT } from "@/i18n/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (user.mustChangePassword) redirect("/change-password");
  const { lang, t } = await getT();
  const missed =
    user.role === "HR"
      ? (await getHrMissedPunches(await prisma.hrEmployee.findMany({ select: { id: true, sourceEmployeeId: true } }))).length
      : await prisma.attendanceDay.count({ where: { status: "MP", employee: employeeScope(user) } });
  const main = [
    { href: "/", label: t("nav.dashboard"), icon: "dashboard" },
    { href: "/employees", label: t("nav.employees"), icon: "employees" },
    { href: "/attendance", label: t("nav.attendance"), icon: "attendance", badge: missed },
    { href: "/leave", label: t("nav.leave"), icon: "leave" },
  ];
  const monthEnd = [
    { href: "/payroll", label: t("nav.payroll"), icon: "payroll" },
    { href: "/loans", label: t("nav.loans"), icon: "loans" },
  ];
  // Shifts and holidays are one list for both sides, and HR may change them too.
  const admin = [
    { href: "/shifts", label: t("nav.shifts"), icon: "shifts" },
    ...(user.role === "ADMIN"
      ? [
          { href: "/devices", label: t("nav.devices"), icon: "device" },
          { href: "/users", label: t("nav.users"), icon: "users" },
          { href: "/settings", label: t("nav.settings"), icon: "settings" },
        ]
      : []),
  ];
  return (
    <div className="app">
      <RouteProgress />
      <Toasts />
      <Spotlight />
      <aside className="rail">
        <Link href="/" className="brand"><LogoMark /><div><b>lavanya</b><small>INTERNATIONAL</small></div></Link>
        <Nav main={main} monthEnd={monthEnd} admin={admin} titles={{ monthEnd: t("nav.monthEnd"), admin: t("nav.admin"), nav: t("nav.main") }} />
        <LangSwitch lang={lang} label={t("nav.language")} />
        <div className="who">
          <Link href="/profile" className="who-me" title={t("nav.myProfile")}>
            <Avatar user={user} size={34} />
            <div><b>{user.name}</b>{user.designation || (user.role === "ADMIN" ? t("nav.adminRole") : t("nav.hrRole"))}</div>
          </Link>
          <form action={logout}><Submit title={t("nav.signOut")}>{t("nav.signOut")}</Submit></form>
        </div>
        <div className="stripes" aria-hidden="true"><i className="o" /><i className="s" /></div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
