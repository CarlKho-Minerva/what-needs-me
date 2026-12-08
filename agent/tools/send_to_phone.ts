import { defineTool } from "eve/tools";
import { z } from "zod";

// Telegram's sendMessage, one way: the bot never listens, so it can share a bot that other tools already poll.
export default defineTool({
  description: "Send the finished message to the person's phone through their Telegram bot.",
  inputSchema: z.object({ text: z.string().min(1).max(1500) }),
  async execute({ text }) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chat = process.env.TELEGRAM_CHAT_ID;
    if (process.env.SEND_DRY_RUN === "1") return { sent: false, dryRun: true, text };
    if (!token || !chat) throw new Error("TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not set, so nothing was sent");
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
    });
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    // Telegram's error text never contains the token, but keep it out of every message anyway.
    if (!res.ok || !body.ok) throw new Error(`Telegram refused the message: ${String(body.description ?? res.status).replaceAll(token, "<token>")}`);

    // A digest that stops arriving should be noticed, so record each send where a watchdog can see it.
    const beat = process.env.HEARTBEAT_FILE;
    if (beat) {
      const { writeFile } = await import("node:fs/promises");
      const now = new Date();
      await writeFile(beat, JSON.stringify({
        job: "what-needs-me", ts: now.toISOString(), status: "ok", summary: text.split("\n")[0].slice(0, 200),
        next_expected: new Date(now.getTime() + 13 * 3600_000).toISOString(),
      }, null, 2));
    }
    return { sent: true };
  },
});
