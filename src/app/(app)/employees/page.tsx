import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { employeeScope } from "@/lib/access";
import { Icon } from "@/components/Icon";
import { generateEmployeesAction } from "./actions";

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; show?: string; generated?: string; skipped?: string; eligible?: string }>;
}) {
  const user = await requireUser();
  const { q = "", show = "active", generated, skipped, eligible } = await searchParams;
  const isHr = user.role === "HR";

  const statusFilter = show === "active" ? { active: true } : show === "left" ? { active: false } : {};
  const searchFilter = q ? { OR: [{ name: { contains: q } }, { empCode: { contains: q } }, { department: { contains: q } }] } : {};

  const [employees, counts] = isHr
    ? await Promise.all([
        prisma.hrEmployee.findMany({
          where: { ...statusFilter, ...searchFilter },
          orderBy: { empCode: "asc" },
          include: { salaries: { orderBy: { effectiveFrom: "desc" }, take: 1 } },
        }),
        prisma.hrEmployee.groupBy({ by: ["active"], _count: true }),
      ])
    : await Promise.all([
        prisma.employee.findMany({
          where: { ...employeeScope(user), ...statusFilter, ...searchFilter },
          orderBy: { empCode: "asc" },
          include: { salaries: { orderBy: { effectiveFrom: "desc" }, take: 1 } },
        }),
        prisma.employee.groupBy({ by: ["active"], where: employeeScope(user), _count: true }),
      ]);

  const active = counts.find((c) => c.active)?._count ?? 0;
  const left = counts.find((c) => !c.active)?._count ?? 0;
  const missing = employees.filter((e) => e.pfApplicable && !e.uan).length;
  const genCount = generated !== undefined ? Number(generated) : null;
  const skipCount = skipped !== undefined ? Number(skipped) : 0;
  const eligCount = eligible !== undefined ? Number(eligible) : 0;

  return (
    <>
      <div className="ph-head">
        <div>
          <h1>Employees</h1>
          <div className="sub">{isHr ? "HR generated PF/ESI employees" : "All employees"} · {active} active</div>
        </div>
        <span className="sp" />
        <a className="btn" href="/api/employees/template">Download template</a>
        <Link className="btn" href="/employees/import">Import Excel</Link>
        <a className="btn" href="/api/employees/export">Export Excel</a>
        {isHr ? (
          <>
            <Link className="btn" href="/employees/new">Add employee</Link>
            <form action={generateEmployeesAction}><button className="btn p">Generate Employee</button></form>
          </>
        ) : (
          <Link className="btn p" href="/employees/new">Add employee</Link>
        )}
      </div>
      {isHr && genCount !== null && !isNaN(genCount) && (
        <div className={`notice ${genCount > 0 ? "" : "warn"}`} style={{ marginBottom: 14 }}>
          {eligCount === 0
            ? "No PF/ESI-covered employees were found in the main employee table."
            : genCount > 0
              ? `Generated ${genCount} PF/ESI ${genCount === 1 ? "employee" : "employees"} into the HR table${skipCount ? ` (${skipCount} already in HR were kept unchanged)` : ""}.`
              : `All ${eligCount} eligible PF/ESI ${eligCount === 1 ? "employee is" : "employees are"} already in the HR table (existing HR edits were kept unchanged).`}
        </div>
      )}
      <section className="panel">
        <div className="panel-h">
          <form className="toolbar" style={{ flex: 1 }}>
            <div style={{ position: "relative", width: 300 }}>
              <span style={{ position: "absolute", left: 11, top: 10, color: "var(--s4)" }}><Icon name="search" size={16} /></span>
              <input className="input" name="q" defaultValue={q} placeholder="Search name, code or department" style={{ paddingLeft: 34 }} />
              <input type="hidden" name="show" value={show} />
            </div>
            <div className="seg">
              <Link className={show === "active" ? "on" : ""} href={`?show=active&q=${encodeURIComponent(q)}`}>Active {active}</Link>
              <Link className={show === "left" ? "on" : ""} href={`?show=left&q=${encodeURIComponent(q)}`}>Left {left}</Link>
              <Link className={show === "all" ? "on" : ""} href={`?show=all&q=${encodeURIComponent(q)}`}>All</Link>
            </div>
          </form>
          {missing > 0 && <span className="chip o">{missing} missing UAN</span>}
        </div>
        {employees.length === 0 ? (
          <div className="empty">
            <b>{q ? "No employee matches that search" : isHr ? "No HR employees generated yet" : "No employees yet"}</b>
            {q ? (
              "Try a shorter name or the employee code."
            ) : isHr ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 6 }}>
                <span>Click Generate Employee to copy PF/ESI-covered employees from the main table without affecting main records.</span>
                <form action={generateEmployeesAction}><button className="btn p">Generate Employee</button></form>
              </div>
            ) : (
              "Add one, or import your list from Excel using the template."
            )}
          </div>
        ) : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr><th>Code</th><th>Name</th><th>Department</th><th>Designation</th><th>UAN</th><th>ESI IP</th><th className="r">Gross / month</th><th>PF/ESI</th></tr></thead>
            <tbody>
              {employees.map((e) => {
                const s = e.salaries[0];
                const gross = s ? s.basic + s.da + s.hra + s.conveyance + s.otherAllowance : 0;
                return (
                  <tr key={e.id}>
                    <td><span className="code">{e.empCode}</span></td>
                    <td><Link className="row-link" href={`/employees/${e.id}`}>{e.name}</Link>{!e.active && <span className="chip g" style={{ marginLeft: 8 }}>Left</span>}</td>
                    <td>{e.department ?? "—"}</td><td>{e.designation ?? "—"}</td>
                    <td className="t">{e.uan ?? (!e.pfEsiCovered ? "—" : <span className="chip o">Missing</span>)}</td>
                    <td className="t">{e.esiIp ?? "—"}</td>
                    <td className="t r">{gross ? "₹" + gross.toLocaleString("en-IN") : <span className="chip y">No salary</span>}</td>
                    <td>{e.pfEsiCovered ? <span className="chip">Covered</span> : <span className="chip g">Not covered</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
