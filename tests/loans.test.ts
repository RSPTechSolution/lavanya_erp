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
});
