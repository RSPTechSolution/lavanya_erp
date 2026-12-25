import { describe, it, expect } from "vitest";
// The machine sets its clock to the reply's Date plus TimeZone, and reads TimeZone=5.5 as 5 (30 min
// behind). So the Date carries this PC's own clock time and TimeZone is a whole 0.
import { deviceReply } from "@/lib/essl/reply";
import { handshake } from "@/lib/essl/device";
import { GET as getrequest } from "@/app/iclock/getrequest/route";
import { GET as ping } from "@/app/iclock/ping/route";

const wallClock = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toUTCString();
const near = (header: string | null) => Math.abs(Date.parse(header!) - Date.parse(wallClock(new Date())));

describe("the time the machine sets its clock from", () => {
  it("is this PC's clock time, as the machine shows it", () => {
    const at = new Date(2026, 11, 25, 9, 15, 30);
    const r = deviceReply("OK", { now: () => at });
    expect(r.headers.get("Date")).toBe("Fri, 25 Dec 2026 09:15:30 GMT");
    expect(r.headers.get("Content-Type")).toBe("text/plain");
  });

  it("keeps the status and body", async () => {
    const r = deviceReply("ERROR", { status: 403 });
    expect(r.status).toBe(403);
    expect(await r.text()).toBe("ERROR");
  });

  it("goes with a whole-number time zone of 0, never a half hour", async () => {
    const text = await handshake("CLOCK-TZ");
    expect(text).toContain("TimeZone=0\n");
    expect(text).not.toContain("5.5");
  });

  it("is sent on the replies the machine polls", async () => {
    for (const r of [await getrequest(new Request("http://pc/iclock/getrequest?SN=NO-SUCH")), await ping(new Request("http://pc/iclock/ping"))]) {
      expect(near(r.headers.get("Date"))).toBeLessThan(5000);
    }
  });
});
