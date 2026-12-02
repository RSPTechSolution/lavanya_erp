export type SalaryInput = { basic: number; da: number; hra: number; conveyance: number; otherAllowance: number; otRatePerHour: number };
export type AttendanceSummary = { present: number; halfDays: number; paidLeave: number; weeklyOffs: number; holidays: number; otMinutes: number; daysInMonth: number };
export type Flags = { pfApplicable: boolean; esiApplicable: boolean };
export type Rates = {
  pfRate: number; pfCeiling: number; epsRate: number;
  esiEmpRate: number; esiErRate: number; esiCeiling: number;
  lwfEmployee: number; lwfEmployer: number;
  dayBasis: "MONTH" | 26; esiIncludeOT: boolean;
};

export type PayslipCalc = {
  daysInMonth: number; paidDays: number; ncpDays: number;
  basic: number; da: number; hra: number; conveyance: number; otherAllowance: number; otPay: number;
  gross: number; pfWage: number; esiWage: number;
  pfEmployee: number; eps: number; pfEmployerEpf: number;
  esiEmployee: number; esiEmployer: number;
  lwfEmployee: number; lwfEmployer: number;
  loanDeduction: number; advanceDeduction: number; otherDeduction: number;
  totalDeductions: number; netPay: number; warnings: string[];
};

export const DEFAULT_RATES: Rates = {
  pfRate: 0.12, pfCeiling: 15000, epsRate: 0.0833,
  esiEmpRate: 0.0075, esiErRate: 0.0325, esiCeiling: 21000,
  lwfEmployee: 5, lwfEmployer: 20, dayBasis: "MONTH", esiIncludeOT: false,
};

export function ratesFromSettings(s: Record<string, string>): Rates {
  const n = (k: string, d: number) => (s[k] !== undefined && s[k] !== "" && !isNaN(Number(s[k])) ? Number(s[k]) : d);
  return {
    pfRate: n("pf.rate", 0.12), pfCeiling: n("pf.ceiling", 15000), epsRate: n("eps.rate", 0.0833),
    esiEmpRate: n("esi.empRate", 0.0075), esiErRate: n("esi.erRate", 0.0325), esiCeiling: n("esi.ceiling", 21000),
    lwfEmployee: n("lwf.employee", 5), lwfEmployer: n("lwf.employer", 20),
    dayBasis: s["payroll.dayBasis"] === "26" ? 26 : "MONTH", esiIncludeOT: s["esi.includeOT"] === "true",
  };
}

const r = (x: number) => Math.round(x);

/** Loans first, then advances, never more than the pay left after statutory and other deductions. */
export function capRecovery(available: number, loanDue: number, advanceDue: number) {
  const loan = Math.min(loanDue, Math.max(0, available));
  const advance = Math.min(advanceDue, Math.max(0, available - loan));
  return { loan, advance };
}
/** Round up, ignoring floating-point dust (16000 × 0.0075 must stay 120, not 121). */
const up = (x: number) => Math.ceil(x - 1e-9);

export function calcPayslip(s: SalaryInput, a: AttendanceSummary, f: Flags, rates: Rates, loanDeduction: number, advanceDeduction: number, otherDeduction: number): PayslipCalc {
  const warnings: string[] = [];
  const paidDays = a.present + 0.5 * a.halfDays + a.paidLeave + a.weeklyOffs + a.holidays;
  // 26-day basis: every unpaid day (absent, missed punch, half of a half day, not yet employed) costs 1/26.
  const ratio = rates.dayBasis === 26 ? Math.max(0, 26 - (a.daysInMonth - paidDays)) / 26 : Math.min(paidDays, a.daysInMonth) / a.daysInMonth;
  const earn = (x: number) => r(x * ratio);
  const basic = earn(s.basic), da = earn(s.da), hra = earn(s.hra), conveyance = earn(s.conveyance), otherAllowance = earn(s.otherAllowance);
  const otPay = r((a.otMinutes / 60) * s.otRatePerHour);
  const gross = basic + da + hra + conveyance + otherAllowance + otPay;

  const pfWage = f.pfApplicable ? Math.min(basic + da, rates.pfCeiling) : 0;
  const pfEmployee = r(pfWage * rates.pfRate);
  const eps = r(pfWage * rates.epsRate);
  const pfEmployerEpf = pfEmployee - eps;

  // ESI coverage is decided on the full monthly rate, not on what a short month happened to earn.
  const fullRateGross = s.basic + s.da + s.hra + s.conveyance + s.otherAllowance;
  const esiCovered = f.esiApplicable && fullRateGross <= rates.esiCeiling;
  const esiWage = esiCovered ? gross - (rates.esiIncludeOT ? 0 : otPay) : 0;
  const esiEmployee = esiCovered ? up(esiWage * rates.esiEmpRate) : 0;
  const esiEmployer = esiCovered ? up(esiWage * rates.esiErRate) : 0;

  const lwfEmployee = paidDays > 0 ? rates.lwfEmployee : 0;
  const lwfEmployer = paidDays > 0 ? rates.lwfEmployer : 0;

  const rec = capRecovery(gross - pfEmployee - esiEmployee - lwfEmployee - otherDeduction, loanDeduction, advanceDeduction);
  if (rec.loan < loanDeduction || rec.advance < advanceDeduction) warnings.push("LOAN_CAPPED");
  loanDeduction = rec.loan;
  advanceDeduction = rec.advance;
  const totalDeductions = pfEmployee + esiEmployee + lwfEmployee + loanDeduction + advanceDeduction + otherDeduction;
  let netPay = gross - totalDeductions;
  if (netPay < 0) {
    warnings.push("NEGATIVE_NET");
    netPay = 0;
  }
  return {
    daysInMonth: a.daysInMonth, paidDays, ncpDays: Math.max(0, a.daysInMonth - paidDays),
    basic, da, hra, conveyance, otherAllowance, otPay, gross, pfWage, esiWage,
    pfEmployee, eps, pfEmployerEpf, esiEmployee, esiEmployer, lwfEmployee, lwfEmployer,
    loanDeduction, advanceDeduction, otherDeduction, totalDeductions, netPay, warnings,
  };
}
