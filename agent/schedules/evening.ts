import { defineSchedule } from "eve/schedules";

export default defineSchedule({
  cron: "0 20 * * *",
  timezone: process.env.DIGEST_TIMEZONE || "America/Los_Angeles",
  content: "Write the evening message for the last 12 hours and send it to my phone with send_to_phone.",
});
