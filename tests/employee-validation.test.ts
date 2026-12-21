import { describe, it, expect } from "vitest";
import { employeeSchema } from "@/lib/validation/employee";

const base = { empCode: "1007", name: "Gurpreet Singh" };

describe("employeeSchema", () => {
  it("accepts a minimal employee", () => {
    expect(employeeSchema.safeParse(base).success).toBe(true);
  });
  it("requires empCode", () => {
    expect(employeeSchema.safeParse({ ...base, empCode: "" }).success).toBe(false);
  });
  it("rejects a malformed IFSC", () => {
    expect(employeeSchema.safeParse({ ...base, ifsc: "PUNB123" }).success).toBe(false);
  });
  it("accepts a valid IFSC in lowercase by upper-casing it", () => {
    const r = employeeSchema.safeParse({ ...base, ifsc: "punb0123400" });
    expect(r.success && r.data.ifsc).toBe("PUNB0123400");
  });
  it("requires 12-digit UAN when given", () => {
    expect(employeeSchema.safeParse({ ...base, uan: "12345" }).success).toBe(false);
    expect(employeeSchema.safeParse({ ...base, uan: "100123456789" }).success).toBe(true);
  });
  it("requires 10-digit ESI IP when given", () => {
    expect(employeeSchema.safeParse({ ...base, esiIp: "123" }).success).toBe(false);
    expect(employeeSchema.safeParse({ ...base, esiIp: "1234567890" }).success).toBe(true);
  });
  it("requires 12-digit Aadhaar when given", () => {
    expect(employeeSchema.safeParse({ ...base, aadhaar: "1234" }).success).toBe(false);
  });
  it("treats empty optional strings as absent", () => {
    const r = employeeSchema.safeParse({ ...base, uan: "", ifsc: "" });
    expect(r.success && r.data.uan).toBe(null);
  });
});
