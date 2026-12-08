// node --test test/  (Node 24+ runs TypeScript directly)
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readAlerts, sameKey, parseTime } from "../agent/lib/alerts.ts";
import { readJobs } from "../agent/lib/jobs.ts";

const NOW = Date.parse("2026-12-07T20:00:00Z");
const at = (min: number) => new Date(NOW - min * 60_000).toISOString();

async function log(lines: (object | string)[]) {
  const dir = await mkdtemp(join(tmpdir(), "wnm-"));
  const p = join(dir, "alerts.jsonl");
  await writeFile(p, lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))).join("\n"));
  return p;
}

test("repeats that differ only in numbers fold into one problem", async () => {
  const p = await log([
    { iso: at(30), class: "gpu", severity: "warn", decision: "sent", text: "model server silent for 240 min" },
    { iso: at(20), class: "gpu", severity: "warn", decision: "duplicate", text: "model server silent for 250 min" },
    { iso: at(10), class: "gpu", severity: "critical", decision: "duplicate", text: "model server silent for 260 min" },
  ]);
  const r = await readAlerts(p, 12, NOW);
  assert.equal(r.distinctProblems, 1);
  assert.equal(r.problems[0].times, 3);
  assert.equal(r.problems[0].reachedPhone, 1);
  assert.equal(r.problems[0].severity, "critical");
  assert.match(r.problems[0].text, /260 min/);
  assert.deepEqual([r.alerts, r.reachedPhone, r.heldAsRepeats], [3, 1, 2]);
});

test("reads other field spellings, skips old and broken lines, counts the broken ones", async () => {
  const p = await log([
    { ts: (NOW - 60_000) / 1000, source: "disk", level: "warning", message: "disk 91% full" },
    { time: at(60 * 13), source: "disk", message: "too old" },
    "not json",
  ]);
  const r = await readAlerts(p, 12, NOW);
  assert.equal(r.alerts, 1);
  assert.equal(r.problems[0].source, "disk");
  assert.equal(r.unreadableLines, 1);
});

test("most severe problems come first", async () => {
  const p = await log([
    { iso: at(5), class: "a", severity: "info", text: "fyi" },
    { iso: at(5), class: "b", severity: "critical", text: "card declined" },
  ]);
  assert.equal((await readAlerts(p, 12, NOW)).problems[0].source, "b");
});

test("a missing log is a loud error, not an empty answer", async () => {
  await assert.rejects(readAlerts("/nonexistent/alerts.jsonl", 12, NOW), /could not read the alert log/);
});

test("epoch seconds, milliseconds and ISO text all parse", () => {
  assert.equal(parseTime(1796699434), 1796699434000);
  assert.equal(parseTime(1796699434000), 1796699434000);
  assert.equal(parseTime("2026-12-07T20:00:00Z"), NOW);
  assert.equal(sameKey("x", "id 9f8e7d6c5b4a down 3 min"), sameKey("x", "id 0a1b2c3d4e5f down 45 min"));
});

test("heartbeats: failing, warning, late and healthy jobs are told apart", async () => {
  const dir = await mkdtemp(join(tmpdir(), "wnm-beats-"));
  const put = (n: string, o: object | string) => writeFile(join(dir, `${n}.json`), typeof o === "string" ? o : JSON.stringify(o));
  await put("a", { job: "a", status: "ok", next_expected: at(-60) });
  await put("b", { job: "b", status: "fail", summary: "exit 1" });
  await put("c", { job: "c", status: "warn" });
  await put("d", { job: "d", status: "ok", next_expected: at(600) });
  await put("e", { job: "e", status: "deferred" });
  await put("f", "{broken");
  const r = await readJobs(dir, NOW);
  assert.deepEqual([r.jobs, r.ok, r.failing.length, r.warning.length, r.late.length, r.deferred, r.unreadable], [6, 1, 1, 1, 1, 1, 1]);
});

test("each problem says how long ago in words, with the local clock time", async () => {
  process.env.DIGEST_TIMEZONE = "America/Los_Angeles";
  const p = await log([
    { iso: at(300), class: "rsvp", severity: "warn", text: "RSVP closes tonight" },
    { iso: at(1), class: "login", severity: "critical", text: "login ending" },
  ]);
  const r = await readAlerts(p, 12, NOW);
  const by = Object.fromEntries(r.problems.map((x) => [x.source, x]));
  assert.equal(by.rsvp.lastSeen, "5 hours ago (7:00 AM)");
  assert.equal(by.login.firstSeen, "1 minute ago (11:59 AM)");
});
