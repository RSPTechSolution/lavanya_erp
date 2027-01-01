"use client";
import { useState } from "react";
import { useT } from "@/i18n/client";
import { monthNames } from "@/i18n";

export function RegisterDownload({ years, current }: { years: number[]; current: number }) {
  const { lang, t } = useT();
  const [year, setYear] = useState(current);
  const [month, setMonth] = useState("");
  const q = `year=${year}${month ? `&month=${month}` : ""}`;
  return (
    <div className="lr-dl">
      <label className="field"><span>{t("leave.periodYear")}</span>
        <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      <label className="field"><span>{t("leave.periodMonth")}</span>
        <select value={month} onChange={(e) => setMonth(e.target.value)}>
          <option value="">{t("leave.wholeYear")}</option>
          {monthNames(lang).map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </label>
      <div className="lr-btns">
        <a className="btn" href={`/api/reports/leave/register.xlsx?${q}`}>Excel</a>
        <a className="btn" href={`/api/reports/leave/register.pdf?${q}`}>PDF</a>
      </div>
    </div>
  );
}
