import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { buildPlannedConsumptionEntries, refreshMissingPlannedConsumptionNutrition } from "../services/mealPlanConsumption.js";

const meal = {
  id: 9,
  target_scope: "shared",
  serving_count: 3,
  assigned_family_member_ids: "[11,12]",
  ingredients: '["rice","dal"]',
  ingredient_quantities: '{"rice":300,"dal":150}',
  estimated_cost: 90,
  nutrition: JSON.stringify({
    nutrition: { calories: 900, protein: 30, carbs: 150, fats: 12, fibre: null, sugar: null },
    nutritionStatus: "incomplete",
    nutritionRecords: [{
      fdcId: 111,
      foodName: "Rice",
      dataType: "Foundation",
      grams: 300,
      nutrition: { calories: 600, protein: 12, carbs: 132, fats: 1, fibre: null, sugar: null },
    }],
  }),
};

const entries = buildPlannedConsumptionEntries(meal);
assert.deepEqual(entries.map(entry => entry.familyMemberId), [null, 11, 12]);
for (const entry of entries) {
  assert.equal(entry.nutrition.calories, 300);
  assert.equal(entry.nutrition.protein, 10);
  assert.equal(entry.nutritionStatus, "incomplete");
  assert.equal(entry.nutrition.fibre, null);
  assert.equal(entry.ingredientQuantities.rice, 100);
  assert.equal(entry.ingredientQuantities.dal, 50);
  assert.equal(entry.estimatedCost, 30);
  assert.deepEqual(entry.consumedIngredients, ["rice", "dal"]);
  assert.equal(entry.nutritionDetails[0].grams, 100);
  assert.equal(entry.nutritionDetails[0].nutrition.calories, 200);
  assert.equal(entry.nutritionDetails[0].nutrition.fibre, null);
}

const memberEntry = buildPlannedConsumptionEntries({
  target_scope: "member", family_member_id: 12, ingredients: "[]", ingredient_quantities: "{}",
  nutrition: '{"nutrition":{"calories":null,"protein":8}}',
})[0];
assert.equal(memberEntry.familyMemberId, 12);
assert.equal(memberEntry.nutrition.calories, null);
assert.equal(memberEntry.nutrition.protein, 8);
assert.equal(memberEntry.nutritionStatus, "incomplete");

const testDb = new Database(":memory:");
testDb.exec(`CREATE TABLE meal_history (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, planned_meal_id INTEGER NOT NULL, family_member_id INTEGER,
  calories REAL, protein REAL, carbs REAL, fats REAL, sugar REAL, fibre REAL,
  nutrition_status TEXT, nutrition_details TEXT, consumed_ingredients TEXT, ingredient_quantities TEXT, estimated_cost REAL
)`);
const insertHistory = testDb.prepare("INSERT INTO meal_history (id,user_id,planned_meal_id,family_member_id,calories,protein,carbs,fats,sugar,fibre,nutrition_status) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
insertHistory.run(1, 7, 9, null, null, null, null, null, null, null, "unknown");
insertHistory.run(2, 7, 9, 11, null, null, null, null, null, null, "unavailable");
insertHistory.run(3, 7, 9, 12, 55, 3, null, 2, null, null, "verified");
insertHistory.run(4, 8, 9, null, null, null, null, null, null, null, "unknown");
insertHistory.run(5, 7, 9, null, 0, 0, 0, 0, 0, 0, "incomplete");
const unavailableMeal = { ...meal, nutrition: JSON.stringify({ nutrition: { calories: null, protein: null, carbs: null, fats: null, fibre: null, sugar: null }, nutritionStatus: "unavailable", nutritionRecords: [] }) };
const refreshed = refreshMissingPlannedConsumptionNutrition(testDb, unavailableMeal, 7);
assert.equal(refreshed, 3);
const refreshedRows = testDb.prepare("SELECT * FROM meal_history ORDER BY id").all();
assert.equal(refreshedRows[0].calories, null);
assert.equal(refreshedRows[0].nutrition_status, "unavailable");
assert.equal(refreshedRows[0].ingredient_quantities, '{"rice":100,"dal":50}');
assert.equal(refreshedRows[1].calories, null);
assert.equal(refreshedRows[2].calories, 55, "existing nutrition must not be overwritten");
assert.equal(refreshedRows[3].calories, null, "another user's row must not be updated");
assert.equal(refreshedRows[4].calories, null, "untrusted zero subtotals are replaced by the recalculated unavailable value");
testDb.close();

console.log("PASS: Planned consumption preserves verified nutrition and splits shared portions by person without inventing missing values");
