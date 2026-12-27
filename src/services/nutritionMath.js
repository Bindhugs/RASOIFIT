export const NUTRITION_KEYS = ["calories", "protein", "carbs", "fats", "fibre", "sugar", "sodium", "saturatedFat", "addedSugar"];

export function scaleNutritionForGrams(nutrients, grams) {
  if (!Number.isFinite(grams) || grams <= 0) return null;
  return Object.fromEntries(NUTRITION_KEYS.map(key => {
    const value = nutrients?.[key];
    return [key, value === null || value === undefined || value === "" || !Number.isFinite(Number(value))
      ? null
      : Math.round(Number(value) * grams / 100 * 10) / 10];
  }));
}
