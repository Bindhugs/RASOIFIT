export const MAX_MANUAL_FOODS = 12;

export function shouldOfferManualFoodEntry(error) {
  if (error?.kind === "network") return true;
  if (!Number.isFinite(Number(error?.status))) return true;
  return [401, 403, 408, 429, 500, 502, 503, 504].includes(Number(error.status));
}

export function normalizeManualFoodNames(values) {
  const names = [];
  const seen = new Set();
  for (const value of Array.isArray(values) ? values : []) {
    if (typeof value !== "string") continue;
    const name = value.trim().replace(/\s+/g, " ").slice(0, 120);
    const key = name.toLocaleLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
    if (names.length >= MAX_MANUAL_FOODS) break;
  }
  return names;
}

export function addManualFoodEntry(values) {
  return values.length < MAX_MANUAL_FOODS ? [...values, ""] : values;
}

export function editManualFoodEntry(values, index, value) {
  if (index < 0 || index >= values.length) return values;
  return values.map((entry, current) => current === index ? value.slice(0, 120) : entry);
}

export function removeManualFoodEntry(values, index) {
  return values.filter((_, current) => current !== index);
}

export async function lookupConfirmedFoods(names, searchFoods) {
  return Promise.all(normalizeManualFoodNames(names).map(async name => {
    try {
      const result = await searchFoods(name);
      return { name, foods: Array.isArray(result?.foods) ? result.foods : [], error: "" };
    } catch (error) {
      return { name, foods: [], error: error.message || "The USDA lookup could not be completed." };
    }
  }));
}
