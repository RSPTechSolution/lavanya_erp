import Link from "@/components/Link";
import { requireAdmin } from "@/lib/session";
import { getT } from "@/i18n/server";
import { ymd } from "@/lib/format";
import ImportForm from "./ImportForm";

export default async function AttendanceImportPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAdmin();
  const { t } = await getT();
  const { month } = await searchParams;
  return (
    <>
      <div className="ph-head"><div><h1>{t("att.import")}</h1><div className="sub"><Link href="/attendance">{t("nav.attendance")}</Link> · {t("att.pdfImportSub")}</div></div></div>
      <ImportForm month={/^20\d{2}-(0[1-9]|1[0-2])$/.test(month ?? "") ? month! : ymd(new Date()).slice(0, 7)} />
    </>
  );
}
