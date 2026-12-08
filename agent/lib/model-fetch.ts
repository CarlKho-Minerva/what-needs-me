// The fetch the model provider uses: it says what the endpoint answered when a call is refused, and it moves to the
// next model on the list when one is out of quota or too busy to answer.
//
// Why: on 2026-12-07 the first 8 PM digest never arrived. Gemini's free tier allows each model 20 calls a day, a
// day of building had used them, and eve's log showed only "AI_APICallError", cut off before the status. Each model
// has its own allowance, so MODEL_ID may now list several, comma-separated, and a refused one rests until the time
// the endpoint names.

type Fetch = typeof fetch;

export function retryAfterMs(body: string): number {
  const m = body.match(/retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  if (!m || !(m[1] || m[2] || m[3])) return 3600_000;
  return Math.ceil(((Number(m[1] || 0) * 60 + Number(m[2] || 0)) * 60 + Number(m[3] || 0)) * 1000);
}

export function makeModelFetch(opts: {
  models: string[];
  base?: Fetch;
  log?: (line: string) => void;
  onGiveUp?: (why: string) => void | Promise<void>;
  now?: () => number;
}): Fetch {
  const { models } = opts;
  const base = opts.base ?? fetch;
  const log = opts.log ?? ((l: string) => console.error(l));
  const now = opts.now ?? Date.now;
  const restingUntil = new Map<string, number>();
  let lastServedBy = models[0];

  const refused = async (id: string, res: Response) => {
    const text = await res.clone().text().catch(() => "");
    log(`[what-needs-me] ${id} answered ${res.status} ${res.statusText}: ${text.slice(0, 600)}`);
    return text;
  };

  return (async (input: Parameters<Fetch>[0], init?: Parameters<Fetch>[1]) => {
    let payload: Record<string, unknown> | undefined;
    try {
      payload = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    } catch {
      payload = undefined;
    }
    // Not a model call we can steer (no JSON body naming a model): pass it through, still saying what went wrong.
    if (!payload || typeof payload.model !== "string") {
      const res = await base(input, init);
      if (!res.ok) await refused(String(payload?.model ?? "endpoint"), res);
      return res;
    }

    const t = now();
    const order = models.filter((m) => (restingUntil.get(m) ?? 0) <= t);
    if (order.length === 0) order.push(...models); // all resting: ask anyway, so the error is a real one
    let last: Response | undefined;
    const tried: string[] = [];
    for (const id of order) {
      const res = await base(input, { ...init, body: JSON.stringify({ ...payload, model: id }) });
      if (res.ok) {
        if (id !== lastServedBy) log(`[what-needs-me] now answered by ${id}`);
        lastServedBy = id;
        return res;
      }
      const text = await refused(id, res);
      last = res;
      tried.push(`${id} ${res.status}`);
      // Out of quota rests until Google's named time; busy ("high demand", 503) rests two minutes. Either way the
      // next model gets the call. Any other 4xx (bad key, bad request) will not cure itself on another model.
      if (res.status === 429 || res.status >= 500) {
        restingUntil.set(id, now() + (res.status === 429 ? retryAfterMs(text) : 120_000));
        continue;
      }
      await opts.onGiveUp?.(`${id} answered ${res.status}`);
      return res;
    }
    await opts.onGiveUp?.(`no model answered (${tried.join(", ")})`);
    return last!;
  }) as Fetch;
}
