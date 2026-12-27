export function friendlyNutritionMessage(value) {
  const message = typeof value === "string" ? value.trim() : value?.message?.trim?.() || "";
  if (!message) return "Nutrition information could not be completed. Please try again.";
  if (/quota|rate.?limit|too many requests|capacity/i.test(message)) {
    return "Nutrition information is busy right now. Please wait a moment and try again.";
  }
  if (/timed? out|timeout|took too long/i.test(message)) {
    return "The nutrition request took too long. Please try again.";
  }
  if (/no .*(record|match|result)|not found|no suitable/i.test(message)) {
    return "No matching nutrition information was found. Try another food name.";
  }
  if (/could not be reached|network|connection|temporar|service unavailable/i.test(message)) {
    return "Nutrition information is temporarily unavailable. Please try again.";
  }
  if (/api key|api endpoint|provider|backend|gemini|fooddata|food data central|\busda\b|credential|configuration|model response/i.test(message)) {
    return "Nutrition information is temporarily unavailable. Please try again.";
  }
  if (/invalid image|unsupported image/i.test(message)) {
    return "This image format cannot be analyzed. Choose a JPEG, PNG or WebP image.";
  }
  if (message.length <= 180 && !/\b(?:http|status\s*\d{3}|stack|token|header|trace)\b/i.test(message)) return message;
  return "Nutrition information could not be completed. Please try again.";
}
