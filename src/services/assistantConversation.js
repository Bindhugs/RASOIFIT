const STORAGE_PREFIX = "rasoifit-assistant-conversation:";
const MAX_MESSAGES = 200;
const MAX_MESSAGE_LENGTH = 6000;
function isOutdatedNicknamePrompt(text) {
  const normalized = String(text || "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
  return /\benter (?:a |your )?nickname\b/u.test(normalized)
    && /\b40 characters\b/u.test(normalized)
    && /\bskip this step\b/u.test(normalized);
}

export function sanitizeAssistantReply(reply, fallback) {
  const cleanReply = typeof reply === "string" ? reply.trim() : "";
  return cleanReply && !isOutdatedNicknamePrompt(cleanReply) ? cleanReply : fallback;
}

function defaultStorage() {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getAssistantConversationKey(storage = defaultStorage()) {
  try {
    const id = JSON.parse(storage?.getItem("rasoifit-user") || "null")?.id;
    const safeId = String(id ?? "").trim();
    return safeId && /^[A-Za-z0-9_-]{1,100}$/.test(safeId)
      ? `${STORAGE_PREFIX}user:${safeId}`
      : `${STORAGE_PREFIX}guest`;
  } catch {
    return `${STORAGE_PREFIX}guest`;
  }
}

function normalizeMessages(messages) {
  return (Array.isArray(messages) ? messages : []).flatMap(item => {
    if (!item || !["user", "assistant", "error"].includes(item.role) || typeof item.text !== "string") return [];
    const text = item.text.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (isOutdatedNicknamePrompt(text)) return [];
    return text ? [{ role: item.role, text }] : [];
  }).slice(-MAX_MESSAGES);
}

export function readAssistantConversation(key, storage = defaultStorage()) {
  try {
    const saved = JSON.parse(storage?.getItem(key) || "null");
    return {
      messages: normalizeMessages(saved?.messages),
      draft: typeof saved?.draft === "string" ? saved.draft.slice(0, MAX_MESSAGE_LENGTH) : "",
      scrollTop: Number.isFinite(saved?.scrollTop) && saved.scrollTop >= 0 ? saved.scrollTop : 0,
    };
  } catch {
    return { messages: [], draft: "", scrollTop: 0 };
  }
}

export function saveAssistantConversation(key, conversation, storage = defaultStorage()) {
  try {
    if (!storage || !key) return false;
    storage.setItem(key, JSON.stringify({
      messages: normalizeMessages(conversation?.messages),
      draft: typeof conversation?.draft === "string" ? conversation.draft.slice(0, MAX_MESSAGE_LENGTH) : "",
      scrollTop: Number.isFinite(conversation?.scrollTop) && conversation.scrollTop >= 0 ? conversation.scrollTop : 0,
    }));
    return true;
  } catch {
    return false;
  }
}
