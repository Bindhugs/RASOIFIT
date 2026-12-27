const ALLERGEN_GROUPS = [
  ["dairy", "milk", "curd", "yogurt", "butter", "cream", "paneer"],
  ["egg", "eggs", "albumin"],
  ["gluten", "wheat", "atta", "barley", "rye"],
  ["peanut", "groundnut"],
  ["tree nut", "almond", "cashew", "walnut", "pistachio", "hazelnut"],
  ["soy", "soya", "soybean"],
  ["sesame", "sesame seed", "tahini"],
  ["fish", "salmon", "tuna", "cod"],
  ["shellfish", "shrimp", "prawn", "crab", "lobster"],
];

function normalized(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

export function swapHasAllergen(swap, allergy) {
  const normalizedAllergy = normalized(allergy);
  if (!normalizedAllergy) return false;
  const alternatives = [...(swap.allergens || []), ...(swap.ingredients || [])].map(normalized);
  if (alternatives.some(value => value === normalizedAllergy || value.includes(normalizedAllergy) || normalizedAllergy.includes(value))) return true;
  return ALLERGEN_GROUPS.some(group => {
    const matches = value => group.some(item => value === item || value.includes(item));
    return matches(normalizedAllergy) && alternatives.some(matches);
  });
}

export function isFoodSwapEligible(swap, profile = null) {
  const dietaryType = profile?.dietary_type || "";
  const dietMatches = !dietaryType || !["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"].includes(dietaryType) || swap.diets.includes(dietaryType);
  const allergyMatches = !(profile?.allergies || []).some(allergy => swapHasAllergen(swap, allergy));
  const restrictions = [...(profile?.preferences || []), ...(profile?.restrictions || []), ...(profile?.health_conditions || [])]
    .map(value => String(value).toLowerCase());
  const alternativeText = `${swap.alternative} ${(swap.ingredients || []).join(" ")}`.toLowerCase();
  const dislikedIngredients = ["onion", "garlic", "milk", "dairy", "egg", "meat", "chicken", "fish", "peanut", "groundnut", "wheat", "gluten", "soy", "soya", "sesame", "salt", "sugar"];
  const dislikedMatch = restrictions.some(restriction => dislikedIngredients.some(ingredient =>
    new RegExp(`(?:\\bno\\s+(?:added\\s+)?|\\bavoid(?:ing)?\\s+|\\bdislike(?:d)?\\s+|\\bwithout\\s+|\\bexclude\\s+)${ingredient}\\b`, "i").test(restriction) &&
      new RegExp(`\\b${ingredient}\\b`, "i").test(alternativeText),
  ));
  const diabetes = restrictions.some(value => /diabet|blood sugar/.test(value));
  const bloodPressure = restrictions.some(value => /blood pressure|hypertension|sodium|salt/.test(value));
  const swapText = `${swap.alternative} ${swap.benefit}`.toLowerCase();
  const healthMatches = !(diabetes && /sugar|sweet|syrup/.test(swapText) && !/reduc|less|without|unsweetened|no added/.test(swapText)) &&
    !(bloodPressure && /salt|sodium|salty/.test(swapText) && !/less|reduc|plain|without/.test(swapText));
  return dietMatches && allergyMatches && healthMatches && !dislikedMatch;
}
