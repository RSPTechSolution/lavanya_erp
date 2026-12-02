import { describe, it, expect, vi, afterEach } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

async function options() {
  vi.resetModules();
  return (await import("@/lib/session")).sessionOptions.cookieOptions;
}

describe("session cookie", () => {
  it("works over plain http on the office network in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await options())?.secure).toBe(false);
  });
  it("is Secure only when COOKIE_SECURE=true (served over HTTPS)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("COOKIE_SECURE", "true");
    expect((await options())?.secure).toBe(true);
  });
});
