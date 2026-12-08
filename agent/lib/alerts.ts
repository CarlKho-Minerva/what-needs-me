// Reads an alert log: one JSON object per line. Field names vary between tools, so each field has a few spellings.
//   time:     iso | time | timestamp | ts (ISO text, or epoch seconds or milliseconds)
//   text:     text | message | body
//   source:   class | source | job | topic
//   severity: severity | level | priority
//   outcome:  decision | outcome | status   ("duplicate", "suppressed" and "held" count as held back)
import { readFile } from "node:fs/promises";

const RANK: Record<string, number> = { critical: 3, error: 3, high: 3, warn: 2, warning: 2, medium: 2, info: 1, low: 1 };
const HELD = new Set(["duplicate", "suppressed", "held", "deduped", "throttled"]);

type Row = Record<string, unknown>;
const pick = (r: Row, keys: string[]) => keys.map((k) => r[k]).find((v) => v !== undefined && v !== null && v !== "");

export function parseTime(v: unknown): number | null {
  if (typeof v === "number") return v > 1e12 ? v : v * 1000;
  if (typeof v === "string") {
    if (/^\d+(\.\d+)?$/.test(v)) return parseTime(Number(v));
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

// Two alerts are "the same" when they differ only in numbers, ids or times: "down for 243 min" = "down for 246 min".
export function sameKey(source: string, text: string): string {
  const norm = text.toLowerCase().replace(/https?:\/\/\S+/g, "<url>").replace(/[0-9a-f]{8,}/g, "#").replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
  return `${source}|${norm.slice(0, 120)}`;
}

export async function readAlerts(path: string, hours: number, now = Date.now()) {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (e) {
    throw new Error(`could not read the alert log at ${path}: ${(e as Error).message}`);
  }
  const since = now - hours * 3600_000;
  let unreadable = 0;
  const groups = new Map<string, {
    source: string; severity: string; times: number; reachedPhone: number; first: number; last: number; text: string;
  }>();
  let total = 0, reached = 0, held = 0;

  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    let r: Row;
    try { r = JSON.parse(line); } catch { unreadable++; continue; }
    const t = parseTime(pick(r, ["iso", "time", "timestamp", "ts"]));
    if (t === null || t < since || t > now + 60_000) continue;
    const text = String(pick(r, ["text", "message", "body"]) ?? "").trim();
    if (!text) continue;
    const source = String(pick(r, ["class", "source", "job", "topic"]) ?? "unknown");
    const severity = String(pick(r, ["severity", "level", "priority"]) ?? "info").toLowerCase();
    const outcome = String(pick(r, ["decision", "outcome", "status"]) ?? "sent").toLowerCase();
    const wasHeld = HELD.has(outcome);
    total++; if (wasHeld) held++; else reached++;

    const key = sameKey(source, text);
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { source, severity, times: 1, reachedPhone: wasHeld ? 0 : 1, first: t, last: t, text });
    } else {
      g.times++; if (!wasHeld) g.reachedPhone++;
      if ((RANK[severity] ?? 1) > (RANK[g.severity] ?? 1)) g.severity = severity;
      if (t < g.first) g.first = t;
      if (t >= g.last) { g.last = t; g.text = text; }
    }
  }

  const all = [...groups.values()].sort((a, b) => (RANK[b.severity] ?? 1) - (RANK[a.severity] ?? 1) || b.times - a.times || b.last - a.last);
  // Times go to the model already worked out: on 2026-12-07 it read UTC stamps and called a five-hour-old alert
  // "an hour ago". So each problem says how long ago, in words, with the local clock time beside it.
  const zone = process.env.DIGEST_TIMEZONE || undefined;
  const clock = (t: number) => new Date(t).toLocaleTimeString("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" });
  const ago = (t: number) => {
    const min = Math.max(0, Math.round((now - t) / 60_000));
    const n = (v: number, unit: string) => `${v} ${unit}${v === 1 ? "" : "s"} ago`;
    const span = min < 1 ? "just now" : min < 60 ? n(min, "minute") : min < 48 * 60 ? n(Math.round(min / 60), "hour") : n(Math.round(min / 1440), "day");
    return `${span} (${clock(t)})`;
  };
  const LIMIT = 40;
  return {
    // The model has no clock. Deadlines in alert texts only make sense against the time now.
    now: new Date(now).toLocaleString("en-US", { timeZone: process.env.DIGEST_TIMEZONE || undefined, dateStyle: "full", timeStyle: "short" }),
    windowHours: hours,
    alerts: total,
    reachedPhone: reached,
    heldAsRepeats: held,
    distinctProblems: all.length,
    unreadableLines: unreadable,
    problems: all.slice(0, LIMIT).map((g) => ({
      source: g.source, severity: g.severity, times: g.times, reachedPhone: g.reachedPhone,
      firstSeen: ago(g.first), lastSeen: ago(g.last), text: g.text.slice(0, 320),
    })),
    notShown: Math.max(0, all.length - LIMIT),
  };
}
