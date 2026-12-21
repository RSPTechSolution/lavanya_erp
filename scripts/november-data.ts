// Fresh November 2026 data for the practice database: 50 employees (25 PF/ESI covered), full month of punches.
// Wipes every data table first, keeping only the admin and hr logins, settings and shifts.
//   $env:DATABASE_URL="file:./demo.db"; npx tsx scripts/november-data.ts
// Refuses to run against any database whose name does not contain "demo".
import { prisma } from "@/lib/db";
import { rebuildDays } from "@/lib/attendance/rebuild";

const SERIAL = "CQZ7232460081";
const MONTH = "2026-11";
const HOLIDAYS: Record<string, string> = { "2026-11-09": "Vishwakarma Day", "2026-11-24": "Guru Nanak Gurpurab" };

// ---------- deterministic randomness, so a rerun gives the same month ----------
let seed = 20261101;
function rnd() {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const chance = (p: number) => rnd() < p;
const digits = (n: number) => Array.from({ length: n }, () => int(0, 9)).join("");
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

// ---------- the people ----------
type Kind = "WORKER" | "STAFF" | "CONTRACT";
type P = { name: string; father: string; gender: "Male" | "Female"; dept: string; desig: string; kind: Kind; gross: number; night?: boolean; doj: string; dob: string; home: string };

const covered: P[] = [
  { name: "Gurpreet Singh", father: "Jaswant Singh", gender: "Male", dept: "Forging", desig: "Hammer Operator", kind: "WORKER", gross: 17400, doj: "2016-03-14", dob: "1986-07-22", home: "H.No. 214, Basti Sheikh, Jalandhar" },
  { name: "Rajesh Kumar", father: "Ram Prasad", gender: "Male", dept: "Forging", desig: "Hammer Operator", kind: "WORKER", gross: 16900, night: true, doj: "2018-08-01", dob: "1989-01-15", home: "Basti Bawa Khel, Jalandhar" },
  { name: "Balwinder Singh", father: "Kartar Singh", gender: "Male", dept: "Forging", desig: "Forging Operator", kind: "WORKER", gross: 16200, doj: "2019-02-11", dob: "1984-11-03", home: "Vill. Kingra, Distt. Jalandhar" },
  { name: "Manoj Yadav", father: "Shiv Narayan Yadav", gender: "Male", dept: "Forging", desig: "Forging Operator", kind: "WORKER", gross: 15100, night: true, doj: "2021-06-21", dob: "1993-04-09", home: "Sant Nagar, Basti Sheikh, Jalandhar" },
  { name: "Sukhwinder Singh", father: "Gurdev Singh", gender: "Male", dept: "Grinding", desig: "Grinder", kind: "WORKER", gross: 15800, doj: "2017-09-04", dob: "1987-02-28", home: "Ladhewali Road, Jalandhar" },
  { name: "Navdeep Sharma", father: "Sat Pal Sharma", gender: "Male", dept: "Grinding", desig: "Grinder", kind: "WORKER", gross: 14900, doj: "2020-01-13", dob: "1995-12-17", home: "Ram Nagar, Jalandhar" },
  { name: "Pawan Kumar", father: "Mohan Lal", gender: "Male", dept: "Grinding", desig: "Surface Grinder", kind: "WORKER", gross: 15300, doj: "2019-10-07", dob: "1991-06-05", home: "Kartarpur, Distt. Jalandhar" },
  { name: "Jagdish Prasad", father: "Bhola Prasad", gender: "Male", dept: "Grinding", desig: "Grinder", kind: "WORKER", gross: 14600, doj: "2022-04-18", dob: "1990-03-30", home: "Basti Danishmandan, Jalandhar" },
  { name: "Harpal Singh", father: "Bachan Singh", gender: "Male", dept: "Heat Treatment", desig: "Furnace Operator", kind: "WORKER", gross: 16700, night: true, doj: "2015-07-01", dob: "1982-09-12", home: "Vill. Raipur Rasulpur, Distt. Jalandhar" },
  { name: "Amit Kumar", father: "Raj Kumar", gender: "Male", dept: "Heat Treatment", desig: "Hardening Operator", kind: "WORKER", gross: 15400, doj: "2021-01-04", dob: "1994-08-21", home: "Guru Gobind Singh Avenue, Jalandhar" },
  { name: "Karan Mehta", father: "Vinod Mehta", gender: "Male", dept: "CNC Machining", desig: "CNC Operator", kind: "WORKER", gross: 18600, doj: "2020-07-15", dob: "1996-02-14", home: "Model Town, Jalandhar" },
  { name: "Lovepreet Singh", father: "Kulwant Singh", gender: "Male", dept: "CNC Machining", desig: "CNC Operator", kind: "WORKER", gross: 17200, night: true, doj: "2022-02-01", dob: "1998-10-25", home: "Adampur, Distt. Jalandhar" },
  { name: "Rohit Saini", father: "Satish Saini", gender: "Male", dept: "CNC Machining", desig: "VMC Operator", kind: "WORKER", gross: 16800, doj: "2023-05-08", dob: "1999-05-19", home: "Sodal Nagar, Jalandhar" },
  { name: "Ravinder Pal", father: "Hans Raj", gender: "Male", dept: "Polishing", desig: "Polisher", kind: "WORKER", gross: 14300, doj: "2018-11-19", dob: "1988-12-01", home: "Nakodar Road, Jalandhar" },
  { name: "Sunita Devi", father: "Ramesh Chand (husband)", gender: "Female", dept: "Polishing", desig: "Buffing Operator", kind: "WORKER", gross: 13600, doj: "2021-09-13", dob: "1990-07-07", home: "Basti Nau, Jalandhar" },
  { name: "Mohit Verma", father: "Prem Verma", gender: "Male", dept: "Polishing", desig: "Polisher", kind: "WORKER", gross: 13900, doj: "2024-03-04", dob: "2000-01-23", home: "Sant Nagar, Jalandhar" },
  { name: "Jaspreet Singh", father: "Avtar Singh", gender: "Male", dept: "Painting", desig: "Spray Painter", kind: "WORKER", gross: 14800, doj: "2019-05-20", dob: "1992-04-16", home: "Vill. Jandiala, Distt. Jalandhar" },
  { name: "Deepak Arora", father: "Krishan Arora", gender: "Male", dept: "Painting", desig: "Powder Coating Operator", kind: "WORKER", gross: 14400, doj: "2022-08-22", dob: "1997-09-09", home: "Krishna Nagar, Jalandhar" },
  { name: "Tarsem Lal", father: "Chanan Ram", gender: "Male", dept: "Assembly", desig: "Fitter", kind: "WORKER", gross: 15900, doj: "2016-12-05", dob: "1981-03-11", home: "Basti Guzan, Jalandhar" },
  { name: "Vikas Thakur", father: "Kishore Thakur", gender: "Male", dept: "Assembly", desig: "Fitter", kind: "WORKER", gross: 15200, doj: "2020-10-12", dob: "1993-11-27", home: "Ram Nagar, Jalandhar" },
  { name: "Harjeet Kaur", father: "Surjit Singh", gender: "Female", dept: "Packing", desig: "Packer", kind: "WORKER", gross: 13200, doj: "2019-04-01", dob: "1991-08-13", home: "Basti Sheikh, Jalandhar" },
  { name: "Paramjit Kaur", father: "Joginder Singh (husband)", gender: "Female", dept: "Packing", desig: "Packer", kind: "WORKER", gross: 13100, doj: "2020-06-15", dob: "1985-05-02", home: "Vill. Kingra, Distt. Jalandhar" },
  { name: "Pooja Rani", father: "Darshan Lal", gender: "Female", dept: "Packing", desig: "Packer", kind: "WORKER", gross: 12900, doj: "2026-11-16", dob: "2002-02-18", home: "Basti Bawa Khel, Jalandhar" },
  { name: "Manpreet Kaur", father: "Harbhajan Singh", gender: "Female", dept: "Quality", desig: "QC Inspector", kind: "WORKER", gross: 17800, doj: "2018-01-08", dob: "1992-10-04", home: "Model Town, Jalandhar" },
  { name: "Arun Sharma", father: "Ved Parkash Sharma", gender: "Male", dept: "Quality", desig: "QC Inspector", kind: "WORKER", gross: 17100, doj: "2021-11-01", dob: "1995-06-28", home: "Guru Teg Bahadur Nagar, Jalandhar" },
];

const notCovered: P[] = [
  { name: "Rakesh Malhotra", father: "Sudesh Malhotra", gender: "Male", dept: "Production", desig: "Plant Head", kind: "STAFF", gross: 72000, doj: "2012-04-02", dob: "1974-06-19", home: "Defence Colony, Jalandhar" },
  { name: "Kuldeep Singh", father: "Mohinder Singh", gender: "Male", dept: "Production", desig: "Production Supervisor", kind: "STAFF", gross: 34500, doj: "2014-09-15", dob: "1980-12-08", home: "Urban Estate Phase 2, Jalandhar" },
  { name: "Sandeep Kumar", father: "Om Parkash", gender: "Male", dept: "Production", desig: "Shift Supervisor", kind: "STAFF", gross: 29800, doj: "2017-03-20", dob: "1986-04-24", home: "Basti Sheikh, Jalandhar" },
  { name: "Simranjeet Kaur", father: "Balbir Singh", gender: "Female", dept: "Quality", desig: "Quality Manager", kind: "STAFF", gross: 46000, doj: "2015-06-01", dob: "1984-01-30", home: "Model Town, Jalandhar" },
  { name: "Anil Sharma", father: "Dina Nath Sharma", gender: "Male", dept: "Accounts", desig: "Accountant", kind: "STAFF", gross: 36500, doj: "2013-08-12", dob: "1978-10-15", home: "Lajpat Nagar, Jalandhar" },
  { name: "Ritika Bansal", father: "Naresh Bansal", gender: "Female", dept: "Accounts", desig: "Accounts Executive", kind: "STAFF", gross: 25500, doj: "2022-07-04", dob: "1997-03-06", home: "Green Park, Jalandhar" },
  { name: "Gaurav Khanna", father: "Ashok Khanna", gender: "Male", dept: "Sales", desig: "Sales Manager", kind: "STAFF", gross: 52000, doj: "2016-02-01", dob: "1983-08-17", home: "Model Town Extension, Jalandhar" },
  { name: "Harsh Vardhan", father: "Rajinder Kumar", gender: "Male", dept: "Sales", desig: "Sales Executive", kind: "STAFF", gross: 26000, doj: "2023-01-16", dob: "1996-11-11", home: "Shastri Nagar, Jalandhar" },
  { name: "Amandeep Kaur", father: "Jarnail Singh", gender: "Female", dept: "Sales", desig: "Export Coordinator", kind: "STAFF", gross: 28500, doj: "2021-04-05", dob: "1994-09-29", home: "Urban Estate Phase 1, Jalandhar" },
  { name: "Manish Gupta", father: "Shyam Sunder Gupta", gender: "Male", dept: "Stores", desig: "Store Incharge", kind: "STAFF", gross: 24800, doj: "2018-05-14", dob: "1987-07-03", home: "Basti Danishmandan, Jalandhar" },
  { name: "Inderjit Singh", father: "Sohan Singh", gender: "Male", dept: "Maintenance", desig: "Maintenance Engineer", kind: "STAFF", gross: 31500, doj: "2017-10-09", dob: "1985-02-12", home: "Vill. Pholriwal, Distt. Jalandhar" },
  { name: "Nitin Chopra", father: "Subhash Chopra", gender: "Male", dept: "Dispatch", desig: "Dispatch Incharge", kind: "STAFF", gross: 23800, doj: "2020-03-02", dob: "1990-05-21", home: "Gopal Nagar, Jalandhar" },
  { name: "Ramesh Yadav", father: "Lalji Yadav", gender: "Male", dept: "Forging", desig: "Helper", kind: "CONTRACT", gross: 12100, doj: "2024-02-12", dob: "1995-01-10", home: "Basti Bawa Khel, Jalandhar" },
  { name: "Sunil Kumar", father: "Bhagwan Das", gender: "Male", dept: "Grinding", desig: "Helper", kind: "CONTRACT", gross: 11900, doj: "2024-07-08", dob: "1998-03-15", home: "Sant Nagar, Jalandhar" },
  { name: "Raju Paswan", father: "Ram Vilas Paswan", gender: "Male", dept: "Forging", desig: "Helper", kind: "CONTRACT", gross: 11800, doj: "2025-01-20", dob: "1999-08-02", home: "Basti Sheikh, Jalandhar" },
  { name: "Baljit Singh", father: "Gurmail Singh", gender: "Male", dept: "Dispatch", desig: "Loader", kind: "CONTRACT", gross: 11600, doj: "2023-09-11", dob: "1992-12-20", home: "Vill. Kingra, Distt. Jalandhar" },
  { name: "Shankar Mahto", father: "Kishun Mahto", gender: "Male", dept: "Dispatch", desig: "Loader", kind: "CONTRACT", gross: 11600, doj: "2024-11-04", dob: "1997-06-14", home: "Basti Nau, Jalandhar" },
  { name: "Dinesh Kumar", father: "Ram Saran", gender: "Male", dept: "Dispatch", desig: "Loader", kind: "CONTRACT", gross: 11500, doj: "2025-06-02", dob: "2001-04-27", home: "Ram Nagar, Jalandhar" },
  { name: "Kamla Devi", father: "Shiv Charan (husband)", gender: "Female", dept: "Admin", desig: "Housekeeping", kind: "CONTRACT", gross: 11200, doj: "2022-10-17", dob: "1983-09-05", home: "Basti Guzan, Jalandhar" },
  { name: "Rani", father: "Pappu Ram (husband)", gender: "Female", dept: "Admin", desig: "Housekeeping", kind: "CONTRACT", gross: 11200, doj: "2025-03-10", dob: "1988-02-11", home: "Basti Sheikh, Jalandhar" },
  { name: "Gurnam Singh", father: "Piara Singh", gender: "Male", dept: "Security", desig: "Security Guard", kind: "CONTRACT", gross: 12800, doj: "2021-08-02", dob: "1972-05-16", home: "Vill. Jandiala, Distt. Jalandhar" },
  { name: "Hari Om", father: "Ram Kishan", gender: "Male", dept: "Security", desig: "Security Guard", kind: "CONTRACT", gross: 12800, night: true, doj: "2023-12-04", dob: "1976-10-30", home: "Basti Danishmandan, Jalandhar" },
  { name: "Sarabjit Singh", father: "Tarlok Singh", gender: "Male", dept: "Admin", desig: "Driver", kind: "CONTRACT", gross: 14500, doj: "2019-07-22", dob: "1980-08-08", home: "Kartarpur, Distt. Jalandhar" },
  { name: "Mukesh Kumar", father: "Babu Lal", gender: "Male", dept: "Admin", desig: "Canteen Cook", kind: "CONTRACT", gross: 12300, doj: "2022-05-09", dob: "1979-11-19", home: "Sant Nagar, Jalandhar" },
  { name: "Sonu", father: "Mahesh Prasad", gender: "Male", dept: "Admin", desig: "Canteen Helper", kind: "CONTRACT", gross: 11300, doj: "2025-08-18", dob: "2003-01-07", home: "Basti Bawa Khel, Jalandhar" },
];

// Salary split the way a Punjab tools unit pays it. Workers' gross stays under the ESI ceiling of 21,000.
function split(p: P) {
  if (p.kind === "STAFF") {
    const basic = Math.round((p.gross * 0.5) / 100) * 100;
    const hra = Math.round((basic * 0.4) / 100) * 100;
    const conveyance = 1600;
    return { basic, da: 0, hra, conveyance, otherAllowance: p.gross - basic - hra - conveyance, otRatePerHour: 0 };
  }
  const conveyance = 800;
  const hra = Math.round(((p.gross - conveyance) / 1.1) * 0.1);
  const basic = p.gross - conveyance - hra;
  return { basic, da: 0, hra, conveyance, otherAllowance: 0, otRatePerHour: Math.round((2 * basic) / 26 / 8) };
}

// ---------- identity numbers in the shapes the authorities issue ----------
const banks = [
  { name: "Punjab National Bank", ifsc: ["PUNB0012300", "PUNB0450700", "PUNB0158900"], len: 16, lead: "0" },
  { name: "State Bank of India", ifsc: ["SBIN0001756", "SBIN0050323", "SBIN0010699"], len: 11, lead: "3" },
  { name: "HDFC Bank", ifsc: ["HDFC0000307", "HDFC0002981"], len: 14, lead: "5" },
  { name: "Punjab & Sind Bank", ifsc: ["PSIB0000214", "PSIB0021102"], len: 14, lead: "0" },
  { name: "Bank of India", ifsc: ["BKID0006520"], len: 15, lead: "6" },
];
function pan(name: string) {
  const L = "ABCDEFGHJKLMNPRSTUVWXYZ";
  const surname = name.trim().split(/\s+/).pop()!.toUpperCase();
  return pick([...L]) + pick([...L]) + pick([...L]) + "P" + surname[0] + digits(4) + pick([...L]);
}
const aadhaar = () => String(int(2, 9)) + digits(11);
const mobile = () => pick(["98", "97", "94", "88", "81", "78", "70", "62"]) + digits(8);

// ---------- punches ----------
const at = (date: string, h: number, m: number, s = int(0, 59)) => new Date(`${date}T${pad(h)}:${pad(m)}:${pad(s)}`);
function addMin(d: Date, min: number) { return new Date(d.getTime() + min * 60_000); }
function nextDay(date: string) { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
const days = Array.from({ length: 30 }, (_, i) => `${MONTH}-${pad(i + 1)}`);
const isSunday = (d: string) => new Date(`${d}T12:00:00`).getDay() === 0;

async function wipe() {
  // children first; HR's separate tables are emptied too, so HR starts from "Generate employees"
  await prisma.hrPayslip.deleteMany(); await prisma.hrLoanRepayment.deleteMany(); await prisma.hrPayrollRun.deleteMany();
  await prisma.hrLoan.deleteMany(); await prisma.hrAttendanceDay.deleteMany(); await prisma.hrPunch.deleteMany();
  await prisma.hrSalaryStructure.deleteMany(); await prisma.hrEmployee.deleteMany();
  await prisma.payslip.deleteMany(); await prisma.loanRepayment.deleteMany(); await prisma.payrollRun.deleteMany();
  await prisma.loan.deleteMany(); await prisma.attendanceDay.deleteMany(); await prisma.punch.deleteMany();
  await prisma.salaryStructure.deleteMany(); await prisma.employee.deleteMany(); await prisma.holiday.deleteMany();
  await prisma.deviceLog.deleteMany(); await prisma.deviceUser.deleteMany(); await prisma.deviceCommand.deleteMany(); await prisma.device.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.user.deleteMany({ where: { username: { notIn: ["admin", "hr"] } } });
  await prisma.$executeRawUnsafe(`DELETE FROM sqlite_sequence WHERE name NOT IN ('User','Shift','Setting')`);
}

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("demo")) throw new Error(`Refusing to wipe ${url || "(no DATABASE_URL)"}: point it at demo.db`);
  const admin = await prisma.user.findUniqueOrThrow({ where: { username: "admin" } });
  const hr = await prisma.user.findUniqueOrThrow({ where: { username: "hr" } });
  await wipe();

  const general = await prisma.shift.upsert({ where: { name: "General" }, update: { start: "09:00", end: "17:00", otAllowed: true }, create: { name: "General", start: "09:00", end: "17:00", otAllowed: true } });
  const night = await prisma.shift.upsert({ where: { name: "Night" }, update: {}, create: { name: "Night", start: "21:00", end: "05:00", otAllowed: true } });
  await prisma.holiday.createMany({ data: Object.entries(HOLIDAYS).map(([date, name]) => ({ date, name })) });

  // ---- employees ----
  const all = [...covered.map((p) => ({ p, cov: true })), ...notCovered.map((p) => ({ p, cov: false }))];
  // codes in joining order, as a real register would have them
  const byJoin = [...all].sort((a, b) => a.p.doj.localeCompare(b.p.doj));
  const made: { id: number; p: P; cov: boolean; code: string; face: boolean }[] = [];
  let member = 1180;
  for (const [i, { p, cov }] of byJoin.entries()) {
    const code = String(1001 + i);
    const bank = pick(banks);
    const s = split(p);
    const newJoiner = p.doj >= "2026-11-01";
    member += int(3, 40);
    const e = await prisma.employee.create({
      data: {
        empCode: code, name: p.name, fatherName: p.father, gender: p.gender, dob: new Date(p.dob), doj: new Date(p.doj),
        department: p.dept, designation: p.desig, mobile: mobile(), address: p.home + ", Punjab",
        bankName: bank.name, ifsc: pick(bank.ifsc), accountNo: bank.lead + digits(bank.len - 1),
        pan: p.kind === "STAFF" || chance(0.5) ? pan(p.name) : null, aadhaar: aadhaar(),
        // a November joiner's UAN and ESI number are still being generated
        uan: cov && !newJoiner ? "10" + pick(["0", "1"]) + digits(9) : null,
        pfNo: cov && !newJoiner ? `PBJAL0045217000${pad(member, 7)}` : null,
        esiIp: cov && !newJoiner ? "13" + digits(8) : null,
        pfEsiCovered: cov, pfApplicable: cov, esiApplicable: cov,
        deviceUserId: code, shiftId: p.night ? night.id : general.id,
      },
    });
    // last April's increment: older hands have the earlier rate on record too
    const april = "2026-04-01";
    if (p.doj < "2025-04-01") {
      const old = split({ ...p, gross: Math.round((p.gross / 1.08) / 100) * 100 });
      await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date(p.doj), ...old } });
      await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date(april), ...s } });
    } else {
      await prisma.salaryStructure.create({ data: { employeeId: e.id, effectiveFrom: new Date(p.doj), ...s } });
    }
    made.push({ id: e.id, p, cov, code, face: chance(0.7) });
  }

  // ---- who is away when ----
  const away = new Map<string, { kind: "LEAVE" | "ABSENT"; note: string }>(); // `${id}|${date}`
  const mark = (id: number, from: number, to: number, kind: "LEAVE" | "ABSENT", note: string) => { for (let d = from; d <= to; d++) away.set(`${id}|${MONTH}-${pad(d)}`, { kind, note }); };
  const find = (name: string) => made.find((m) => m.p.name === name)!;
  // went home to the village after Diwali
  mark(find("Manoj Yadav").id, 10, 14, "ABSENT", "");
  mark(find("Jagdish Prasad").id, 10, 13, "LEAVE", "Earned leave: Diwali, native place");
  mark(find("Raju Paswan").id, 10, 17, "ABSENT", "");
  mark(find("Shankar Mahto").id, 10, 12, "ABSENT", "");
  mark(find("Ramesh Yadav").id, 11, 12, "ABSENT", "");
  // planned leave
  mark(find("Simranjeet Kaur").id, 19, 20, "LEAVE", "Casual leave");
  mark(find("Anil Sharma").id, 26, 26, "LEAVE", "Casual leave");
  mark(find("Harjeet Kaur").id, 5, 6, "LEAVE", "Sick leave");
  mark(find("Gurpreet Singh").id, 27, 27, "LEAVE", "Casual leave: family wedding");
  mark(find("Navdeep Sharma").id, 17, 18, "ABSENT", "");

  const habits = new Map(made.map((m) => [m.id, { lateRate: m.p.kind === "STAFF" ? 0.06 : pick([0.03, 0.05, 0.08, 0.14]), sick: m.p.kind === "CONTRACT" ? 0.035 : 0.018 }]));
  const punches: { employeeId: number; timestamp: Date; source: "DEVICE" | "MANUAL"; deviceSerial: string | null; createdBy: number | null }[] = [];
  const leaves: { id: number; date: string; note: string }[] = [];
  const fixes: { id: number; date: string; t: Date }[] = [];
  const openMissed = new Set([`${find("Sunil Kumar").id}|2026-11-27`, `${find("Pawan Kumar").id}|2026-11-28`, `${find("Ravinder Pal").id}|2026-11-30`]);
  const fixedMissed = new Set([`${find("Karan Mehta").id}|2026-11-06`, `${find("Tarsem Lal").id}|2026-11-19`]);
  const halfDays = new Set([`${find("Paramjit Kaur").id}|2026-11-13`, `${find("Deepak Arora").id}|2026-11-21`, `${find("Ritika Bansal").id}|2026-11-25`, `${find("Baljit Singh").id}|2026-11-04`]);
  const sundayCrew = new Set(made.filter((m) => m.cov && ["Forging", "Packing", "Painting"].includes(m.p.dept) && !m.p.night).map((m) => m.id));

  for (const m of made) {
    const h = habits.get(m.id)!;
    const add = (t: Date, source: "DEVICE" | "MANUAL" = "DEVICE") => punches.push({ employeeId: m.id, timestamp: t, source, deviceSerial: source === "DEVICE" ? SERIAL : null, createdBy: source === "MANUAL" ? pick([admin.id, hr.id]) : null });
    for (const date of days) {
      if (date < m.p.doj) continue;
      const key = `${m.id}|${date}`;
      const sunday = isSunday(date);
      const holiday = !!HOLIDAYS[date];
      const guard = m.p.dept === "Security";
      const rush = date >= "2026-11-02" && date <= "2026-11-07"; // Diwali orders
      const monthEnd = date >= "2026-11-25" && date <= "2026-11-28"; // export container
      if (away.has(key)) { const a = away.get(key)!; if (a.kind === "LEAVE") leaves.push({ id: m.id, date, note: a.note }); continue; }
      if (sunday || holiday) {
        // guards cover every day; the Diwali rush pulled the forging and packing crew in on 1 Nov
        const works = guard || (date === "2026-11-01" && sundayCrew.has(m.id));
        if (!works) continue;
      } else if (chance(h.sick)) continue; // the odd unplanned absence

      if (m.p.night) {
        const inFix = chance(h.lateRate) ? at(date, 21, int(17, 40)) : pick([at(date, 20, int(42, 59)), at(date, 21, int(0, 12))]);
        add(inFix);
        if (openMissed.has(key)) continue;
        add(at(nextDay(date), 5, int(0, 14)));
        continue;
      }
      const staff = m.p.kind === "STAFF";
      const late = chance(h.lateRate);
      const inFix = late ? at(date, 9, int(17, 48)) : staff ? pick([at(date, 8, int(48, 59)), at(date, 9, int(0, 14))]) : at(date, 8, int(40, 59));
      add(inFix);
      if (chance(0.04)) add(addMin(inFix, 1)); // pressed twice; the app counts it once
      if (openMissed.has(key)) continue;
      let out: Date;
      if (halfDays.has(key)) out = at(date, 13, int(5, 40));
      else if (sunday) out = at(date, 17, int(20, 50));
      else if (!staff && m.p.kind === "WORKER" && (rush || monthEnd) && chance(0.75)) out = at(date, pick([19, 19, 20]), int(0, 45));
      else if (staff) out = chance(0.15) ? at(date, 18, int(10, 45)) : at(date, 17, int(5, 50));
      else out = at(date, 17, int(0, 14));
      if (fixedMissed.has(key)) { fixes.push({ id: m.id, date, t: at(date, 17, 0, 0) }); add(at(date, 17, 0, 0), "MANUAL"); continue; }
      add(out);
    }
  }
  for (let i = 0; i < punches.length; i += 500) await prisma.punch.createMany({ data: punches.slice(i, i + 500) });

  // ---- the machine's own record of every device punch ----
  const devPunches = punches.filter((p) => p.source === "DEVICE").sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  const code = new Map(made.map((m) => [m.id, m]));
  const seen = new Map<string, number>();
  const logs = devPunches.map((p) => {
    const m = code.get(p.employeeId)!;
    const t = p.timestamp;
    const ts = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
    const n = (seen.get(`${m.id}|${ts.slice(0, 10)}`) ?? 0) + 1;
    seen.set(`${m.id}|${ts.slice(0, 10)}`, n);
    return { serial: SERIAL, pin: m.code, timestamp: ts, status: n % 2 === 1 ? "0" : "1", verify: m.face ? "15" : "1", receivedAt: addMin(t, 0.1), processedAt: addMin(t, 0.1), employeeId: m.id };
  });
  for (let i = 0; i < logs.length; i += 500) await prisma.deviceLog.createMany({ data: logs.slice(i, i + 500) });
  const last = devPunches[devPunches.length - 1].timestamp;
  await prisma.device.create({ data: { serial: SERIAL, name: "Main gate", enabled: true, lastSeen: new Date(), lastPunchAt: last, clockOffset: 0, info: "eSSL X990 face+finger, ADMS push 2.4.1" } });
  await prisma.deviceUser.createMany({ data: made.map((m) => ({ serial: SERIAL, pin: m.code, name: m.p.name.slice(0, 24) })) });

  // ---- attendance days from the punches, as the app would make them ----
  for (const m of made) await rebuildDays(m.id, "2026-11-01", "2026-11-30");
  for (const l of leaves) {
    const by = pick([admin.id, hr.id]);
    const d = await prisma.attendanceDay.upsert({
      where: { employeeId_date: { employeeId: l.id, date: l.date } },
      create: { employeeId: l.id, date: l.date, status: "L", remarks: l.note, manualOverride: true, editedBy: by },
      update: { status: "L", remarks: l.note, manualOverride: true, editedBy: by },
    });
    await prisma.auditLog.create({ data: { userId: by, entity: "AttendanceDay", entityId: d.id, action: "UPDATE", changes: JSON.stringify({ status: { from: null, to: "L" }, remarks: l.note }), createdAt: new Date(`${l.date}T10:15:00`) } });
  }
  for (const f of fixes) {
    const p = await prisma.punch.findFirstOrThrow({ where: { employeeId: f.id, timestamp: f.t, source: "MANUAL" } });
    await prisma.auditLog.create({ data: { userId: p.createdBy, entity: "Punch", entityId: p.id, action: "CREATE", changes: JSON.stringify({ date: f.date, out: "17:00", remarks: "Forgot to punch out; confirmed by supervisor" }), createdAt: new Date(`${nextDay(f.date)}T09:40:00`) } });
  }

  // ---- loans and advances ----
  const loan = async (name: string, type: "LOAN" | "ADVANCE", amount: number, emi: number, startMonth: string, paidMonths: number, remarks: string) =>
    prisma.loan.create({ data: { employeeId: find(name).id, type, amount, emi, startMonth, balance: amount - emi * paidMonths, remarks, createdAt: new Date(`${startMonth}-01T11:00:00`) } });
  await loan("Rajesh Kumar", "LOAN", 50000, 5000, "2026-07", 4, "Daughter's school admission");
  await loan("Tarsem Lal", "LOAN", 30000, 3000, "2026-09", 2, "House repair");
  await loan("Kuldeep Singh", "LOAN", 60000, 6000, "2026-06", 5, "Medical, father's surgery");
  await loan("Sukhwinder Singh", "LOAN", 20000, 2500, "2026-10", 1, "Two-wheeler down payment");
  // Diwali advances, paid out on 30 Oct, recovered from November wages
  for (const [n, amt, emi] of [["Gurpreet Singh", 5000, 5000], ["Manoj Yadav", 4000, 2000], ["Harjeet Kaur", 3000, 3000], ["Ramesh Yadav", 3000, 1500], ["Jaspreet Singh", 4000, 4000], ["Shankar Mahto", 2500, 2500]] as const)
    await prisma.loan.create({ data: { employeeId: find(n).id, type: "ADVANCE", amount: amt, emi, startMonth: "2026-11", balance: amt, remarks: "Diwali advance", createdAt: new Date("2026-10-30T16:00:00") } });

  const count = async () => ({
    employees: await prisma.employee.count(), covered: await prisma.employee.count({ where: { pfEsiCovered: true } }),
    punches: await prisma.punch.count(), manualPunches: await prisma.punch.count({ where: { source: "MANUAL" } }),
    days: await prisma.attendanceDay.count(), leaves: await prisma.attendanceDay.count({ where: { status: "L" } }),
    missed: await prisma.attendanceDay.count({ where: { status: "MP" } }), halfDays: await prisma.attendanceDay.count({ where: { status: "HD" } }),
    late: await prisma.attendanceDay.count({ where: { lateMinutes: { gt: 0 } } }), otDays: await prisma.attendanceDay.count({ where: { otMinutes: { gte: 60 } } }),
    loans: await prisma.loan.count(), deviceLogs: await prisma.deviceLog.count(),
  });
  console.log(await count());
}

main().finally(() => prisma.$disconnect());
