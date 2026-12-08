import { defineSchedule } from "eve/schedules";

export default defineSchedule({
  cron: "0 8 * * *",
  timezone: process.env.DIGEST_TIMEZONE || "America/Los_Angeles",
  content: "Write the morning message for the last 12 hours and send it to my phone with send_to_phone.",
});
