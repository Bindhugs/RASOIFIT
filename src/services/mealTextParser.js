const NUMBER_WORDS = new Map([
  ["a", 1], ["an", 1], ["one", 1], ["two", 2], ["three", 3], ["four", 4],
  ["five", 5], ["six", 6], ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10],
  ["half", 0.5], ["quarter", 0.25],
]);
const UNIT_WORDS = ["bowls?", "cups?", "glass(?:es)?", "pieces?", "pcs?", "servings?", "plates?", "slices?", "grams?", "g", "tablespoons?", "tbsp", "teaspoons?", "tsp", "milliliters?", "ml"];
const UNIT_PATTERN = new RegExp(`^(?:${UNIT_WORDS.join("|")})$`, "i");

function numberValue(value) {
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return NUMBER_WORDS.get(value.toLowerCase()) ?? null;
}

function normalizeFoodName(value) {
  let name = value.trim().replace(/^(?:of|some|a bit of)\s+/i, "").replace(/[.!?]+$/g, "");
  const irregular = { idlis: "idli", dosas: "dosa", rotis: "roti", chapatis: "chapati", puris: "puri" };
  const lower = name.toLowerCase();
  if (irregular[lower]) return irregular[lower];
  return name;
}

export function parseMealText(input) {
  if (typeof input !== "string") return [];
  const cleaned = input
    .replace(/\b(?:i|we)\s+(?:had|ate|have)\s+/gi, "")
    .replace(/\b(?:and|then)\b/gi, ",")
    .replace(/[\n;]+/g, ",");
  return cleaned.split(",").map((raw, index) => {
    const clause = raw.trim().replace(/^(?:for\s+\w+\s+)?/i, "");
    if (!clause) return null;
    const match = clause.match(/^([\w.]+)\s+(.+)$/);
    if (!match) return { id: index + 1, foodName: normalizeFoodName(clause), quantity: "", unit: "g", needsReview: true };
    const amount = numberValue(match[1]);
    if (amount === null) return { id: index + 1, foodName: normalizeFoodName(clause), quantity: "", unit: "g", needsReview: true };
    let rest = match[2].trim();
    const unitMatch = rest.match(/^([a-z]+)\s+(.+)$/i);
    let unit = "item";
    if (unitMatch && UNIT_PATTERN.test(unitMatch[1])) {
      const normalizedUnit = unitMatch[1].toLowerCase();
      const normalizedUnits = { glass: "glass", glasses: "glass", gram: "g", grams: "g", tablespoon: "tablespoon", tablespoons: "tablespoon", tbsp: "tablespoon", teaspoon: "teaspoon", teaspoons: "teaspoon", tsp: "teaspoon", milliliter: "ml", milliliters: "ml" };
      unit = normalizedUnits[normalizedUnit] || normalizedUnit.replace(/s$/, "");
      rest = unitMatch[2];
    }
    const foodName = normalizeFoodName(rest);
    return { id: index + 1, foodName, quantity: String(amount), unit, needsReview: !foodName || !Number.isFinite(amount) };
  }).filter(Boolean);
}

export function isMealEntryReady(entry) {
  return typeof entry?.foodName === "string" && Boolean(entry.foodName.trim()) && Number.isFinite(Number(entry.quantity)) && Number(entry.quantity) > 0;
}

export const MAX_MEAL_ENTRIES = 12;

export function updateMealEntry(entries, index, changes) {
  return entries.map((entry, current) => current === index ? { ...entry, ...changes } : entry);
}

export function removeMealEntry(entries, index) {
  return entries.filter((_, current) => current !== index);
}

export function addBlankMealEntry(entries) {
  return [...entries, { id: Math.max(0, ...entries.map(entry => entry.id)) + 1, foodName: "", quantity: "", unit: "g", needsReview: true }];
}
