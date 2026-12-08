import { writeFile } from "node:fs/promises";

// A digest that stops arriving should be noticed, so every send, and every run the model refused, leaves a record
// where a watchdog can read it. Without HEARTBEAT_FILE this does nothing.
export async function writeHeartbeat(status: "ok" | "fail", summary: string, now = new Date()) {
  const beat = process.env.HEARTBEAT_FILE;
  if (!beat) return;
  await writeFile(beat, JSON.stringify({
    job: "what-needs-me", ts: now.toISOString(), status, summary: summary.slice(0, 300),
    next_expected: new Date(now.getTime() + 13 * 3600_000).toISOString(),
  }, null, 2));
}
