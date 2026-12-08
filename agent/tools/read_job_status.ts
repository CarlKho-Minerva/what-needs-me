import { defineTool } from "eve/tools";
import { z } from "zod";
import { readJobs } from "../lib/jobs.ts";

export default defineTool({
  description:
    "Read every job's latest heartbeat (one JSON file per job) and return the jobs that are failing, warning or " +
    "late, with each job's own one-line summary. Healthy jobs are only counted.",
  inputSchema: z.object({}),
  async execute() {
    return readJobs(process.env.HEARTBEATS_DIR || "examples/heartbeats");
  },
});
