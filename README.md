# What Needs Me

An [eve](https://eve.dev) agent that reads everything your agents report and tells you, in plain words, the few
things that need you.

I run a lot of small agents and scripts: job hunters, posting bots, backups, model servers, a watchdog that
watches the rest. They page my phone sixty or seventy times a day, and the pager holds back more than a hundred more as
repeats. Most of it reads like `Job 'kit-audit' FAILED (exit 1, status fail)`. Somewhere in that pile is the one
message that actually needs me, like a dinner RSVP that closes at ten and is stuck on a CAPTCHA only I can solve.

What Needs Me reads the whole pile and sends one message:

> Three things need you right now.
>
> Your card ending 0000 was declined when renewing example.dev. Update your card at the registrar before the
> domain expires in three days. You were told once.
>
> Tonight's Instagram post is waiting because your phone is locked. Unlock your phone and put it down for two
> minutes. You were told twice.
>
> Your Claude Code login on your laptop expires in two days. Sign in again on your laptop. You were told twice.
>
> Four other jobs are broken or late, including your GPU model server, TikTok posting, and kit audit.
>
> 17 alerts reached your phone and 46 were held back as repeats.

That's a real reply from the made-up examples in this repo. Forty-eight pages about one GPU outage became half a
sentence, because nobody but a restart can fix it.

## How it decides

Every problem goes in one of three piles. **Needs you** is anything only a person can do: unlock a phone, sign in,
pay, decide, show up. **Broken, not yours yet** is anything an agent or a restart could fix, so it gets one line.
**Fine** is everything else, and it only gets counted. The message is under 130 words, names things the way a
person would ("your PC's model server", not `omi-vllm`), and checks every deadline against the time now so a
deadline that already passed doesn't show up as a to-do.

## What's inside

It's a small eve agent with eve's default shell and file tools turned off.

- `agent/instructions.md` holds the three piles and the rules for the message. Most of the product is this file.
- `agent/tools/read_alerts.ts` reads an alert log (one JSON object per line) for the last N hours and folds
  repeats together. Two alerts count as the same when they differ only in numbers, ids or times, so "down 243 min"
  and "down 246 min" are one problem told twice.
- `agent/tools/read_job_status.ts` reads a folder of heartbeats (one JSON file per job) and returns only the jobs
  that are failing, warning or late.
- `agent/tools/send_to_phone.ts` sends the message through a Telegram bot. It only sends, so it can share a bot
  your other tools already use.
- `agent/schedules/morning.ts` and `evening.ts` run it at 8:00 and 20:00.

Both readers accept the field names different tools use (`iso`, `ts` or `time`; `text` or `message`; `class` or
`source`), and an unreadable log is a loud error instead of a quiet "nothing needs you".

## Run it

Node 26 or newer.

```bash
npm install
cp .env.example .env.local    # pick a model; Gemini's free tier works if you list a few models
npm run sample                # fresh made-up alerts and heartbeats
npm run dev                   # eve's terminal chat: ask "what needs me?"
```

From another terminal, while `npm exec -- eve dev --no-ui` runs:

```bash
npm run ask                                 # what needs me right now?
npm run ask -- "why is the GPU box down?"
npm run ask -- --send                       # and send it to my phone
```

Point `ALERTS_LOG` and `HEARTBEATS_DIR` at your own files to use it for real. `npm test` checks the readers.

### Formats

An alert is one line of JSON:

```json
{"iso": "2026-12-07T19:10:34", "severity": "warn", "class": "gpu-server", "decision": "duplicate", "text": "GPU box is on but the model server has not answered for 243 min."}
```

`decision` is optional; `duplicate`, `suppressed` or `held` means the alert was held back and never reached the
phone. A heartbeat is one file per job:

```json
{"job": "tiktok-post", "status": "fail", "ts": "2026-12-07T18:01:00-08:00", "summary": "upload screen did not open", "next_expected": "2026-12-08T18:00:00-08:00"}
```

Built for the [eve Builder Challenge](https://eve.dev/challenge).
