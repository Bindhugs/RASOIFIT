const NUTRIENTS = ["calories", "protein", "carbs", "fats", "fibre", "sugar"];

function parsedObject(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function parsedIds(value) {
  let ids = value;
  if (typeof value === "string") {
    try { ids = JSON.parse(value || "[]"); } catch { ids = []; }
  }
  return Array.isArray(ids) ? [...new Set(ids.filter(id => Number.isInteger(id) && id > 0))] : [];
}

function parsedArray(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function scaledNutrients(values, factor) {
  return Object.fromEntries(NUTRIENTS.map(key => {
    const value = values?.[key];
    return [key, value === null || value === undefined || value === "" || !Number.isFinite(Number(value))
      ? null
      : Math.round(Number(value) * factor * 10) / 10];
  }));
}

export function buildPlannedConsumptionEntries(meal) {
  const nutritionData = parsedObject(meal.nutrition);
  const totals = nutritionData.nutrition && typeof nutritionData.nutrition === "object"
    ? nutritionData.nutrition
    : nutritionData;
  const assignedIds = parsedIds(meal.assigned_family_member_ids ?? meal.assignedFamilyMemberIds);
  const targetScope = meal.target_scope || meal.targetScope || "owner";
  const recipients = targetScope === "member"
    ? [{ familyMemberId: meal.family_member_id ?? meal.familyMemberId ?? null, portion: "Member-specific planned serving" }]
    : targetScope === "shared"
      ? [{ familyMemberId: null, portion: "Shared meal serving" }, ...assignedIds.map(familyMemberId => ({ familyMemberId, portion: "Shared meal serving" }))]
      : [{ familyMemberId: null, portion: "Planned serving" }];
  const storedServingCount = Number(meal.serving_count ?? meal.servingCount);
  const servingCount = Number.isInteger(storedServingCount) && storedServingCount > 0
    ? storedServingCount
    : recipients.length;
  const factor = targetScope === "shared" ? 1 / servingCount : 1;
  const quantities = parsedObject(meal.ingredient_quantities ?? meal.ingredientQuantities);
  const records = Array.isArray(nutritionData.nutritionRecords) ? nutritionData.nutritionRecords : [];
  const storedStatus = nutritionData.nutritionStatus;
  const nutritionStatus = ["verified", "incomplete", "unavailable"].includes(storedStatus)
    ? storedStatus
    : Object.values(totals).some(value => typeof value === "number" && Number.isFinite(value)) ? "incomplete" : "unavailable";

  return recipients.map(recipient => {
    const nutrition = scaledNutrients(totals, factor);
    const estimatedCost = meal.estimated_cost ?? meal.estimatedCost;
    const nutritionDetails = records.map(record => {
      const grams = Number(record.grams);
      return {
        fdcId: record.fdcId,
        foodName: record.foodName || record.description || "",
        dataType: record.dataType || "USDA FoodData Central",
        sourceUrl: record.sourceUrl || (Number.isInteger(record.fdcId) ? `https://fdc.nal.usda.gov/food/${record.fdcId}` : null),
        referenceGrams: 100,
        portionDescription: `${record.foodName || "Ingredient"} recipe amount`,
        grams: Number.isFinite(grams) ? Math.round(grams * factor * 10) / 10 : null,
        nutrition: scaledNutrients(record.nutrition, factor),
      };
    });

    return {
      familyMemberId: recipient.familyMemberId,
      portion: recipient.portion,
      nutrition,
      nutritionStatus,
      nutritionDetails,
      consumedIngredients: parsedArray(meal.ingredients),
      ingredientQuantities: Object.fromEntries(Object.entries(quantities).map(([name, grams]) => {
        const value = Number(grams);
        return [name, Number.isFinite(value) ? Math.round(value * factor * 10) / 10 : grams];
      })),
      estimatedCost: estimatedCost === null || estimatedCost === undefined || estimatedCost === "" || !Number.isFinite(Number(estimatedCost))
        ? null
        : Math.round(Number(estimatedCost) * factor * 100) / 100,
    };
  });
}

/** Refresh only linked consumption rows whose complete nutrition payload was previously missing. */
export function refreshMissingPlannedConsumptionNutrition(db, meal, userId) {
  const update = db.prepare(`UPDATE meal_history SET
    calories=?,protein=?,carbs=?,fats=?,sugar=?,fibre=?,nutrition_status=?,nutrition_details=?,
    consumed_ingredients=?,ingredient_quantities=?,estimated_cost=?
    WHERE user_id=? AND planned_meal_id=? AND IFNULL(family_member_id,0)=IFNULL(?,0)
      AND nutrition_status IN ('unknown','unavailable')
      AND calories IS NULL AND protein IS NULL AND carbs IS NULL AND fats IS NULL AND sugar IS NULL AND fibre IS NULL`);
  return buildPlannedConsumptionEntries(meal).reduce((count, entry) => count + update.run(
    entry.nutrition.calories,
    entry.nutrition.protein,
    entry.nutrition.carbs,
    entry.nutrition.fats,
    entry.nutrition.sugar,
    entry.nutrition.fibre,
    entry.nutritionStatus,
    JSON.stringify(entry.nutritionDetails),
    JSON.stringify(entry.consumedIngredients),
    JSON.stringify(entry.ingredientQuantities),
    entry.estimatedCost,
    userId,
    meal.id,
    entry.familyMemberId,
  ).changes, 0);
}
