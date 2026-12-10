/**
 * Runs once when the server starts. Opening the database connections here
 * keeps the first page load fast instead of making it pay for the handshake.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Only the running server needs the connections, not the build step.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  try {
    const { warmPool } = await import("@/lib/db");
    await warmPool();
  } catch (error) {
    console.error("[boot] database warm-up skipped", error);
  }
}
