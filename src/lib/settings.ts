import { prisma } from "./db";

export const DEFAULT_SETTINGS: Record<string, string> = {
  "pf.rate": "0.12",
  "pf.ceiling": "15000",
  "eps.rate": "0.0833",
  "esi.empRate": "0.0075",
  "esi.erRate": "0.0325",
  "esi.ceiling": "21000",
  "esi.includeOT": "false",
  "lwf.employee": "5",
  "lwf.employer": "20",
  "payroll.dayBasis": "MONTH",
  "attendance.weeklyOff": "0",
  "company.name": "Lavanya International",
  "company.address": "",
  "company.pfCode": "",
  "company.esiCode": "",
  "ui.language": "en",
  "slip.language": "en",
};

export async function getSettingsMap(): Promise<Record<string, string>> {
  const rows = await prisma.setting.findMany();
  const map = { ...DEFAULT_SETTINGS };
  for (const r of rows) map[r.key] = r.value;
  return map;
}

export async function getSetting(key: string): Promise<string> {
  return (await getSettingsMap())[key] ?? "";
}
