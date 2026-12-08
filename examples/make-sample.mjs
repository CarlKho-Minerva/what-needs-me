// Writes made-up alerts and heartbeats, timed within the last 12 hours, so the agent has something to read.
//   npm run sample
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const now = Date.now();
const ago = (min) => new Date(now - min * 60_000).toISOString();
const rows = [];
const add = (min, severity, source, text, decision = "sent") => rows.push({ iso: ago(min), severity, class: source, decision, text });

// One outage, told every few minutes for four hours: three got through, the rest were held as repeats.
for (let m = 240; m >= 5; m -= 5) {
  add(m, "warn", "gpu-server", `GPU box is on but the model server has not answered for ${250 - m} min. Fix: ssh gpu-box and run systemctl restart vllm.`, m % 80 === 0 ? "sent" : "duplicate");
}
add(200, "critical", "logins", "Login ending soon: claude-code on the laptop expires in 2 days. Sign in again on the laptop.");
add(30, "critical", "logins", "Login ending soon: claude-code on the laptop expires in 2 days. Sign in again on the laptop.", "duplicate");
add(95, "warn", "phone-poster", "Tonight's Instagram post is waiting: the phone is locked. Unlock it and put it down for 2 minutes.");
add(60, "warn", "phone-poster", "Tonight's Instagram post is waiting: the phone is locked. Unlock it and put it down for 2 minutes.");
add(58, "critical", "jobs", "Job 'tiktok-post' FAILED (exit 1, status fail).");
add(52, "critical", "jobs", "Job 'kit-audit' FAILED (exit 1, status fail).");
add(170, "critical", "billing", "Card ending 0000 was declined renewing example.dev, which expires in 3 days. Update the card at the registrar.");
add(140, "warn", "disk", "media-server disk is 91% full.");
add(20, "warn", "disk", "media-server disk is 93% full.");
for (const m of [300, 260, 180, 90, 15]) add(m, "info", "model-watch", `New on Hugging Face: someone/model-${m} (watch: small-models)`);
add(400, "info", "backup", "Backup finished: 12401 files, 3.2 GB.");
rows.sort((a, b) => a.iso.localeCompare(b.iso));
writeFileSync(join(here, "alerts.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");

const beats = join(here, "heartbeats");
rmSync(beats, { recursive: true, force: true });
mkdirSync(beats, { recursive: true });
const beat = (job, status, min, summary, nextMin) =>
  writeFileSync(join(beats, `${job}.json`), JSON.stringify({ job, status, ts: ago(min), summary, ...(nextMin !== undefined ? { next_expected: ago(nextMin) } : {}) }, null, 2) + "\n");
for (const j of ["mail-sort", "calendar-sync", "photo-backup", "receipts", "weather", "journal"]) beat(j, "ok", 30, "ran fine", -60);
beat("gpu-probe", "fail", 5, "model server has not finished a 1-token generation for 48 checks (~240 min)");
beat("tiktok-post", "fail", 58, "exit 1: upload screen did not open; nothing was posted");
beat("kit-audit", "fail", 52, "exit 1: inventory sheet not found");
beat("nightly-digest", "ok", 1500, "sent", 600);
beat("phone-live", "deferred", 10, "phone unreachable over USB; next reconnect in 255 s");
console.log(`wrote ${rows.length} alerts and ${11} heartbeats to ${here}`);
