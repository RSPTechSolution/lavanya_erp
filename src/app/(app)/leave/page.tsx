import { requireUser } from "@/lib/session";
import { getT } from "@/i18n/server";
import { prisma } from "@/lib/db";
import { listLeaveTypes } from "@/lib/leave/types";
import { LeaveTypeRow, type LeaveTypeView } from "./LeaveTypeRow";
import { RegisterDownload } from "./RegisterDownload";

export default async function LeavePage({ searchParams }: { searchParams: Promise<{ deleted?: string; days?: string }> }) {
  await requireUser();
  const { t } = await getT();
  const { deleted, days } = await searchParams;
  const types = await listLeaveTypes();
  const [a, h] = await Promise.all([
    prisma.attendanceDay.groupBy({ by: ["leaveTypeId"], where: { leaveTypeId: { not: null } }, _count: true }),
    prisma.hrAttendanceDay.groupBy({ by: ["leaveTypeId"], where: { leaveTypeId: { not: null } }, _count: true }),
  ]);
  const used = new Map<number, number>();
  for (const g of [...a, ...h]) used.set(g.leaveTypeId!, (used.get(g.leaveTypeId!) ?? 0) + g._count);
  const thisYear = new Date().getFullYear();
  const years = Array.from({ length: 6 }, (_, i) => thisYear + 1 - i);
  const rows: LeaveTypeView[] = types.map((x) => ({ ...x, used: used.get(x.id) ?? 0 }));
  return (
    <>
      <div className="ph-head">
        <div><h1>{t("leave.title")}</h1><div className="sub">{t("leave.sub")}</div></div>
      </div>
      {deleted && <div className="notice" role="status" style={{ marginBottom: 14 }}>{t("leave.deleted", { code: deleted, days: Number(days) || 0 })}</div>}
      <section className="panel">
        <div className="panel-h"><h2>{t("leave.typesTitle")}</h2><span className="m">{t("leave.hint")}</span></div>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr>
            <th>{t("leave.code")}</th><th>{t("leave.nameEn")}</th><th>{t("leave.nameHi")}</th><th>{t("leave.namePa")}</th>
            <th className="r">{t("leave.quota")}</th><th className="r">{t("leave.carry")}</th><th className="r">{t("leave.used")}</th><th />
          </tr></thead>
          <tbody>
            {rows.map((r) => <LeaveTypeRow key={`${r.id}-${r.code}-${r.quota}-${r.carryMax}`} type={r} />)}
            <LeaveTypeRow key={`new-${rows.length}`} type={null} />
          </tbody>
        </table></div>
      </section>
      <section className="panel" style={{ marginTop: 18 }}>
        <div className="panel-h"><h2>{t("leave.register")}</h2><span className="m">{t("leave.registerHint")}</span></div>
        <RegisterDownload years={years} current={thisYear} />
      </section>
    </>
  );
}
