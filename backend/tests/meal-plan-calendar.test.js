import test from "node:test";
import assert from "node:assert/strict";
import { buildCalendarDays, PLANNED_MEAL_TYPES } from "../../src/services/mealPlanCalendar.js";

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
  assert.deepEqual(days[0].meals.slice(1).map(meal => [meal.name, meal.targetScope, meal.familyMemberId]), [
    ["No suitable lunch recommendation available", "owner", undefined],
    ["No suitable lunch recommendation available", "member", 4],
    ["No suitable snacks recommendation available", "owner", undefined],
    ["No suitable snacks recommendation available", "member", 4],
    ["No suitable dinner recommendation available", "owner", undefined],
    ["No suitable dinner recommendation available", "member", 4],
  ]);
});
