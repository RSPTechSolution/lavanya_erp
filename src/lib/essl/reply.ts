/**
 * A reply to an eSSL machine. The machine sets its clock from a reply's Date header plus the TimeZone
 * option it was given, and it reads a half-hour zone like 5.5 as 5, so India time came out 30 minutes
 * behind. So the Date carries this PC's own clock time (what the machine should show) and the
 * handshake sends TimeZone=0. The machine's clock then follows this PC's clock exactly.
 */
export function deviceReply(body: string, { status = 200, now = () => new Date() }: { status?: number; now?: () => Date } = {}): Response {
  const d = now();
  const wallClock = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toUTCString();
  return new Response(body, { status, headers: { "Content-Type": "text/plain", Date: wallClock } });
}
