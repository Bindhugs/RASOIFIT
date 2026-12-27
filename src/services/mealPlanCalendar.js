export const PLANNED_MEAL_TYPES = ["breakfast", "lunch", "snacks", "dinner"];

export function buildCalendarDays({ durationDays, startDate, mealOptions, budget, familyMode = false, familyOptions = [], sharedMealOptions = [] }) {
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) throw new RangeError("Plan duration must be between 1 and 365 days.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || "")) throw new TypeError("A valid start date is required.");
  if (!Array.isArray(mealOptions) || mealOptions.length !== PLANNED_MEAL_TYPES.length) throw new TypeError("Recommendations must cover all four meal types.");
  const start = new Date(`${startDate}T12:00:00`);
  const normalizedStart = Number.isNaN(start.getTime()) ? "" : `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  if (normalizedStart !== startDate) throw new TypeError("A valid start date is required.");
  const memberTemplates = [...new Map(familyOptions.flatMap(items => Array.isArray(items) ? items : []).map(member => [member.memberId, member])).values()];
  return Array.from({ length: durationDays }, (_, index) => {
    const date = new Date(start);
    date.setDate(date.getDate() + index);
    const planDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const meals = PLANNED_MEAL_TYPES.flatMap((mealType, mealIndex) => {
      const options = mealOptions[mealIndex];
      const meal = Array.isArray(options) && options.length ? options[index % options.length] : null;
      const sharedOptions = sharedMealOptions[mealIndex];
      const sharedMeal = familyMode && Array.isArray(sharedOptions) && sharedOptions.length ? sharedOptions[index % sharedOptions.length] : null;
      if (sharedMeal) return [toPlanMeal(sharedMeal, mealType, budget, { targetScope: "shared" })];
      const planned = [toPlanMeal(meal, mealType, budget, { targetScope: "owner" })];
      if (familyMode) {
        const familyForType = Array.isArray(familyOptions[mealIndex]) ? familyOptions[mealIndex] : [];
        const familyByMember = memberTemplates.map(member => familyForType.find(item => item.memberId === member.memberId) || { ...member, meals: [] });
        for (const member of familyByMember) {
          const memberMeal = Array.isArray(member.meals) && member.meals.length ? member.meals[index % member.meals.length] : null;
          planned.push(toPlanMeal(memberMeal, mealType, budget, { targetScope: "member", familyMemberId: member.memberId }));
        }
      }
      return planned;
    });
    return { planDate, meals };
  });
}

function toPlanMeal(meal, mealType, budget, target) {
  if (!meal) return {
    name: `No suitable ${mealType} recommendation available`,
    mealType,
    ingredients: [],
    nutrition: {},
    available: false,
    ...target,
  };
  return {
        name: meal.name,
        mealType,
        budget: Number(budget),
        ingredients: meal.ingredients,
        nutrition: {},
        estimatedCost: meal.estimatedCost,
        prepTime: meal.prepTime,
        available: true,
        ...target,
  };
}
