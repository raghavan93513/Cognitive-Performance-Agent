// The request body for OpenAI's chat completions, shaped for whichever model OPENAI_MODEL names (default gpt-4o-mini).
// GPT-5 and o-series models are reasoning models: they reject `temperature` and `max_tokens`, and their hidden reasoning
// counts against `max_completion_tokens`, so they get the lowest reasoning effort and room for it. Older models keep the
// original settings. Used by insight.js (session summary) and review.js (daily chat review).
export const chatModel = () => process.env.OPENAI_MODEL || "gpt-4o-mini";

export function chatBody(messages, { temperature, maxTokens }) {
  const model = chatModel(), base = { model, messages, response_format: { type: "json_object" } };
  if (/^gpt-5(-|$)/.test(model)) return { ...base, reasoning_effort: "minimal", max_completion_tokens: maxTokens + 1000 }; // gpt-5, -mini, -nano
  if (/^(gpt-5|o\d)/.test(model)) return { ...base, reasoning_effort: "low", max_completion_tokens: maxTokens + 2000 }; // gpt-5.x, o3, o4-mini
  return { ...base, temperature, max_tokens: maxTokens };
}

/** The request body for a tool-calling turn (the Plan Agent, _agent.js): plain text out, tools offered. */
export function agentBody(messages, tools, { maxTokens = 400 } = {}) {
  const model = chatModel(), base = { model, messages, tools, tool_choice: "auto", parallel_tool_calls: true };
  if (/^gpt-5(-|$)/.test(model)) return { ...base, reasoning_effort: "minimal", max_completion_tokens: maxTokens + 1000 };
  if (/^(gpt-5|o\d)/.test(model)) return { ...base, reasoning_effort: "low", max_completion_tokens: maxTokens + 2000 };
  return { ...base, temperature: 0.2, max_tokens: maxTokens };
}
