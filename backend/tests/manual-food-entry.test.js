import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_MANUAL_FOODS,
  addManualFoodEntry,
  editManualFoodEntry,
  lookupConfirmedFoods,
  normalizeManualFoodNames,
  removeManualFoodEntry,
  shouldOfferManualFoodEntry,
} from "../../src/services/manualFoodEntries.js";

test("manual fallback is offered for provider, timeout, configuration and network errors", () => {
  assert.equal(shouldOfferManualFoodEntry({ status: 503, message: "Gemini unavailable" }), true);
  assert.equal(shouldOfferManualFoodEntry({ status: 429, message: "Rate limited" }), true);
  assert.equal(shouldOfferManualFoodEntry({ status: 504, message: "Timed out" }), true);
  assert.equal(shouldOfferManualFoodEntry({ status: 401, message: "Invalid API key" }), true);
  assert.equal(shouldOfferManualFoodEntry({ kind: "network", message: "Connection failed" }), true);
  assert.equal(shouldOfferManualFoodEntry({ status: 400, message: "Unsupported image format" }), false);
});

test("multiple food names can be added, edited, removed and normalized without duplicates", () => {
  let names = addManualFoodEntry(["Masala dosa"]);
  names = editManualFoodEntry(names, 1, "  Coconut   chutney ");
  names = addManualFoodEntry(names);
  names = editManualFoodEntry(names, 2, "masala dosa");
  assert.deepEqual(normalizeManualFoodNames(names), ["Masala dosa", "Coconut chutney"]);
  assert.deepEqual(removeManualFoodEntry(names, 1), ["Masala dosa", "masala dosa"]);
  assert.equal(addManualFoodEntry(Array(MAX_MANUAL_FOODS).fill("food")).length, MAX_MANUAL_FOODS);
});

test("each confirmed food is looked up independently and missing/error results stay empty", async () => {
  const queries = [];
  const matches = await lookupConfirmedFoods(["Idli", "Unknown dish", "Sambar"], async query => {
    queries.push(query);
    if (query === "Idli") return { foods: [{ fdcId: 7, description: "Idli", nutrients: { calories: null } }] };
    if (query === "Sambar") throw new Error("Food service unavailable");
    return { foods: [] };
  });
  assert.deepEqual(queries, ["Idli", "Unknown dish", "Sambar"]);
  assert.equal(matches[0].foods[0].nutrients.calories, null);
  assert.deepEqual(matches[1].foods, []);
  assert.deepEqual(matches[2].foods, []);
  assert.equal(matches[2].error, "Food service unavailable");
  assert.equal(Object.hasOwn(matches[1], "nutrition"), false);
});
