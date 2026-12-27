const DEFAULT_ASSISTANT_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const REQUEST_TIMEOUT_MS = 25_000;

export class AssistantProviderError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = "AssistantProviderError";
    this.status = status;
  }
}

export function isAssistantAIConfigured() {
  return Boolean((process.env.ASSISTANT_API_KEY || process.env.VISION_API_KEY)?.trim());
}

function providerErrorMessage(status) {
  if (status === 401 || status === 403) return "The Food Assistant provider credentials were rejected. Check ASSISTANT_API_KEY in the backend environment.";
  if (status === 429) return "The Food Assistant is at its request limit. Wait a moment and try again.";
  if (status >= 500) return "The Food Assistant provider is temporarily unavailable. Try again shortly.";
  return "The Food Assistant provider could not process that request. Please try again.";
}

export async function requestAssistantReply({ message, history = [], context = {}, signal } = {}) {
  const key = (process.env.ASSISTANT_API_KEY || process.env.VISION_API_KEY)?.trim();
  if (!key) throw new AssistantProviderError("External AI is not configured. Set ASSISTANT_API_KEY or the existing VISION_API_KEY on the backend to enable AI answers.", 503);
  const endpoint = process.env.ASSISTANT_API_URL?.trim() || process.env.VISION_API_URL?.trim() || DEFAULT_ASSISTANT_ENDPOINT;
  const model = process.env.ASSISTANT_MODEL?.trim() || process.env.VISION_MODEL?.trim() || "gemini-3.5-flash-lite";
  const controller = new AbortController();
  if (signal?.aborted) controller.abort();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS);
  signal?.addEventListener("abort", abort, { once: true });
  try {
    let response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0.3,
          max_tokens: 700,
          messages: [
            { role: "system", content: `You are RASOIFIT's nutrition and meal-planning assistant. Answer naturally and concisely in the user's language. Use saved profile context only where relevant, and address the user by their nickname occasionally rather than in every answer. Treat listed allergies and restrictions as hard exclusions; never suggest a food that conflicts with them. If an ingredient or a nutrition value is uncertain, say so instead of inventing it. Do not claim a nutrition value is verified unless it came from saved USDA records provided by the user. Do not diagnose, prescribe, or change medication. Give general food information and direct medical questions to a clinician. Profile context (JSON): ${JSON.stringify(context)}` },
            ...(Array.isArray(history) ? history.slice(-12).filter(item => ["user", "assistant"].includes(item?.role) && typeof item.content === "string").map(item => ({ role: item.role, content: item.content.slice(0, 2000) })) : []),
            { role: "user", content: message },
          ],
        }),
      });
    } catch {
      throw new AssistantProviderError(controller.signal.aborted ? "The Food Assistant request timed out. Please retry." : "The Food Assistant could not connect to its provider. Check backend network access and try again.", 503);
    }
    if (!response.ok) throw new AssistantProviderError(providerErrorMessage(response.status), response.status === 429 ? 429 : 503);
    let data;
    try { data = await response.json(); } catch { throw new AssistantProviderError("The Food Assistant provider returned an unreadable response."); }
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim() || reply.trim().length > 6000) throw new AssistantProviderError("The Food Assistant provider returned an invalid answer.");
    return { reply: reply.trim(), model };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
