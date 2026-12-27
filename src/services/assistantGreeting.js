const GENERIC_GREETING = "Hello! I’m RASOIFIT’s local food assistant. Ask me about meals, ingredients or nutrition.";
const PERSONALIZED_GREETING = "Hey {nickname}! I'm RASOIFIT's food assistant. What would you like to know about meals, ingredients or nutrition today?";

export function getAssistantGreeting(nickname, translate = value => value) {
  const safeNickname = typeof nickname === "string" ? nickname.trim().slice(0, 40) : "";
  const usableNickname = safeNickname && !/^(null|undefined)$/i.test(safeNickname) ? safeNickname : "";
  if (!usableNickname) return translate(GENERIC_GREETING);
  return translate(PERSONALIZED_GREETING).replace("{nickname}", usableNickname);
}
