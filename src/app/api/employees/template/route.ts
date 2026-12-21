import { getSessionUser } from "@/lib/session";
import { buildEmployeeWorkbook } from "@/lib/excel/employees";

export async function GET() {
  if (!(await getSessionUser())) return new Response("Sign in first", { status: 401 });
  const buf = await buildEmployeeWorkbook([], { example: true });
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="employee-and-attendance-template.xlsx"`,
    },
  });
}
