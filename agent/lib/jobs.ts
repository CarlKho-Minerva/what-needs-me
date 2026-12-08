// Reads a folder of heartbeats: one JSON file per job, each the job's latest run.
//   { "job": "nightly-backup", "status": "ok" | "fail" | "warn" | "deferred", "ts": "...", "summary": "...",
//     "next_expected": "..." }
// A job is late when next_expected has passed by more than LATE_GRACE_MIN minutes (default 120).
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseTime } from "./alerts.ts";

export async function readJobs(dir: string, now = Date.now()) {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith(".json"));
  } catch (e) {
    throw new Error(`could not read the heartbeat folder at ${dir}: ${(e as Error).message}`);
  }
  const grace = (Number(process.env.LATE_GRACE_MIN) || 120) * 60_000;
  const failing: object[] = [], warning: object[] = [], late: object[] = [];
  let ok = 0, deferred = 0, unreadable = 0;

  for (const n of names) {
    let h: Record<string, unknown>;
    try { h = JSON.parse(await readFile(join(dir, n), "utf8")); } catch { unreadable++; continue; }
    if (!h || typeof h !== "object" || !h.status) { unreadable++; continue; }
    const job = String(h.job ?? n.replace(/\.json$/, ""));
    const status = String(h.status).toLowerCase();
    const row = { job, status, lastRun: h.ts ?? null, summary: String(h.summary ?? "").slice(0, 300) };
    const due = parseTime(h.next_expected);
    if (status === "fail" || status === "error" || status === "critical") failing.push(row);
    else if (status === "warn" || status === "warning") warning.push(row);
    else if (status === "deferred" || status === "skipped") deferred++;
    else if (due !== null && now - due > grace) late.push({ ...row, expectedBy: new Date(due).toISOString() });
    else ok++;
  }
  return { jobs: names.length, ok, failing, warning, late, deferred, unreadable };
}
