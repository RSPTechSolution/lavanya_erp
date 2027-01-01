import Link from "@/components/Link";
import { getT } from "@/i18n/server";
import { dateIn } from "@/i18n";
import { listLeaveTypes, leaveName } from "@/lib/leave/types";
import { loadBalances, loadLeaveDays, type Side } from "@/lib/leave/balance";
import { AdjustLeave } from "./AdjustLeave";

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** One employee's leave for a year: each type's balance, the days taken, and the adjust form. */
export async function LeaveTab({ side, personId, year }: { side: Side; personId: number; year: number }) {
  const { lang, t } = await getT();
  const [types, balances, days] = await Promise.all([
    listLeaveTypes(),
    loadBalances(side, [personId], year),
    loadLeaveDays(side, [personId], `${year}-01-01`, `${year}-12-31`),
  ]);
  const mine = balances.get(personId) ?? new Map();
  const leaveDays = days.filter((d) => d.status === "L" || d.leaveTypeId != null);
  const groups = [...types.map((x) => ({ key: String(x.id), code: x.code, name: leaveName(x, lang), days: leaveDays.filter((d) => d.leaveTypeId === x.id) })),
    { key: "none", code: "L", name: t("leave.untypedShort"), days: leaveDays.filter((d) => d.leaveTypeId == null) }].filter((g) => g.days.length);
  return (
    <div className="leave-tab">
      <div className="leave-year seg" aria-label={t("leave.year", { year })}>
        <Link href={`?tab=leave&year=${year - 1}`} aria-label={t("leave.prevYear")}>‹ {year - 1}</Link>
        <span className="on">{year}</span>
        <Link href={`?tab=leave&year=${year + 1}`} aria-label={t("leave.nextYear")}>{year + 1} ›</Link>
      </div>
      <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>{t("leave.typeCol")}</th><th className="r">{t("leave.carried")}</th><th className="r">{t("leave.quotaCol")}</th><th className="r">{t("leave.adjustedCol")}</th><th className="r">{t("leave.taken")}</th><th className="r">{t("leave.balance")}</th></tr></thead>
        <tbody>
          {types.map((x) => {
            const b = mine.get(x.id) ?? { opening: 0, quota: 0, adjusted: 0, taken: 0, balance: 0 };
            return (
              <tr key={x.id}>
                <td><span className="chip leave-code">{x.code}</span> <span style={{ marginLeft: 6 }}>{leaveName(x, lang)}</span></td>
                <td className="t r">{num(b.opening)}</td><td className="t r">{num(b.quota)}</td>
                <td className="t r">{b.adjusted ? (b.adjusted > 0 ? "+" : "") + num(b.adjusted) : "—"}</td>
                <td className="t r">{num(b.taken)}</td>
                <td className="t r"><b className={b.balance < 0 ? "chip r" : "bal"}>{num(b.balance)}</b></td>
              </tr>
            );
          })}
        </tbody>
      </table></div>
      <div className="leave-dates">
        <h3>{t("leave.datesTitle", { year })}</h3>
        {groups.length === 0 ? <p className="muted">{t("leave.noDates", { year })}</p> : groups.map((g) => (
          <div key={g.key} className="ld-row">
            <span className="ld-type"><span className="chip leave-code">{g.code}</span> {g.name}</span>
            <span className="ld-days">{g.days.map((d) => <span key={d.date} className="ld-day">{d.status === "HD" ? "½ " : ""}{dateIn(lang, `${d.date}T00:00:00`)}</span>)}</span>
          </div>
        ))}
      </div>
      {types.length > 0 && <AdjustLeave employeeId={personId} year={year} types={types.map((x) => ({ id: x.id, code: x.code, name: leaveName(x, lang) }))} side={t(side === "HR" ? "leave.sideHr" : "leave.sideAdmin")} />}
    </div>
  );
}
