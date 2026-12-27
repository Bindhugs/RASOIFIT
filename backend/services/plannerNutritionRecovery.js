function parsedObject(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export const CURRENT_PLANNER_NUTRITION_VERSION = 3;

export function preserveNutritionAfterRefreshFailure(rawNutrition, errorMessage, now = Date.now()) {
  const previous = parsedObject(rawNutrition);
  const methodVersion = Number(previous.nutritionMethodVersion || 0);
  const safeMessage = typeof errorMessage === "string" && errorMessage.trim()
    ? errorMessage
    : "USDA nutrition lookup could not be completed. Try again later.";
  if (methodVersion >= CURRENT_PLANNER_NUTRITION_VERSION) {
    return { ...previous, nutritionCheckedAt: new Date(now).toISOString(), nutritionMessage: safeMessage };
  }

  // Older calculator versions could turn a missing USDA amount into zero.
  // If USDA cannot recheck those records yet, preserve non-zero subtotals and
  // mark legacy zero values unknown until the next retry succeeds.
  const oldTotals = parsedObject(previous.nutrition || previous);
  const nutrients = ["calories", "protein", "carbs", "fats", "fibre", "sugar"];
  const sanitizedTotals = Object.fromEntries(nutrients.map(key => {
    const value = oldTotals[key];
    return [key, typeof value === "number" && Number.isFinite(value) && value !== 0 ? value : null];
  }));
  const nutritionRecords = (Array.isArray(previous.nutritionRecords) ? previous.nutritionRecords : []).map(record => ({
    ...record,
    nutrition: Object.fromEntries(nutrients.map(key => {
      const value = record?.nutrition?.[key];
      return [key, typeof value === "number" && Number.isFinite(value) && value !== 0 ? value : null];
    })),
  }));
  const anyKnown = Object.values(sanitizedTotals).some(value => value !== null);
  return {
    ...previous,
    nutrition: sanitizedTotals,
    nutritionRecords,
    nutritionStatus: anyKnown ? "incomplete" : "unavailable",
    unavailableNutrients: nutrients.filter(key => sanitizedTotals[key] === null),
    nutritionCheckedAt: new Date(now).toISOString(),
    nutritionMessage: safeMessage,
  };
}

export function shouldRefreshSavedPlanNutrition(row, now = Date.now()) {
  if (!row || row.status === "needs_replacement") return false;
  if (!Object.keys(parsedObject(row.ingredient_quantities ?? row.ingredientQuantities)).length) return false;
  const stored = parsedObject(row.nutrition);
  if (!stored.nutritionStatus) {
    const checkedAt = Date.parse(stored.nutritionCheckedAt || "");
    return !Number.isFinite(checkedAt) || now - checkedAt > 15 * 60 * 1000;
  }
  const methodVersion = Number(stored.nutritionMethodVersion || 0);
  if (methodVersion < CURRENT_PLANNER_NUTRITION_VERSION) {
    const checkedAt = Date.parse(stored.nutritionCheckedAt || "");
    return !Number.isFinite(checkedAt) || now - checkedAt > 15 * 60 * 1000;
  }
  const incompleteNeedsAnotherMatch = stored.nutritionStatus === "incomplete"
    && ((Array.isArray(stored.unmatchedIngredients) && stored.unmatchedIngredients.length > 0) || (Array.isArray(stored.lookupErrors) && stored.lookupErrors.length > 0));
  if (stored.nutritionStatus !== "unavailable" && !incompleteNeedsAnotherMatch) return false;
  if (Number(stored.nutritionMethodVersion || 0) < CURRENT_PLANNER_NUTRITION_VERSION) return true;
  const checkedAt = Date.parse(stored.nutritionCheckedAt || "");
  return !Number.isFinite(checkedAt) || now - checkedAt > 15 * 60 * 1000;
}
