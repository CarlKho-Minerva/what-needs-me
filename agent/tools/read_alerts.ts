import { defineTool } from "eve/tools";
import { z } from "zod";
import { readAlerts } from "../lib/alerts.ts";

export default defineTool({
  description:
    "Read the alert log (one JSON object per line) for the last N hours. Repeats are folded into one entry with a " +
    "count, so fifty pages about the same outage come back as one item told fifty times.",
  inputSchema: z.object({
    hours: z.number().min(1).max(168).default(12).describe("How far back to read."),
  }),
  async execute({ hours }) {
    return readAlerts(process.env.ALERTS_LOG || "examples/alerts.jsonl", hours);
  },
});
