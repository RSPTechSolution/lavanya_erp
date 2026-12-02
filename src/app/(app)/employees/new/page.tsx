import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { EmployeeForm } from "../EmployeeForm";

export default async function NewEmployeePage() {
  const user = await requireUser();
  const shifts = await prisma.shift.findMany({ select: { id: true, name: true } });
  return (
    <>
      <div className="ph-head"><div><h1>Add employee</h1><div className="sub"><Link href="/employees">Employees</Link> · new</div></div></div>
      <section className="panel">
        <EmployeeForm employee={{ active: true, pfEsiCovered: true, pfApplicable: true, esiApplicable: true }} shifts={shifts} role={user.role} section="all" />
      </section>
    </>
  );
}
