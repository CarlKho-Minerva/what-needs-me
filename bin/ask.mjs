#!/usr/bin/env node
// Ask a running What Needs Me from the terminal.
//   npm run ask                         what needs me right now?
//   npm run ask -- "why is the GPU box down?"
//   npm run ask -- --send               and send the answer to my phone
// Start the agent first with `npm run dev` (or point EVE_URL at another server).
import { Client } from "eve/client";

const args = process.argv.slice(2);
const send = args.includes("--send");
const question = args.filter((a) => a !== "--send").join(" ") || "What needs me right now?";
const message = send ? `${question}\n\nWhen the message is ready, send it to my phone with send_to_phone.` : question;
const client = new Client({ baseUrl: process.env.EVE_URL || "http://127.0.0.1:2000" });
const { delivery } = await client.sessions.create({ message });
const result = await delivery.result();
if (result.status === "failed") {
  console.error(`failed: ${result.error?.code} ${result.error?.message}`);
  process.exit(1);
}
console.log(result.reply);
