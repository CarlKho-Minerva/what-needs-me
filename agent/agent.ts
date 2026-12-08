import { defineAgent } from "eve";
import { writeHeartbeat } from "./lib/heartbeat.ts";
import { makeModelFetch } from "./lib/model-fetch.ts";

// Reads alerts and job heartbeats, writes one plain message. No shell, no file editing, no web.
//
// Pick a model with environment variables:
//   MODEL_BASE_URL + MODEL_API_KEY + MODEL_ID  any OpenAI-compatible endpoint (Gemini, OpenRouter, LM Studio, Ollama)
//   ANTHROPIC_API_KEY                          Anthropic directly
//   nothing                                    the Vercel AI Gateway
//   MODEL_ID may list several models, comma-separated: when one is out of quota, calls move to the next.
async function model() {
  const { MODEL_BASE_URL, MODEL_API_KEY, MODEL_ID, ANTHROPIC_API_KEY } = process.env;
  if (MODEL_BASE_URL) {
    const { createOpenAICompatible } = await import("@ai-sdk/openai-compatible");
    const models = (MODEL_ID || "gemini-3.6-flash").split(",").map((s) => s.trim()).filter(Boolean);
    const provider = createOpenAICompatible({
      name: "custom", baseURL: MODEL_BASE_URL, apiKey: MODEL_API_KEY, includeUsage: true,
      fetch: makeModelFetch({
        models,
        onGiveUp: (why) => writeHeartbeat("fail", `The model refused, so nothing was sent: ${why}.`).catch(() => {}),
      }),
    });
    return provider(models[0]);
  }
  if (ANTHROPIC_API_KEY) {
    const { anthropic } = await import("eve/models/anthropic");
    return anthropic();
  }
  return "anthropic/claude-sonnet-5";
}

export default defineAgent({
  model: await model(),
  // A custom endpoint's model is not in the Gateway catalog, so eve needs its context size to know when to compact.
  ...(process.env.MODEL_BASE_URL ? { modelContextWindowTokens: Number(process.env.MODEL_CONTEXT_TOKENS) || 128_000 } : {}),
  defaultTools: false,
});
