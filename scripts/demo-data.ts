// Fills a separate demo database for screenshots. Run with DATABASE_URL=file:./demo.db. Never point this at dev.db.
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { rebuildDays } from "@/lib/attendance/rebuild";
import { createOrRefreshRun, finalizeRun } from "@/lib/payroll/run";

const people: [string, string, string, number][] = [
  ["1012", "Harjeet Kaur", "Packing", 11200],
  ["1015", "Manpreet Kaur", "Quality", 12500],
  ["1021", "Rajesh Kumar", "Forging", 14800],
  ["1024", "Sukhwinder Singh", "Stores", 10400],
  ["1030", "Amandeep Kaur", "Dispatch", 10900],
  ["1033", "Gurpreet Singh", "Forging", 15600],
  ["1036", "Navdeep Sharma", "Grinding", 12100],
  ["1041", "Balwinder Singh", "Forging", 13300],
  ["1044", "Paramjit Kaur", "Packing", 9800],
  ["1047", "Karan Mehta", "Grinding", 11700],
  ["1052", "Ravinder Pal", "Painting", 10200],
  ["1058", "Jaspreet Singh", "Stores", 9900],
  ["1060", "Mohit Verma", "Painting", 10600],
  ["1063", "Simranjeet Kaur", "Quality", 18900],
];

const uncovered: [string, string, string, number][] = [
  ["2001", "Ramesh Yadav", "Forging", 9500],
  ["2002", "Sunil Kumar", "Grinding", 9200],
  ["2003", "Baljit Singh", "Packing", 8800],
  ["2004", "Pooja Rani", "Packing", 8600],
  ["2005", "Vikram Thakur", "Dispatch", 9800],
  ["2006", "Lakhwinder Singh", "Forging", 10100],
  ["2007", "Anil Sharma", "Accounts", 24000],
  ["2008", "Deepak Arora", "Sales", 28000],
];

const at = (d: string, t: string) => new Date(`${d}T${t}:00`);

async function main() {
  if (!process.env.DATABASE_URL?.includes("demo")) throw new Error("Point DATABASE_URL at demo.db");
  await prisma.user.update({ where: { username: "admin" }, data: { mustChangePassword: false, name: "Admin" } });
  await prisma.user.upsert({ where: { username: "hr" }, create: { name: "Neha", username: "hr", passwordHash: await bcrypt.hash("hr12345", 10), role: "HR" }, update: {} });
  await prisma.device.upsert({ where: { serial: "CQZ7232460081" }, create: { serial: "CQZ7232460081", name: "Main gate", enabled: true, lastSeen: new Date(), unmappedPins: "88" }, update: { lastSeen: new Date() } });

  const emps = [];
  for (const [i, [code, name, dept, basic]] of people.entries()) {
    const e = await prisma.employee.create({
      data: { empCode: code, name, department: dept, designation: "Operator", deviceUserId: code, doj: new Date("2023-04-01"),
        uan: i === 3 || i === 9 ? null : `1012${String(34567800 + i)}`, esiIp: i === 9 ? null : `69000${String(12345 + i)}`,
        salaries: { create: { effectiveFrom: new Date("2023-04-01"), basic, da: 0, hra: Math.round(basic * 0.1), conveyance: 800, otRatePerHour: 70 } } },
    });
    emps.push(e);
  }
  for (const [code, name, dept, basic] of uncovered) {
    emps.push(await prisma.employee.create({
      data: { empCode: code, name, department: dept, designation: basic > 20000 ? "Executive" : "Helper", deviceUserId: code, doj: new Date("2024-06-01"),
        pfEsiCovered: false, pfApplicable: false, esiApplicable: false,
        salaries: { create: { effectiveFrom: new Date("2024-06-01"), basic, hra: Math.round(basic * 0.1), conveyance: 800, otRatePerHour: 60 } } },
    }));
  }
  // A leaver: worked until mid-November, so the November run includes a part month.
  const leaver = await prisma.employee.create({
    data: { empCode: "1070", name: "Harpreet Gill", department: "Grinding", designation: "Operator", deviceUserId: "1070", doj: new Date("2022-01-10"), dol: new Date("2026-11-14"), active: false,
      uan: "101234567999", esiIp: "6900099999", salaries: { create: { effectiveFrom: new Date("2022-01-10"), basic: 11500, hra: 1150, conveyance: 800 } } },
  });
  await prisma.holiday.createMany({ data: [
    { date: "2026-11-05", name: "Guru Nanak Jayanti" },
    { date: "2026-12-25", name: "Christmas" },
  ] });
  await prisma.loan.create({ data: { employeeId: emps[16].id, type: "ADVANCE", amount: 3000, emi: 3000, startMonth: "2026-12", balance: 3000, remarks: "Festival advance" } });
  await prisma.loan.create({ data: { employeeId: emps[2].id, type: "LOAN", amount: 60000, emi: 5000, startMonth: "2026-10", balance: 50000 } });
  await prisma.loan.create({ data: { employeeId: emps[7].id, type: "ADVANCE", amount: 8000, emi: 4000, startMonth: "2026-11", balance: 8000 } });

  for (let day = 1; day <= 30; day++) {
    const d = `2026-11-${String(day).padStart(2, "0")}`;
    if (new Date(`${d}T12:00:00`).getDay() === 0) continue;
    for (const [i, e] of emps.entries()) {
      if ((day + i) % 17 === 0) continue; // the odd absence
      const late = (day * 7 + i) % 9 === 0 ? 18 : (i % 4);
      await prisma.punch.createMany({ data: [
        { employeeId: e.id, timestamp: at(d, `08:${String(55 + (late % 5)).padStart(2, "0")}`), source: "DEVICE", deviceSerial: "CQZ7232460081" },
        { employeeId: e.id, timestamp: at(d, `17:0${i % 6}`), source: "DEVICE", deviceSerial: "CQZ7232460081" },
      ] });
    }
  }
  for (let day = 1; day <= 14; day++) {
    const d = `2026-11-${String(day).padStart(2, "0")}`;
    if (new Date(`${d}T12:00:00`).getDay() === 0) continue;
    await prisma.punch.createMany({ data: [
      { employeeId: leaver.id, timestamp: at(d, "08:58"), source: "DEVICE", deviceSerial: "CQZ7232460081" },
      { employeeId: leaver.id, timestamp: at(d, "17:02"), source: "DEVICE", deviceSerial: "CQZ7232460081" },
    ] });
  }
  await rebuildDays(leaver.id, "2026-11-01", "2026-11-14");
  const today: Record<number, string[]> = {
    14: ["08:56", "17:01"], 15: ["09:05", "17:30"], 16: ["08:59"], 17: ["08:50", "17:00"], 18: [], 19: ["09:00", "18:15"], 20: ["09:40", "17:10"], 21: ["09:02", "17:05"],
    0: ["09:21", "17:02"], 1: ["09:02"], 2: ["08:55", "18:30"], 3: [], 4: ["09:00", "13:10"], 5: ["08:52", "17:05"], 6: ["08:58", "17:01"],
    7: ["08:57"], 8: ["08:59", "17:03"], 9: ["09:16", "17:20"], 10: ["08:54", "17:00"], 11: ["09:11", "17:04"], 12: [], 13: ["08:50", "19:10"],
  };
  for (const [i, ts] of Object.entries(today)) {
    const e = emps[Number(i)];
    // 1-2 Dec: normal days, except one missed out-punch left open on the 2nd to fix in Exceptions.
    for (const d of ["2026-12-01", "2026-12-02"]) {
      const day = d === "2026-12-02" && Number(i) === 7 ? ["08:57"] : ["08:57", "17:03"];
      for (const t of day) await prisma.punch.create({ data: { employeeId: e.id, timestamp: at(d, t), source: "DEVICE", deviceSerial: "CQZ7232460081" } });
    }
    for (const t of ts) await prisma.punch.create({ data: { employeeId: e.id, timestamp: at("2026-12-03", t), source: "DEVICE", deviceSerial: "CQZ7232460081" } });
  }
  await prisma.shift.updateMany({ data: { otAllowed: true } });
  await prisma.shift.create({ data: { name: "Night", start: "21:00", end: "05:00", fullDayHours: 8, halfDayHours: 4, graceMinutes: 15, otAllowed: true, otAfterHours: 8 } });
  for (const e of emps) await rebuildDays(e.id, "2026-11-01", "2026-12-03");

  const admin = { id: 1, name: "Admin", role: "ADMIN" as const };
  const run = await createOrRefreshRun(2026, 11, admin);
  await finalizeRun(run.id, admin);
  console.log("demo ready");
}

main().finally(() => prisma.$disconnect());
