import Link from "@/components/Link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { EmployeeForm } from "../EmployeeForm";
import { getT } from "@/i18n/server";

export default async function NewEmployeePage() {
  const user = await requireUser();
  const { t } = await getT();
  const shifts = await prisma.shift.findMany({ select: { id: true, name: true } });
  return (
    <>
      <div className="ph-head"><div><h1>{t("emp.add")}</h1><div className="sub"><Link href="/employees">{t("nav.employees")}</Link> · {t("emp.new")}</div></div></div>
      <section className="panel">
        <EmployeeForm employee={{ active: true, pfEsiCovered: true, pfApplicable: true, esiApplicable: true }} shifts={shifts} role={user.role} section="all" />
      </section>
    </>
  );
}
