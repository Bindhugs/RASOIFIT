export const PLANNED_MEAL_TYPES = ["breakfast", "lunch", "snacks", "dinner"];

export function orderMealsByType(meals) {
  const order = new Map(PLANNED_MEAL_TYPES.map((mealType, index) => [mealType, index]));
  return (Array.isArray(meals) ? meals : []).map((meal, index) => ({ meal, index }))
    .sort((first, second) => (order.get(first.meal?.mealType) ?? PLANNED_MEAL_TYPES.length) - (order.get(second.meal?.mealType) ?? PLANNED_MEAL_TYPES.length) || first.index - second.index)
    .map(item => item.meal);
}

export function getUnavailableRecommendationError(recommendations, familyMode = false) {
  const results = Array.isArray(recommendations) ? recommendations : [];
  const unavailableIndex = results.findIndex(result => {
    const hasOwnerMeals = Array.isArray(result?.meals) && result.meals.length > 0;
    const hasSharedMeals = familyMode && Array.isArray(result?.sharedMeals) && result.sharedMeals.length > 0;
    return !hasOwnerMeals && !hasSharedMeals;
  });
  if (unavailableIndex === -1) return null;

  const response = results[unavailableIndex];
  const mealType = PLANNED_MEAL_TYPES[unavailableIndex];
  const reason = familyMode ? response?.sharedUnavailableReason || response?.unavailableReason : response?.unavailableReason;
  const diagnostics = familyMode ? response?.sharedDiagnostics || response?.diagnostics : response?.diagnostics;
  if (!diagnostics || typeof reason !== "string" || !reason.trim()) {
    return `The planner service returned an incomplete ${mealType} response. Restart the backend and try again.`;
  }
  return reason;
}

function localIsoDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function selectMeal(options, usedCounts, recentNames, remainingBudget, servingCount = 1) {
  if (!Array.isArray(options) || options.length === 0) return null;
  const prepared = options.map(meal => {
    const cost = Number(meal.estimatedCost);
    const validCost = Number.isFinite(cost) && cost >= 0;
    const count = usedCounts.get(meal.name) || 0;
    return {
      meal,
      cost: validCost ? cost : null,
      count,
      recent: recentNames.has(meal.name),
      withinBudget: remainingBudget === null || !validCost || cost * servingCount <= remainingBudget,
      score: Number.isFinite(meal.score) ? meal.score : 0,
    };
  });
  prepared.sort((a, b) =>
    Number(a.recent) - Number(b.recent) ||
    Number(b.withinBudget) - Number(a.withinBudget) ||
    a.count - b.count ||
    (a.cost ?? Number.POSITIVE_INFINITY) - (b.cost ?? Number.POSITIVE_INFINITY) ||
    b.score - a.score ||
    a.meal.name.localeCompare(b.meal.name));
  return prepared[0] || null;
}

function toPlanMeal(selected, mealType, dailyBudget, target, usedCounts, unavailableReason) {
  const meal = selected?.meal;
  if (!meal) return {
    name: `No suitable ${mealType} recommendation available`,
    mealType,
    ingredients: [],
    nutrition: {},
    available: false,
    unavailableReason: unavailableReason || "No suitable recipe passed the current planner checks.",
    estimatedCost: null,
    ...target,
  };
  usedCounts.set(meal.name, (usedCounts.get(meal.name) || 0) + 1);
  return {
    name: meal.name,
    description: meal.instructions?.[0] || "Prepared from the listed ingredients.",
    mealType,
    budget: dailyBudget,
    ingredients: meal.ingredients || [],
    ingredientQuantities: Object.fromEntries(Object.entries(meal.ingredientQuantities || {}).map(([ingredient, grams]) => [ingredient, Math.round(Number(grams) / Math.max(Number(meal.servings) || 1, 1) * (target.servingCount || 1) * 10) / 10])),
    missingIngredients: meal.missingIngredients || [],
    nutrition: meal.nutrition || {},
    estimatedCost: selected.cost === null ? null : Math.round(selected.cost * (target.servingCount || 1) * 100) / 100,
    servingCount: target.servingCount || 1,
    assignedFamilyMemberIds: Array.isArray(target.assignedFamilyMemberIds) ? target.assignedFamilyMemberIds : [],
    prepTime: meal.prepTime,
    instructions: meal.instructions || [],
    preparationMode: meal.preparationMode || "stove",
    available: true,
    ...target,
  };
}

export function buildCalendarDays({
  durationDays,
  startDate,
  mealOptions,
  budget = null,
  familyMode = false,
  familyOptions = [],
  sharedMealOptions = [],
  unavailableReasons = [],
}) {
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) throw new RangeError("Plan duration must be between 1 and 365 days.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || "")) throw new TypeError("A valid start date is required.");
  if (!Array.isArray(mealOptions) || mealOptions.length !== PLANNED_MEAL_TYPES.length) throw new TypeError("Recommendations must cover all four meal types.");
  const start = new Date(`${startDate}T12:00:00`);
  if (Number.isNaN(start.getTime()) || localIsoDate(start) !== startDate) throw new TypeError("A valid start date is required.");
  const memberTemplates = [...new Map(familyOptions.flatMap(items => Array.isArray(items) ? items : []).map(member => [member.memberId, member])).values()];
  const recentByTypeAndTarget = new Map();
  const countsByTypeAndTarget = new Map();
  const days = [];

  for (let dayIndex = 0; dayIndex < durationDays; dayIndex += 1) {
    const date = new Date(start);
    date.setDate(date.getDate() + dayIndex);
    let dailyCost = 0;
    let costComplete = true;
    let estimatedCalories = 0;
    let caloriesComplete = true;
    const meals = [];

    const planOne = (mealType, options, target, unavailableReason) => {
      const key = `${mealType}:${target.targetScope}:${target.familyMemberId ?? "owner"}`;
      const counts = countsByTypeAndTarget.get(key) || new Map();
      const recent = recentByTypeAndTarget.get(key) || [];
      const selected = selectMeal(options, counts, new Set(recent.slice(-6)), budget === null ? null : budget - dailyCost, target.servingCount || 1);
      const planned = toPlanMeal(selected, mealType, budget, target, counts, unavailableReason);
      countsByTypeAndTarget.set(key, counts);
      const names = recentByTypeAndTarget.get(key) || [];
      if (planned.available) names.push(planned.name);
      recentByTypeAndTarget.set(key, names);
      if (typeof planned.estimatedCost === "number") dailyCost += planned.estimatedCost;
      else costComplete = false;
      const calories = planned.nutrition?.calories;
      if (typeof calories === "number" && Number.isFinite(calories)) estimatedCalories += calories * (target.servingCount || 1);
      else caloriesComplete = false;
      meals.push(planned);
    };

    PLANNED_MEAL_TYPES.forEach((mealType, mealIndex) => {
      const sharedOptions = sharedMealOptions[mealIndex];
      if (familyMode && Array.isArray(sharedOptions) && sharedOptions.length) {
        planOne(mealType, sharedOptions, {
          targetScope: "shared",
          servingCount: memberTemplates.length + 1,
          assignedFamilyMemberIds: memberTemplates.map(member => member.memberId).filter(Number.isInteger),
        });
        return;
      }
      planOne(mealType, mealOptions[mealIndex], { targetScope: "owner", servingCount: 1 }, unavailableReasons[mealIndex]);
      if (familyMode) {
        const familyForType = Array.isArray(familyOptions[mealIndex]) ? familyOptions[mealIndex] : [];
        for (const member of memberTemplates) {
          const targetMember = familyForType.find(item => item.memberId === member.memberId) || { ...member, meals: [] };
          planOne(mealType, targetMember.meals, { targetScope: "member", familyMemberId: member.memberId, familyMemberName: member.memberName, servingCount: 1 }, targetMember.unavailableReason);
        }
      }
    });

    days.push({
      planDate: localIsoDate(date),
      meals,
      estimatedCalories: caloriesComplete && meals.length ? Math.round(estimatedCalories) : null,
      estimatedCost: costComplete && meals.length ? Math.round(dailyCost * 100) / 100 : null,
      dailyBudget: budget,
      overBudget: budget !== null && dailyCost > budget,
    });
  }
  return days;
}

/** Build one independently filtered four-slot schedule per saved family member. */
export function buildFamilyCalendarDays({ durationDays, startDate, recommendations, budget = null }) {
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) throw new RangeError("Plan duration must be between 1 and 365 days.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || "")) throw new TypeError("A valid start date is required.");
  if (!Array.isArray(recommendations) || recommendations.length !== PLANNED_MEAL_TYPES.length) throw new TypeError("Recommendations must cover all four meal types.");
  const start = new Date(`${startDate}T12:00:00`);
  if (Number.isNaN(start.getTime()) || localIsoDate(start) !== startDate) throw new TypeError("A valid start date is required.");
  const members = [...new Map(recommendations.flatMap(result => Array.isArray(result?.familyRecommendations) ? result.familyRecommendations : [])
    .filter(member => Number.isInteger(Number(member?.memberId)) && Number(member.memberId) > 0)
    .map(member => [Number(member.memberId), { memberId: Number(member.memberId), memberName: member.memberName || "Family member" }])).values()];
  const recent = new Map();
  const days = [];
  for (let dayIndex = 0; dayIndex < durationDays; dayIndex += 1) {
    const date = new Date(start);
    date.setDate(date.getDate() + dayIndex);
    const meals = [];
    for (const member of members) {
      PLANNED_MEAL_TYPES.forEach((mealType, mealIndex) => {
        const recommendation = recommendations[mealIndex]?.familyRecommendations?.find(item => Number(item.memberId) === member.memberId);
        const options = Array.isArray(recommendation?.meals) ? recommendation.meals : [];
        const historyKey = `${member.memberId}:${mealType}`;
        const recentNames = recent.get(historyKey) || [];
        const availableOptions = options.filter(item => item && typeof item.name === "string" && item.name.trim());
        const meal = availableOptions.find(item => !recentNames.slice(-6).includes(item.name)) || availableOptions[dayIndex % Math.max(availableOptions.length, 1)] || null;
        if (meal) {
          recentNames.push(meal.name);
          recent.set(historyKey, recentNames);
        }
        const servings = Math.max(1, Number(meal?.servings) || 1);
        meals.push(meal ? {
          name: meal.name,
          description: meal.instructions?.[0] || "Prepared from the listed ingredients.",
          mealType,
          budget,
          ingredients: Array.isArray(meal.ingredients) ? meal.ingredients : [],
          ingredientQuantities: Object.fromEntries(Object.entries(meal.ingredientQuantities || {})
            .filter(([, grams]) => Number.isFinite(Number(grams)) && Number(grams) > 0)
            .map(([ingredient, grams]) => [ingredient, Math.round(Number(grams) / servings * 10) / 10])),
          missingIngredients: Array.isArray(meal.missingIngredients) ? meal.missingIngredients : [],
          nutrition: {},
          estimatedCost: meal.estimatedCost === null || meal.estimatedCost === undefined || meal.estimatedCost === "" || !Number.isFinite(Number(meal.estimatedCost)) ? null : Math.round(Number(meal.estimatedCost) * 100) / 100,
          prepTime: Number.isInteger(meal.prepTime) ? meal.prepTime : null,
          instructions: Array.isArray(meal.instructions) ? meal.instructions : [],
          preparationMode: meal.preparationMode || "stove",
          available: true,
          targetScope: "member",
          familyMemberId: member.memberId,
          familyMemberName: member.memberName,
          servingCount: 1,
          assignedFamilyMemberIds: [],
        } : {
          name: `No suitable ${mealType} recommendation available`,
          mealType,
          ingredients: [],
          ingredientQuantities: {},
          nutrition: {},
          estimatedCost: null,
          available: false,
          unavailableReason: recommendation?.unavailableReason || `No suitable ${mealType} recommendation passed ${member.memberName}'s saved profile checks.`,
          targetScope: "member",
          familyMemberId: member.memberId,
          familyMemberName: member.memberName,
          servingCount: 1,
          assignedFamilyMemberIds: [],
        });
      });
    }
    days.push({ planDate: localIsoDate(date), meals, estimatedCalories: null, estimatedCost: null, dailyBudget: budget, overBudget: false });
  }
  return days;
}
