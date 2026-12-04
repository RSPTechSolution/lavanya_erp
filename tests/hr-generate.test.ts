import { describe, it, expect, beforeEach } from "vitest";
import { prisma } from "@/lib/db";
import { generateHrEmployees } from "@/lib/hr/generate";
import { getHrAttendanceDays, getHrMissedPunches, rebuildHrDays } from "@/lib/hr/attendance";
import { createOrRefreshHrRun, finalizeHrRun, setHrOtherDeduction } from "@/lib/hr/payroll";
import { applyEmployeeImport } from "@/lib/excel/applyImport";
import { buildEmployeeWorkbook, parseEmployeeWorkbook } from "@/lib/excel/employees";
import { makeEmployee, HR } from "./helpers";

beforeEach(async () => {
  await prisma.hrLoanRepayment.deleteMany();
  await prisma.hrPayslip.deleteMany();
  await prisma.hrPayrollRun.deleteMany();
  await prisma.hrLoan.deleteMany();
  await prisma.hrAttendanceDay.deleteMany();
  await prisma.hrPunch.deleteMany();
  await prisma.hrSalaryStructure.deleteMany();
  await prisma.hrEmployee.deleteMany();
});

describe("generateHrEmployees", () => {
  it("generates only PF/ESI-eligible employees into HrEmployee and copies salaries and open loans", async () => {
    await prisma.employee.updateMany({ data: { pfEsiCovered: false } });

    const eligible = await makeEmployee({ empCode: "HRG-01", name: "Covered Worker", pfEsiCovered: true, uan: "100111222333" });
    await prisma.salaryStructure.create({ data: { employeeId: eligible.id, effectiveFrom: new Date("2025-01-01"), basic: 12000, da: 1000, hra: 2000 } });
    await prisma.loan.create({ data: { employeeId: eligible.id, type: "LOAN", amount: 5000, emi: 500, startMonth: "2026-01", balance: 5000 } });

    await makeEmployee({ empCode: "HRG-02", name: "Not Covered", pfEsiCovered: false });
    const neither = await makeEmployee({ empCode: "HRG-03", name: "Neither Flag", pfEsiCovered: true });
    await prisma.employee.update({ where: { id: neither.id }, data: { pfApplicable: false, esiApplicable: false } });

    const res = await generateHrEmployees(HR.id);
    expect(res.created).toBe(1);
    expect(res.totalEligible).toBe(1);

    const hrList = await prisma.hrEmployee.findMany({ include: { salaries: true, loans: true } });
    expect(hrList).toHaveLength(1);
    expect(hrList[0].sourceEmployeeId).toBe(eligible.id);
    expect(hrList[0].empCode).toBe("HRG-01");
    expect(hrList[0].salaries).toHaveLength(1);
    expect(hrList[0].salaries[0].basic).toBe(12000);
    expect(hrList[0].loans).toHaveLength(1);
    expect(hrList[0].loans[0].balance).toBe(5000);
  });

  it("preserves HR edits when Generate Employee is run again", async () => {
    await prisma.employee.updateMany({ data: { pfEsiCovered: false } });
    const e1 = await makeEmployee({ empCode: "HRG-10", name: "Original Name", pfEsiCovered: true });
    await generateHrEmployees(HR.id);

    await prisma.hrEmployee.update({ where: { sourceEmployeeId: e1.id }, data: { name: "HR Edited Name", uan: "100999888777" } });

    const e2 = await makeEmployee({ empCode: "HRG-11", name: "Second Worker", pfEsiCovered: true });
    const res = await generateHrEmployees(HR.id);
    expect(res.created).toBe(1);
    expect(res.skipped).toBe(1);

    const hr1 = await prisma.hrEmployee.findUniqueOrThrow({ where: { sourceEmployeeId: e1.id } });
    expect(hr1.name).toBe("HR Edited Name");
    expect(hr1.uan).toBe("100999888777");
    expect((await prisma.employee.findUniqueOrThrow({ where: { id: e1.id } })).name).toBe("Original Name");
    expect(await prisma.hrEmployee.findUnique({ where: { sourceEmployeeId: e2.id } })).not.toBeNull();
  });
});

describe("HR isolation from main tables", () => {
  it("HR attendance fix, HR payroll run, and HR Excel import never mutate main tables", async () => {
    await prisma.employee.updateMany({ data: { pfEsiCovered: false } });
    const main = await makeEmployee({ empCode: "ISO-01", name: "Main Worker", pfEsiCovered: true });
    await prisma.salaryStructure.create({ data: { employeeId: main.id, effectiveFrom: new Date("2025-01-01"), basic: 10000 } });
    const mainLoan = await prisma.loan.create({ data: { employeeId: main.id, type: "LOAN", amount: 6000, emi: 500, startMonth: "2032-02", balance: 6000 } });
    await prisma.punch.create({ data: { employeeId: main.id, timestamp: new Date("2032-02-02T09:00:00"), source: "DEVICE" } });
    await prisma.attendanceDay.create({
      data: { employeeId: main.id, date: "2032-02-02", inTime: new Date("2032-02-02T09:00:00"), status: "MP" },
    });

    await generateHrEmployees(HR.id);
    const hrEmp = await prisma.hrEmployee.findUniqueOrThrow({ where: { sourceEmployeeId: main.id } });

    // Before HR edits, HR sees main missed punch via live read-through
    expect((await getHrMissedPunches([hrEmp])).map((d) => d.date)).toEqual(["2032-02-02"]);

    // HR fixes the missed punch in HrPunch / HrAttendanceDay
    await prisma.hrPunch.create({ data: { hrEmployeeId: hrEmp.id, timestamp: new Date("2032-02-02T17:30:00"), source: "MANUAL", createdBy: HR.id } });
    await rebuildHrDays(hrEmp.id, "2032-02-02", "2032-02-02");

    expect(await getHrMissedPunches([hrEmp])).toEqual([]);
    const hrDays = await getHrAttendanceDays([hrEmp], { date: "2032-02-02" });
    expect(hrDays[0].status).toBe("P");
    // Main attendance day stays MP
    expect((await prisma.attendanceDay.findUniqueOrThrow({ where: { employeeId_date: { employeeId: main.id, date: "2032-02-02" } } })).status).toBe("MP");

    // HR runs and finalizes HR payroll with custom otherDeduction
    const run = await createOrRefreshHrRun(2032, 2, HR);
    await setHrOtherDeduction(run.id, hrEmp.id, 200, HR);
    await finalizeHrRun(run.id, HR);

    const hrLoan = await prisma.hrLoan.findFirstOrThrow({ where: { hrEmployeeId: hrEmp.id } });
    expect(hrLoan.balance).toBeLessThan(6000);
    // Main loan & main payroll runs remain completely untouched
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: mainLoan.id } })).balance).toBe(6000);
    expect(await prisma.payrollRun.findUnique({ where: { year_month: { year: 2032, month: 2 } } })).toBeNull();

    // HR Excel import updates only HrEmployee / HrSalaryStructure
    const buf = await buildEmployeeWorkbook([
      { empCode: "ISO-01", name: "Imported HR Name", pfEsiCovered: true, pfApplicable: true, esiApplicable: true, salary: { basic: 14000, da: 0, hra: 0, conveyance: 0, otherAllowance: 0 } },
    ]);
    const { rows, errors } = await parseEmployeeWorkbook(buf);
    expect(errors).toEqual([]);
    await applyEmployeeImport(rows, HR);

    expect((await prisma.hrEmployee.findUniqueOrThrow({ where: { id: hrEmp.id } })).name).toBe("Imported HR Name");
    expect((await prisma.employee.findUniqueOrThrow({ where: { id: main.id } })).name).toBe("Main Worker");
  });
});
