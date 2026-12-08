// node --test test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModelFetch, retryAfterMs } from "../agent/lib/model-fetch.ts";

const QUOTA = JSON.stringify([{ error: { code: 429, message: "Quota exceeded ... Please retry in 3h51m28.5s.", status: "RESOURCE_EXHAUSTED" } }]);

// A fake endpoint: each model answers from its own script, and every call is recorded.
function endpoint(answers: Record<string, number[]>) {
  const calls: string[] = [];
  const base = (async (_input: unknown, init?: RequestInit) => {
    const model = JSON.parse(String(init?.body)).model as string;
    calls.push(model);
    const status = answers[model]?.shift() ?? 200;
    return new Response(status === 200 ? "{}" : status === 429 ? QUOTA : "bad", { status });
  }) as typeof fetch;
  return { base, calls };
}
const ask = (f: typeof fetch) => f("https://x/chat/completions", { method: "POST", body: JSON.stringify({ model: "a", messages: [] }) });

test("retryAfterMs reads Google's wait and falls back to an hour", () => {
  assert.equal(retryAfterMs("Please retry in 3h51m28.5s."), ((3 * 60 + 51) * 60 + 28.5) * 1000);
  assert.equal(retryAfterMs("Please retry in 23s."), 23_000);
  assert.equal(retryAfterMs("no hint"), 3600_000);
});

test("a model out of quota hands the call to the next, and rests until its time is up", async () => {
  let t = 0;
  const { base, calls } = endpoint({ a: [429] });
  const lines: string[] = [];
  const f = makeModelFetch({ models: ["a", "b"], base, log: (l) => lines.push(l), now: () => t });
  assert.equal((await ask(f)).status, 200);
  assert.deepEqual(calls, ["a", "b"]);
  assert.equal((await ask(f)).status, 200); // a is resting: straight to b
  assert.deepEqual(calls, ["a", "b", "b"]);
  t += 4 * 3600_000; // after the wait, a is asked first again
  assert.equal((await ask(f)).status, 200);
  assert.deepEqual(calls, ["a", "b", "b", "a"]);
  assert.ok(lines.some((l) => l.includes("a answered 429")), "the refusal is logged with its status");
});

test("every model out of quota: the refusal comes back and the give-up hook fires once", async () => {
  const { base } = endpoint({ a: [429], b: [429] });
  const why: string[] = [];
  const f = makeModelFetch({ models: ["a", "b"], base, log: () => {}, onGiveUp: (w) => { why.push(w); } });
  assert.equal((await ask(f)).status, 429);
  assert.equal(why.length, 1);
  assert.equal(why[0], "no model answered (a 429, b 429)");
});

test("a busy model (503) passes the call on and rests two minutes", async () => {
  let t = 0;
  const why: string[] = [];
  const { base, calls } = endpoint({ a: [503] });
  const f = makeModelFetch({ models: ["a", "b"], base, log: () => {}, onGiveUp: (w) => { why.push(w); }, now: () => t });
  assert.equal((await ask(f)).status, 200);
  assert.deepEqual(calls, ["a", "b"]);
  assert.equal(why.length, 0, "a recovered call is not a failed run");
  t += 121_000;
  await ask(f);
  assert.deepEqual(calls, ["a", "b", "a"]);
});

test("any other 4xx gives up at once without trying the next model", async () => {
  const why: string[] = [];
  const { base, calls } = endpoint({ a: [401] });
  const f = makeModelFetch({ models: ["a", "b"], base, log: () => {}, onGiveUp: (w) => { why.push(w); } });
  assert.equal((await ask(f)).status, 401);
  assert.deepEqual(calls, ["a"]);
  assert.deepEqual(why, ["a answered 401"]);
});
