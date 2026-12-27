import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildCalendarDays, buildFamilyCalendarDays, getUnavailableRecommendationError, orderMealsByType, PLANNED_MEAL_TYPES } from "../../src/services/mealPlanCalendar.js";
import { recommendMeals } from "../algorithms/recommendation.js";

test("calendar generation creates all four daily slots for custom durations", () => {
  const days = buildCalendarDays({
    durationDays: 3,
    startDate: "2026-12-27",
    budget: 80,
    mealOptions: [
      [{ name: "Breakfast idea", ingredients: ["oats"], estimatedCost: 20, prepTime: 10 }],
      [{ name: "Lunch idea", ingredients: ["rice"], estimatedCost: 30, prepTime: 20 }],
      [],
      [{ name: "Dinner idea", ingredients: ["dal"], estimatedCost: 25, prepTime: 25 }],
    ],
  });
  assert.equal(days.length, 3);
  assert.deepEqual(days.map(day => day.planDate), ["2026-12-27", "2026-12-28", "2026-12-29"]);
  for (const day of days) {
    assert.deepEqual(day.meals.map(meal => meal.mealType), PLANNED_MEAL_TYPES);
    assert.equal(day.meals.length, 4);
    assert.equal(day.meals[2].available, false);
    assert.match(day.meals[2].name, /No suitable snacks recommendation available/);
    assert.deepEqual(day.meals[2].nutrition, {});
    assert.equal(day.meals[0].nutrition.calories, undefined);
  }
});

test("family calendar creates the exact duration with four individually assigned slots per member and varies meals", () => {
  const recommendations = PLANNED_MEAL_TYPES.map(mealType => ({ familyRecommendations: [
    { memberId: 5, memberName: "Vegetarian member", meals: [0, 1].map(index => ({ name: `Vegetarian ${mealType} ${index}`, mealType, ingredients: ["oats"], ingredientQuantities: { oats: 120 }, servings: 2, estimatedCost: 34, instructions: ["Prepare safely."] })) },
    { memberId: 8, memberName: "Vegan member", meals: mealType === "dinner" ? [] : [0, 1].map(index => ({ name: `Vegan ${mealType} ${index}`, mealType, ingredients: ["beans"], ingredientQuantities: { beans: 100 }, servings: 1, estimatedCost: 38, instructions: ["Prepare safely."] })) },
  ] }));
  const days = buildFamilyCalendarDays({ durationDays: 9, startDate: "2026-12-27", recommendations, budget: 20 });
  assert.equal(days.length, 9);
  assert.ok(days.every(day => day.meals.length === 8));
  for (const day of days) {
    assert.deepEqual(day.meals.map(meal => meal.mealType), ["breakfast", "lunch", "snacks", "dinner", "breakfast", "lunch", "snacks", "dinner"]);
    assert.ok(day.meals.slice(0, 4).every(meal => meal.targetScope === "member" && meal.familyMemberId === 5));
    assert.ok(day.meals.slice(4).every(meal => meal.targetScope === "member" && meal.familyMemberId === 8));
    assert.equal(day.meals[0].ingredientQuantities.oats, 60, "recipe weights are normalized to one member portion");
    assert.equal(day.meals[7].available, false, "an unavailable recommendation remains an explicit slot, not fabricated food");
  }
  assert.notEqual(days[0].meals[0].name, days[1].meals[0].name);
  assert.notEqual(days[0].meals[4].name, days[1].meals[4].name);
});

test("restored plan rows are displayed in breakfast, lunch, snack, dinner order", () => {
  const rows = ["dinner", "snacks", "lunch", "breakfast", "snacks"].map((mealType, index) => ({ mealType, name: `row-${index}` }));
  assert.deepEqual(orderMealsByType(rows).map(meal => meal.mealType), ["breakfast", "lunch", "snacks", "snacks", "dinner"]);
});

test("7-day, 30-day and custom calendars keep the requested length and use available recipes", () => {
  const mealOptions = PLANNED_MEAL_TYPES.map(mealType => recommendMeals({ mealType, availableIngredients: [], dietaryType: "No specific preference", budget: 1000 }));
  assert.ok(mealOptions.every(options => options.length > 0), "the unrestricted catalog should provide options for all four slots");
  for (const durationDays of [7, 30, 11]) {
    const days = buildCalendarDays({ durationDays, startDate: "2026-12-27", mealOptions });
    assert.equal(days.length, durationDays);
    assert.ok(days.every(day => day.meals.length === 4 && day.meals.every(meal => meal.available && meal.name && meal.ingredients.length && meal.instructions.length)));
    assert.ok(days.slice(1).every((day, index) => day.meals.every((meal, mealIndex) => meal.name !== days[index].meals[mealIndex].name)), "a meal should not repeat on consecutive days");
    const combinations = days.map(day => day.meals.map(meal => meal.name).join("|"));
    assert.ok(combinations.slice(1).some((combination, index) => combination !== combinations[index]), "adjacent days should not use the same full meal combination");
    const breakfasts = days.map(day => day.meals[0].name);
    assert.ok(new Set(breakfasts.slice(0, Math.min(7, breakfasts.length))).size > 1, "breakfast should rotate across the week");
  }
});

test("planner fallback explains missing slots without weakening allergy or diet filtering", () => {
  const options = PLANNED_MEAL_TYPES.map(mealType => recommendMeals({ mealType, availableIngredients: [], dietaryType: "Vegetarian", allergies: ["peanut"], budget: 1000 }));
  assert.ok(options.every(meals => meals.every(meal => !meal.ingredients.some(ingredient => /peanut/i.test(ingredient)))));
  const days = buildCalendarDays({ durationDays: 1, startDate: "2026-12-27", mealOptions: [[], ...options.slice(1)], unavailableReasons: ["The current budget excludes every breakfast recipe."] });
  assert.equal(days[0].meals[0].available, false);
  assert.match(days[0].meals[0].unavailableReason, /budget/);
});

test("planner reports empty recommendation slots and rejects outdated response shapes", () => {
  const response = PLANNED_MEAL_TYPES.map(mealType => ({ meals: [{ name: `${mealType} recipe` }], diagnostics: { eligible: 1 } }));
  assert.equal(getUnavailableRecommendationError(response), null);
  response[0] = { meals: [], diagnostics: { initial: 26, afterBudget: 26, eligible: 0 }, unavailableReason: "All breakfast recipes exceed the saved restriction set." };
  assert.equal(getUnavailableRecommendationError(response), "All breakfast recipes exceed the saved restriction set.");
  response[0] = { meals: [] };
  assert.match(getUnavailableRecommendationError(response), /incomplete breakfast response.*Restart the backend/i);
  response[0] = { meals: [], diagnostics: { initial: 26, eligible: 0 }, unavailableReason: "No shared breakfast is eligible." };
  response[0].sharedMeals = [{ name: "Shared breakfast" }];
  assert.equal(getUnavailableRecommendationError(response, true), null);
});

test("calendar generator rejects unsupported custom durations and invalid dates", () => {
  assert.throws(() => buildCalendarDays({ durationDays: 366, startDate: "2026-12-27", mealOptions: [[], [], [], []] }), RangeError);
  assert.throws(() => buildCalendarDays({ durationDays: 2, startDate: "2026-02-30", mealOptions: [[], [], [], []] }), TypeError);
});

test("family calendar keeps a shared meal when available and assigns separately screened alternatives otherwise", () => {
  const days = buildCalendarDays({
    durationDays: 1,
    startDate: "2026-12-27",
    budget: 80,
    familyMode: true,
    mealOptions: [[{ name: "Owner breakfast", ingredients: ["oats"] }], [], [], []],
    familyOptions: [[{ memberId: 4, memberName: "Member", meals: [{ name: "Member breakfast", ingredients: ["rice"] }] }], [], [], []],
    sharedMealOptions: [[{ name: "Shared breakfast", ingredients: ["oats"] }], [], [], []],
  });
  assert.deepEqual(days[0].meals.slice(0, 1).map(meal => [meal.name, meal.targetScope]), [["Shared breakfast", "shared"]]);
  assert.equal(days[0].meals[0].servingCount, 2);
  assert.deepEqual(days[0].meals[0].assignedFamilyMemberIds, [4]);
  assert.deepEqual(days[0].meals.slice(1).map(meal => [meal.name, meal.targetScope, meal.familyMemberId]), [
    ["No suitable lunch recommendation available", "owner", undefined],
    ["No suitable lunch recommendation available", "member", 4],
    ["No suitable snacks recommendation available", "owner", undefined],
    ["No suitable snacks recommendation available", "member", 4],
    ["No suitable dinner recommendation available", "owner", undefined],
    ["No suitable dinner recommendation available", "member", 4],
  ]);
});

test("calendar rotation spreads eligible choices and keeps daily spending inside the budget where options allow", () => {
  const breakfast = [
    { name: "Breakfast A", ingredients: ["oats"], estimatedCost: 15 },
    { name: "Breakfast B", ingredients: ["rice"], estimatedCost: 20 },
    { name: "Breakfast C", ingredients: ["banana"], estimatedCost: 25 },
  ];
  const days = buildCalendarDays({
    durationDays: 7,
    startDate: "2026-12-28",
    budget: 100,
    mealOptions: [breakfast, [{ name: "Lunch", ingredients: ["rice"], estimatedCost: 25 }], [{ name: "Snack", ingredients: ["banana"], estimatedCost: 10 }], [{ name: "Dinner", ingredients: ["dal"], estimatedCost: 40 }]],
  });
  assert.equal(days.length, 7);
  assert.ok(days.every(day => day.estimatedCost <= 100));
  assert.ok(days.every(day => day.estimatedCalories === null));
  assert.ok(days.slice(1).every((day, index) => day.meals[0].name !== days[index].meals[0].name));
  assert.ok(days.every(day => day.meals.reduce((sum, meal) => sum + meal.estimatedCost, 0) === day.estimatedCost));
});

test("planner renders expandable day cards and includes a mobile-responsive planner grid", () => {
  const app = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../../src/App.css", import.meta.url), "utf8");
  assert.match(app, /planner-day-card card/);
  assert.match(app, /aria-expanded=\{isExpanded\}/);
  assert.match(app, /planner-meal-item/);
  assert.match(app, /meal\.instructions\?\.length/);
  assert.match(app, /requestSignature/);
  assert.match(app, /autoRegeneratePendingRef\.current = true/);
  assert.match(app, /void generatePlan\(\)/);
  assert.match(app, /getUnavailableRecommendationError\(recommendations, familyMode\)/);
  assert.doesNotMatch(app, /Use only ingredients I have/);
  assert.match(app, /saved ingredients will be prioritized/);
  const plannerPage = app.split("function PlannerPage({ dietaryType, dietaryReady })")[1]?.split("function HistoryPage({ dietaryType, dietaryReady })")[0] || "";
  assert.match(plannerPage, /perPersonNutrition\?\.calories/);
  assert.match(plannerPage, /planner-meal-meta/);
  assert.doesNotMatch(plannerPage, /planner-meal-nutrition|planner-nutrient-value/);
  assert.match(plannerPage, /summarizeNutritionRecords\(day\.meals\.map/);
  assert.match(plannerPage, /planner-day-nutrition-summary/);
  assert.match(plannerPage, /dailyNutrition\.coverage\[key\]\.partial/);
  assert.match(plannerPage, /\[\["calories", "Calories", "kcal"\]/);
  assert.match(plannerPage, /\["fibre", "Fibre", "g"\]/);
  assert.match(plannerPage, /perPersonNutrition\?\.calories === null \|\| perPersonNutrition\?\.calories === undefined/);
  assert.match(plannerPage, /day\.estimatedCalories === null \|\| day\.estimatedCalories === undefined \|\| day\.estimatedCalories === ""/);
  assert.match(plannerPage, /meal\.estimatedCost === null \|\| meal\.estimatedCost === undefined \|\| meal\.estimatedCost === ""/);
  assert.doesNotMatch(plannerPage, /Partial estimate|Known subtotal|nutritionCoverage\.partial/);
  assert.doesNotMatch(plannerPage, /meal calorie estimates are available; missing meals are excluded|Verified calorie subtotal per serving|USDA FoodData Central|No confident USDA record match|Shown values exclude unverified ingredients/);
  assert.match(app, /Mark as consumed/);
  assert.match(app, /Undo consumption/);
  assert.match(styles, /\.planner-day-grid\s*\{[^}]*grid-template-columns: repeat\(auto-fit/s);
  assert.match(styles, /@media \(max-width: 640px\)[\s\S]*?\.planner-day-toggle/);
  assert.match(styles, /\.planner-day-summary \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.planner-day-summary small \{[^}]*word-break: normal/);
});

test("single-mode history renders four horizontal slot columns and excludes family-member records", () => {
  const app = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const historyPage = app.split("function HistoryPage(")[1]?.split("function FamilyPage(")[0] || "";
  const styles = readFileSync(new URL("../../src/App.css", import.meta.url), "utf8");
  assert.match(historyPage, /row\.family_member_id === null \|\| row\.family_member_id === undefined/);
  assert.match(historyPage, /\(plan\.target_scope \|\| "owner"\) !== "member"/);
  assert.match(historyPage, /className="history-day-meal-rows"/);
  assert.match(historyPage, /className="history-day-meal-column"/);
  assert.match(historyPage, /projection\.primaryConsumed/);
  assert.doesNotMatch(historyPage, /api\("\/app\/family"\)/);
  assert.match(styles, /\.history-day-meal-rows \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.history-day-meal-rows \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  assert.match(styles, /\.history-day-meal-rows \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});
