import { describe, it, expect } from "vitest";
import { emiDue } from "@/lib/loans";

const loan = { emi: 2000, balance: 10000, startMonth: "2026-12", status: "OPEN" };

describe("emiDue", () => {
  it("is the EMI while the balance covers it", () => {
    expect(emiDue(loan, "2026-12")).toBe(2000);
  });
  it("is capped at the remaining balance", () => {
    expect(emiDue({ ...loan, balance: 1500 }, "2026-12")).toBe(1500);
  });
  it("is zero before the start month", () => {
    expect(emiDue(loan, "2026-11")).toBe(0);
  });
  it("is zero once closed", () => {
    expect(emiDue({ ...loan, status: "CLOSED" }, "2027-01")).toBe(0);
  });
  it("a skipped month gives no EMI", () => {
    expect(emiDue({ emi: 1000, balance: 5000, startMonth: "2026-10", status: "OPEN", skips: [{ month: "2026-12" }] }, "2026-12")).toBe(0);
  });
  it("other months still give the EMI when one month is skipped", () => {
    expect(emiDue({ emi: 1000, balance: 5000, startMonth: "2026-10", status: "OPEN", skips: [{ month: "2026-12" }] }, "2027-01")).toBe(1000);
  });
  it("skipping the last, smaller EMI gives 0 and leaves the balance due later", () => {
    const l = { emi: 1000, balance: 400, startMonth: "2026-10", status: "OPEN", skips: [{ month: "2026-12" }] };
    expect(emiDue(l, "2026-12")).toBe(0);
    expect(emiDue(l, "2027-01")).toBe(400);
  });
});
