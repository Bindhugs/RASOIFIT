import test from "node:test";
import assert from "node:assert/strict";
import { CURRENT_PLANNER_NUTRITION_VERSION, preserveNutritionAfterRefreshFailure, shouldRefreshSavedPlanNutrition } from "../services/plannerNutritionRecovery.js";

const quantities = JSON.stringify({ oats: 60, tomato: 80 });
const now = Date.parse("2026-12-26T10:00:00.000Z");

test("saved plans with quantities and no previous result are eligible for USDA recovery", () => {
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: "{}" }, now), true);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "unavailable" }) }, now), true);
});

test("recovery preserves verified and incomplete data and avoids repeated unavailable lookups", () => {
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "verified", nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION }) }, now), false);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "incomplete", nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION }) }, now), false);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "unavailable", nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION, nutritionCheckedAt: new Date(now - 10 * 60 * 1000).toISOString() }) }, now), false);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "unavailable", nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION, nutritionCheckedAt: new Date(now - 16 * 60 * 1000).toISOString() }) }, now), true);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "incomplete", nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION, unmatchedIngredients: ["oats"], nutritionCheckedAt: new Date(now - 16 * 60 * 1000).toISOString() }) }, now), true);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "incomplete", nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION, unmatchedIngredients: ["oats"], nutritionCheckedAt: new Date(now - 5 * 60 * 1000).toISOString() }) }, now), false);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "unavailable", nutritionMethodVersion: 1, nutritionCheckedAt: new Date(now - 2 * 60 * 1000).toISOString() }) }, now), true);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "unavailable", nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION, nutritionCheckedAt: new Date(now - 2 * 60 * 1000).toISOString() }) }, now), false);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutritionStatus: "verified", nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION - 1, nutritionCheckedAt: new Date(now - 16 * 60 * 1000).toISOString() }) }, now), true);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ calories: 245, protein: 8 }) }, now), true);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify({ nutrition: { calories: 245, protein: 8 } }) }, now), true);
});

test("failed legacy nutrition recovery preserves positive subtotals and marks untrusted legacy zeros unavailable", () => {
  const previous = JSON.stringify({
    nutrition: { calories: 0, protein: 8.5, carbs: 0, fats: 2, fibre: null, sugar: 0 },
    nutritionStatus: "verified",
    nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION - 1,
    nutritionRecords: [{ grams: 50, nutrition: { calories: 0, protein: 8.5, carbs: 0, fats: 2, fibre: null, sugar: 0 } }],
  });
  const safe = preserveNutritionAfterRefreshFailure(previous, "USDA is temporarily unavailable.", now);
  assert.deepEqual(safe.nutrition, { calories: null, protein: 8.5, carbs: null, fats: 2, fibre: null, sugar: null });
  assert.equal(safe.nutritionRecords[0].nutrition.protein, 8.5);
  assert.equal(safe.nutritionRecords[0].nutrition.calories, null);
  assert.equal(safe.nutritionStatus, "incomplete");
  const persistedSafe = { ...safe, nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION };
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify(persistedSafe) }, now + 10 * 60 * 1000), false);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: quantities, nutrition: JSON.stringify(persistedSafe) }, now + 16 * 60 * 1000), false);
});

test("missing quantities and replacement placeholders are not sent for recovery", () => {
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "planned", ingredient_quantities: "{}", nutrition: "{}" }, now), false);
  assert.equal(shouldRefreshSavedPlanNutrition({ status: "needs_replacement", ingredient_quantities: quantities, nutrition: "{}" }, now), false);
});
