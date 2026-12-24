/**
 * Runs once when the server starts. In production every console message, Next.js's own errors
 * included, is also written to app.log in the app folder, however the app was started.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
