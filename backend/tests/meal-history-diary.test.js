import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildMealHistoryDiary, getMealHistoryPersonSlot, sortMealHistoryDates } from "../../src/services/mealHistoryDiary.js";
import { summarizeNutritionRecords } from "../../src/services/nutritionSummary.js";

test("diary groups actual meals by consumed date and keeps unconsumed plans separate", () => {
  const history = [
    { id: 1, planned_meal_id: 10, meal_type: "breakfast", eaten_at: "2026-12-26 06:30:00", family_member_id: null, calories: 210 },
    { id: 2, planned_meal_id: 11, meal_type: "lunch", eaten_at: "2026-12-27 07:00:00", family_member_id: 4, calories: null },
    { id: 3, planned_meal_id: null, meal_type: "snacks", eaten_at: "2026-12-26 14:00:00", family_member_id: null, calories: 120 },
  ];
  const savedPlans = [
    { id: 10, plan_date: "2026-12-26", meal_type: "breakfast", target_scope: "owner" },
    { id: 12, plan_date: "2026-12-26", meal_type: "lunch", target_scope: "owner" },
    { id: 11, plan_date: "2026-12-26", meal_type: "lunch", target_scope: "member", family_member_id: 4 },
  ];
  const diary = buildMealHistoryDiary({ history, savedPlans });
  assert.equal(diary[0].date, "2026-12-27");
  assert.equal(diary[0].slots.find(slot => slot.mealType === "lunch").consumed.length, 1);
  assert.equal(diary[1].status, "partially_completed");
  assert.equal(diary[1].slots.find(slot => slot.mealType === "breakfast").consumed.length, 1);
  assert.equal(diary[1].slots.find(slot => slot.mealType === "breakfast").planned.length, 0);
  assert.equal(diary[1].slots.find(slot => slot.mealType === "lunch").planned.length, 1);
  assert.equal(diary[1].slots.find(slot => slot.mealType === "snacks").consumed.length, 1);
});

test("diary dates sort today first, future ascending, then past descending", () => {
  const dates = ["2026-12-25", "2026-12-30", "2026-12-27", "2026-12-29", "2026-12-26", "2026-12-28"];
  assert.deepEqual(sortMealHistoryDates(dates, new Date(2026, 11, 27, 14)), [
    "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-26", "2026-12-25",
  ]);
});

test("consumption dates use the browser local calendar date instead of the UTC date", () => {
  const originalTimezone = process.env.TZ;
  try {
    process.env.TZ = "America/Los_Angeles";
    const timestamp = new Date("2026-12-28T00:30:00Z");
    const expectedLocalDate = `${timestamp.getFullYear()}-${String(timestamp.getMonth() + 1).padStart(2, "0")}-${String(timestamp.getDate()).padStart(2, "0")}`;
    const diary = buildMealHistoryDiary({ history: [{ id: 91, meal_type: "breakfast", eaten_at: "2026-12-28 00:30:00" }], today: new Date(2026, 11, 27, 12) });
    assert.equal(diary[0].date, expectedLocalDate);
    assert.equal(diary[0].date, "2026-12-27");
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});

test("shared plan status counts the individual servings without duplicating meal cards", () => {
  const plan = { id: 20, plan_date: "2026-12-26", meal_type: "dinner", target_scope: "shared", serving_count: 3, assigned_family_member_ids: [4, 5] };
  const history = [
    { id: 1, planned_meal_id: 20, meal_type: "dinner", eaten_at: "2026-12-26 18:00:00", family_member_id: null },
    { id: 2, planned_meal_id: 20, meal_type: "dinner", eaten_at: "2026-12-26 18:00:00", family_member_id: 4 },
  ];
  const [day] = buildMealHistoryDiary({ history, savedPlans: [plan] });
  assert.equal(day.status, "partially_completed");
  assert.equal(day.expectedServings, 3);
  assert.equal(day.completedServings, 2);
  assert.equal(day.pendingPlans.length, 1, "a shared plan remains pending until every assigned member has a linked record");
  assert.equal(day.slots.find(slot => slot.mealType === "dinner").consumed.length, 2);
});

test("overlapping saved plan generations expose only the newest planned meal in each person slot", () => {
  const older = ["breakfast", "lunch", "snacks", "dinner"].map((meal_type, index) => ({ id: index + 1, plan_group_id: "old-group", plan_date: "2026-12-26", meal_type, target_scope: "owner", name: `Old ${meal_type}`, created_at: "2026-12-01 10:00:00" }));
  const newer = ["breakfast", "lunch", "snacks", "dinner"].map((meal_type, index) => ({ id: index + 11, plan_group_id: "new-group", plan_date: "2026-12-26", meal_type, target_scope: "owner", name: `New ${meal_type}`, created_at: "2026-12-02 10:00:00" }));
  const [day] = buildMealHistoryDiary({ savedPlans: [...older, ...newer] });
  assert.equal(day.slots.length, 4);
  assert.deepEqual(day.slots.map(slot => slot.mealType), ["breakfast", "lunch", "snacks", "dinner"]);
  assert.deepEqual(day.slots.map(slot => slot.planned[0]?.name), ["New breakfast", "New lunch", "New snacks", "New dinner"]);
  assert.ok(day.slots.every(slot => slot.planned.length === 1));
});

test("completion remains one meal slot and older recorded rows stay accessible", () => {
  const savedPlans = [{ id: 20, plan_date: "2026-12-26", meal_type: "breakfast", target_scope: "owner", name: "Current breakfast", created_at: "2026-12-02" }];
  const history = [
    { id: 30, planned_meal_id: 19, meal_type: "breakfast", eaten_at: "2026-12-26 18:00:00", family_member_id: null, meal_name: "Earlier breakfast" },
    { id: 31, planned_meal_id: 20, meal_type: "breakfast", eaten_at: "2026-12-26 18:30:00", family_member_id: null, meal_name: "Current breakfast" },
  ];
  const [day] = buildMealHistoryDiary({ history, savedPlans: [...savedPlans, { id: 19, plan_date: "2026-12-26", meal_type: "breakfast", target_scope: "owner", name: "Earlier breakfast", created_at: "2026-12-01" }] });
  const slot = day.slots[0];
  const owner = getMealHistoryPersonSlot(slot, null);
  assert.equal(day.slots.length, 4);
  assert.equal(slot.planned.length, 0);
  assert.equal(owner.primaryConsumed.meal_name, "Current breakfast");
  assert.equal(owner.additionalConsumed.length, 1);
  assert.equal(owner.additionalConsumed[0].meal_name, "Earlier breakfast");
});

test("Day 2 breakfast consumption is tied to its exact planned meal ID and undo restores only that meal", () => {
  const earlierBreakfast = { id: 99, plan_date: "2026-12-28", meal_type: "breakfast", name: "Earlier Breakfast", created_at: "2026-12-27 09:00:00", target_scope: "owner" };
  const firstBreakfast = { id: 101, plan_date: "2026-12-28", meal_type: "breakfast", name: "Day 1 Breakfast A", created_at: "2026-12-27 10:00:00", target_scope: "owner" };
  const secondBreakfast = { id: 102, plan_date: "2026-12-29", meal_type: "breakfast", name: "Day 2 Breakfast B", created_at: "2026-12-27 10:00:00", target_scope: "owner" };
  const dayOneLunch = { id: 103, plan_date: "2026-12-28", meal_type: "lunch", name: "Day 1 Lunch", created_at: "2026-12-27 10:00:00", target_scope: "owner" };
  const earlierConsumption = { id: 500, planned_meal_id: 99, meal_name: "Earlier Breakfast", meal_type: "breakfast", family_member_id: null, eaten_at: "2026-12-28T12:00:00Z" };
  const dayTwoBreakfastConsumption = { id: 501, planned_meal_id: 102, meal_name: "Day 2 Breakfast B", meal_type: "breakfast", family_member_id: null, eaten_at: "2026-12-29T12:00:00Z" };
  const completed = buildMealHistoryDiary({
    history: [earlierConsumption, dayTwoBreakfastConsumption],
    savedPlans: [earlierBreakfast, firstBreakfast, secondBreakfast, dayOneLunch],
    today: new Date("2026-12-27T12:00:00"),
  });
  const dayOne = completed.find(day => day.date === "2026-12-28");
  const dayTwo = completed.find(day => day.date === "2026-12-29");
  const dayOneBreakfastSlot = getMealHistoryPersonSlot(dayOne.slots.find(slot => slot.mealType === "breakfast"), null);
  assert.equal(dayOneBreakfastSlot.planned[0].id, 101);
  assert.equal(dayOneBreakfastSlot.primaryConsumed.id, 500, "an older consumed breakfast does not hide the latest planned breakfast in that slot");
  assert.equal(getMealHistoryPersonSlot(dayOne.slots.find(slot => slot.mealType === "lunch"), null).planned[0].id, 103);
  assert.equal(getMealHistoryPersonSlot(dayTwo.slots.find(slot => slot.mealType === "breakfast"), null).primaryConsumed.id, 501);
  assert.equal(dayTwo.pendingPlans.some(plan => plan.id === 102), false);

  const afterUndo = buildMealHistoryDiary({
    history: [earlierConsumption],
    savedPlans: [earlierBreakfast, firstBreakfast, secondBreakfast, dayOneLunch],
    today: new Date("2026-12-27T12:00:00"),
  });
  const dayOneAfterUndo = getMealHistoryPersonSlot(afterUndo.find(day => day.date === "2026-12-28").slots.find(slot => slot.mealType === "breakfast"), null);
  assert.equal(dayOneAfterUndo.planned[0].id, 101);
  assert.equal(getMealHistoryPersonSlot(afterUndo.find(day => day.date === "2026-12-29").slots.find(slot => slot.mealType === "breakfast"), null).planned[0].id, 102);
});

test("completion on a different date retains a completed reference in the original planned slot", () => {
  const plan = { id: 75, plan_date: "2026-12-28", meal_type: "breakfast", target_scope: "member", family_member_id: 4, name: "Member poha", created_at: "2026-12-27 09:00:00" };
  const record = { id: 76, planned_meal_id: 75, meal_type: "breakfast", eaten_at: "2026-12-27 12:00:00", family_member_id: 4, meal_name: "Member poha", calories: 310, fibre: 5, estimated_cost: 32 };
  const diary = buildMealHistoryDiary({ history: [record], savedPlans: [plan], today: new Date(2026, 11, 27, 14) });
  const actualConsumptionDay = diary.find(day => day.date === "2026-12-27");
  const plannedDaySlot = diary.find(day => day.date === "2026-12-28").slots[0];
  const memberProjection = getMealHistoryPersonSlot(plannedDaySlot, 4);
  assert.equal(actualConsumptionDay.consumed[0].meal_name, "Member poha");
  assert.equal(memberProjection.planned.length, 0);
  assert.equal(memberProjection.completedElsewhere.length, 1);
  assert.equal(memberProjection.completedElsewhere[0].record.calories, 310);
  assert.equal(memberProjection.completedElsewhere[0].record.fibre, 5);
  assert.equal(memberProjection.completedElsewhere[0].record.estimated_cost, 32);
});

test("family member meals and shared consumption stay separated by person", () => {
  const savedPlans = [{ id: 40, plan_date: "2026-12-26", meal_type: "dinner", target_scope: "shared", assigned_family_member_ids: [4, 5], serving_count: 3, name: "Shared dinner", created_at: "2026-12-02" }];
  const history = [
    { id: 41, planned_meal_id: 40, meal_type: "dinner", eaten_at: "2026-12-26 18:00:00", family_member_id: null, meal_name: "Shared dinner" },
    { id: 42, planned_meal_id: 40, meal_type: "dinner", eaten_at: "2026-12-26 18:00:00", family_member_id: 4, meal_name: "Shared dinner" },
  ];
  const [day] = buildMealHistoryDiary({ history, savedPlans });
  const slot = day.slots.find(item => item.mealType === "dinner");
  assert.equal(getMealHistoryPersonSlot(slot, null).consumed.length, 1);
  assert.equal(getMealHistoryPersonSlot(slot, 4).consumed.length, 1);
  assert.equal(getMealHistoryPersonSlot(slot, 5).consumed.length, 0);
  assert.equal(getMealHistoryPersonSlot(slot, 5).planned[0].id, 40);
  assert.equal(slot.consumed.length, 2);
  assert.equal(day.pendingPlans.length, 1);
});

test("nutrition summaries preserve known subtotals and expose coverage", () => {
  const summary = summarizeNutritionRecords([
    { calories: 200, protein: 8, carbs: null, fats: 4 },
    { calories: null, protein: 2, carbs: 20, fats: null },
  ], ["calories", "protein", "carbs", "fats"]);
  assert.deepEqual(summary.values, { calories: 200, protein: 10, carbs: 20, fats: 4 });
  assert.equal(summary.coverage.calories.partial, true);
  assert.equal(summary.coverage.protein.partial, false);
  assert.equal(summary.coverage.fats.known, 1);
  assert.equal(summary.coverage.fats.total, 2);
  const incompletePlanEntry = summarizeNutritionRecords([{ calories: 190, protein: 7, nutritionStatus: "incomplete" }], ["calories", "protein"]);
  assert.equal(incompletePlanEntry.values.calories, 190);
  assert.equal(incompletePlanEntry.coverage.calories.partial, true);
  const olderUnclassifiedEntry = summarizeNutritionRecords([{ calories: 210, protein: null, nutritionStatus: "unknown" }], ["calories", "protein"]);
  assert.equal(olderUnclassifiedEntry.coverage.calories.partial, true);
  const daily = summarizeNutritionRecords([
    { calories: 0, protein: 3, carbs: 8, fats: null, fibre: 1, sugar: null },
    { calories: 220, protein: null, carbs: 32, fats: 6, fibre: 4, sugar: 2, nutritionStatus: "incomplete" },
  ], ["calories", "protein", "carbs", "fats", "fibre", "sugar"]);
  assert.deepEqual(daily.values, { calories: 220, protein: 3, carbs: 40, fats: 6, fibre: 5, sugar: 2 });
  assert.equal(daily.coverage.calories.partial, true);
  assert.equal(daily.coverage.protein.partial, true);
});

test("meal history cards keep calories and price without an individual nutrient breakdown", () => {
  const source = readFileSync(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const consumedRenderer = source.split("function renderConsumedMeal(row) {")[1]?.split("function renderPlannedMeal(plan)")[0] || "";
  const plannedRenderer = source.split("function renderPlannedMeal(plan) {")[1]?.split("return (")[0] || "";
  assert.match(consumedRenderer, /row\.meal_name/);
  assert.match(consumedRenderer, /row\.calories/);
  assert.match(consumedRenderer, /row\.estimated_cost/);
  assert.match(consumedRenderer, /t\("Calories unavailable"\)/);
  assert.match(consumedRenderer, /Undo consumption/);
  assert.doesNotMatch(consumedRenderer, /Protein|Carbohydrates|Fibre|Sugar|nutritionStatus/);
  assert.match(plannedRenderer, /plan\.name/);
  assert.match(plannedRenderer, /plan\.estimated_cost/);
  assert.doesNotMatch(plannedRenderer, /Protein|Carbohydrates|Fibre|Sugar|history-meal-nutrients/);
  assert.doesNotMatch(consumedRenderer, /consumedIngredients|ingredientQuantities|nutritionDetails|portionDescription|USDA FoodData Central/);
  assert.match(source, /diary-summary-footer/);
  assert.match(source, /renderDiaryTotals\("Consumed", consumedSummary\)/);
  assert.doesNotMatch(source, /Consumed · family total|Individual consumption/);
  assert.match(source, /history-day-grid/);
  assert.match(source, /mealTypeLabel\(slot\.mealType, t\)/);
  assert.match(source, /getMealHistoryPersonSlot\(slot/);
  assert.match(source, /history-earlier-records/);
  assert.match(source, /projection\.completedElsewhere/);
  assert.match(source, /Completed on/);
  assert.match(source, /globalThis\.confirm\(t\("Delete this planned meal\?/);
  assert.match(source, /\/app\/meal-plans\/\$\{id\}\/complete/);
  assert.match(source, /\/app\/meal-plans\/\$\{plan\.id\}\/replace/);
  assert.doesNotMatch(source, /Mark Day as Completed/);
  const historyPage = source.split("function HistoryPage(")[1]?.split("function FamilyPage(")[0] || "";
  assert.match(historyPage, /renderConsumedMeal\(projection\.primaryConsumed\)/);
  assert.match(historyPage, /renderPlannedMeal\(plan\)/);
  assert.match(historyPage, /className="history-day-meal-column"/);
  assert.match(historyPage, /row\.family_member_id === null/);
});
