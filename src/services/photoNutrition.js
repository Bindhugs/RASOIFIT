import { foodSwaps } from "./foodSwaps.js";
import { isFoodSwapEligible } from "./healthySwapEligibility.js";

const NUTRIENT_THRESHOLDS = {
  sodium: { value: 460, unit: "mg", label: "Sodium" },
  saturatedFat: { value: 4, unit: "g", label: "Saturated fat" },
  addedSugar: { value: 10, unit: "g", label: "Added sugar" },
};

const CONCERN_SWAPS = {
  sodium: [
    { id: "salty-chips", pattern: /\b(chips|crisps|namkeen)\b/i },
    { id: "instant-noodles", pattern: /\b(noodles|ramen)\b/i },
  ],
  saturatedFat: [
    { id: "fried-snacks", pattern: /\b(fried|pakora|pakoda|samosa|bhaji)\b/i },
    { id: "fried-paratha", pattern: /\b(paratha)\b/i },
    { id: "mayo-dressing", pattern: /\b(mayonnaise|mayo|dressing)\b/i },
  ],
  addedSugar: [
    { id: "sweet-drinks", pattern: /\b(soft drink|soda|sweet drink)\b/i },
    { id: "sweet-cereal", pattern: /\b(cereal)\b/i },
    { id: "frequent-sweets", pattern: /\b(sweet|dessert|candy|chocolate)\b/i },
    { id: "sweet-tea", pattern: /\b(tea)\b/i },
  ],
};

export function findPhotoNutritionConcerns(nutrition) {
  return Object.entries(NUTRIENT_THRESHOLDS).flatMap(([key, threshold]) => {
    const amount = nutrition?.[key];
    return typeof amount === "number" && Number.isFinite(amount) && amount >= threshold.value
      ? [{ key, label: threshold.label, amount, unit: threshold.unit, threshold: threshold.value }]
      : [];
  });
}

const VERIFIED_PREPARATION_LABELS = new Set(["boiled", "canned", "cooked", "frozen", "plain", "prepared", "raw", "steamed"]);
const VERIFIED_FOOD_DESCRIPTORS = { sambar: new Set(["vegetable", "stew"]) };

export function findUnambiguousFoodRecord(query, foods = []) {
  const normalizeWords = value => String(value || "").toLocaleLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const queryWords = normalizeWords(query);
  if (!queryWords.length) return null;
  const plausible = foods.filter(food => {
    const recordWords = normalizeWords(food.description);
    if (!queryWords.every(word => recordWords.includes(word))) return false;
    const addedWords = recordWords.filter(word => !queryWords.includes(word));
    const queryDescriptorAllowlist = VERIFIED_FOOD_DESCRIPTORS[queryWords.join(" ")] || new Set();
    return addedWords.every(word => VERIFIED_PREPARATION_LABELS.has(word) || queryDescriptorAllowlist.has(word));
  });
  return plausible.length === 1 ? plausible[0] : null;
}

export function getPhotoFoodSwaps(foodName, concernKey, profile = null) {
  const matchingRules = (CONCERN_SWAPS[concernKey] || []).filter(rule => rule.pattern.test(foodName));
  return matchingRules
    .map(rule => foodSwaps.find(swap => swap.id === rule.id))
    .filter(swap => swap && isFoodSwapEligible(swap, profile));
}
