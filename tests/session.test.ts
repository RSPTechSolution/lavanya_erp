import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password";

describe("password hashing", () => {
  it("verifies the correct password", async () => {
    expect(await verifyPassword("admin123", await hashPassword("admin123"))).toBe(true);
  });
  it("rejects a wrong password", async () => {
    expect(await verifyPassword("wrong", await hashPassword("admin123"))).toBe(false);
  });
});
