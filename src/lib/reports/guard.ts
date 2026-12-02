export class NotDownloadableError extends Error {}

/** Compliance files and slips come only from a finalized (or locked) month. */
export function assertDownloadable(run: { status: string }): void {
  if (run.status !== "FINAL" && run.status !== "LOCKED") throw new NotDownloadableError("Finalize this month first. Downloads are made only from finalized figures.");
}
