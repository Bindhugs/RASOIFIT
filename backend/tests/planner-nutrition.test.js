import test from "node:test";
import assert from "node:assert/strict";
import { clearFoodDataCentralCache, estimatePlannerRecipeNutrition } from "../services/foodDataCentral.js";

const response = payload => ({ ok: true, status: 200, json: async () => payload });

test("Masala Oats uses its catalogue gram quantities, scales USDA records and does not double count", async t => {
  clearFoodDataCentralCache();
  process.env.FDC_API_KEY = "fixture-key";
  const calls = [];
  t.mock.method(globalThis, "fetch", async url => {
    const parsed = new URL(url);
    calls.push(parsed.pathname);
    const id = Number(parsed.pathname.split("/").pop());
    const nutrients = ({
      2346396: { calories: 390, protein: 17, carbs: 66, fats: 7, fibre: 11, sugar: 1 },
      2709719: { calories: 18, protein: 0.9, carbs: 3.9, fats: 0.2, fibre: 1.2, sugar: 2.6 },
      168462: { calories: 23, protein: 2.9, carbs: 3.6, fats: 0.4, fibre: 2.2, sugar: 0.4 },
    })[id];
    const ids = { calories: ["1008", "208", "kcal"], protein: ["1003", "203", "g"], carbs: ["1005", "205", "g"], fats: ["1004", "204", "g"], fibre: ["1079", "291", "g"], sugar: ["2000", "269", "g"] };
    return response({ fdcId: id, description: ({ 2346396: "Oats, whole grain, rolled, old fashioned", 2709719: "Tomatoes, raw", 168462: "Spinach, raw" })[id], dataType: "Foundation", foodNutrients: Object.entries(nutrients).map(([key, amount]) => ({ nutrient: { id: ids[key][0], number: ids[key][1], unitName: ids[key][2] }, amount })) });
  });
  const result = await estimatePlannerRecipeNutrition({ oats: 60, tomato: 80, spinach: 40 });
  assert.equal(result.nutrition.calories, 257.6);
  assert.equal(result.nutrition.protein, 12.1);
  assert.equal(result.nutrition.carbs, 44.2);
  assert.equal(result.nutrition.fats, 4.5);
  assert.equal(result.nutritionStatus, "verified");
  assert.equal(result.nutritionRecords.length, 3);
  assert.equal(calls.length, 3, "each reviewed USDA crosswalk entry loads its detail record");
});

test("planner nutrition stays unavailable for an ingredient without a confident USDA match", async t => {
  clearFoodDataCentralCache();
  process.env.FDC_API_KEY = "fixture-key";
  t.mock.method(globalThis, "fetch", async url => {
    if (new URL(url).pathname.endsWith("/foods/search")) return response({ foods: [{ fdcId: 300, description: "Chocolate cake", dataType: "Foundation" }] });
    assert.fail("An unrelated USDA record must not be loaded for an unmatched ingredient.");
  });
  const result = await estimatePlannerRecipeNutrition({ "mystery grain": 100 });
  assert.equal(result.nutrition.calories, null);
  assert.equal(result.nutritionStatus, "unavailable");
  assert.deepEqual(result.unmatchedIngredients, ["mystery grain"]);
});

test("USDA matches equivalent singular/plural ingredient names without choosing an unrelated record", async t => {
  clearFoodDataCentralCache();
  process.env.FDC_API_KEY = "fixture-key";
  t.mock.method(globalThis, "fetch", async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/foods/search")) return response({ foods: [{ fdcId: 601, description: "Chickpea, mature seeds, cooked", dataType: "Foundation" }] });
    return response({ fdcId: 601, description: "Chickpea, mature seeds, cooked", dataType: "Foundation", foodNutrients: [
      { nutrient: { id: "1008", number: "208", unitName: "kcal" }, amount: 164 },
      { nutrient: { id: "1003", number: "203", unitName: "g" }, amount: 8.9 },
    ] });
  });
  const result = await estimatePlannerRecipeNutrition({ chickpeas: 100 });
  assert.equal(result.nutrition.calories, 164);
  assert.equal(result.nutrition.protein, 8.9);
  assert.equal(result.nutritionStatus, "incomplete", "the fixture omits other nutrients rather than inventing them");
  assert.deepEqual(result.unmatchedIngredients, []);
});

test("matched ingredient calories remain visible as a clearly incomplete subtotal", async t => {
  clearFoodDataCentralCache();
  process.env.FDC_API_KEY = "fixture-key";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/foods/search")) {
      const query = JSON.parse(init?.body || "{}").query;
      return response({ foods: query === "tomato" ? [{ fdcId: 510, description: "Tomato, raw", dataType: "Foundation" }] : [] });
    }
    return response({
      fdcId: 2709719,
      description: "Tomatoes, raw",
      dataType: "Foundation",
      foodNutrients: [
        { nutrient: { id: "1008", number: "208", unitName: "kcal" }, amount: 18 },
        { nutrient: { id: "1003", number: "203", unitName: "g" }, amount: 0.9 },
      ],
    });
  });
  const result = await estimatePlannerRecipeNutrition({ tomato: 80, "mystery grain": 40 });
  assert.equal(result.nutritionStatus, "incomplete");
  assert.equal(result.nutrition.calories, 14.4);
  assert.equal(result.nutrition.protein, 0.7);
  assert.equal(result.nutrition.carbs, null);
  assert.deepEqual(result.unmatchedIngredients, ["mystery grain"]);
  assert.ok(result.unavailableNutrients.includes("calories"));
});

test("a zero-only match such as salt does not turn an unmatched meal into zero nutrition", async t => {
  clearFoodDataCentralCache();
  process.env.FDC_API_KEY = "fixture-key";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/foods/search")) {
      const query = JSON.parse(init?.body || "{}").query;
      return response({ foods: query === "salt" ? [{ fdcId: 700, description: "Salt, table", dataType: "SR Legacy" }] : [] });
    }
    return response({ fdcId: 700, description: "Salt, table", dataType: "SR Legacy", foodNutrients: [
      { nutrient: { id: "1008", number: "208", unitName: "kcal" }, amount: 0 },
      { nutrient: { id: "1003", number: "203", unitName: "g" }, amount: 0 },
      { nutrient: { id: "1005", number: "205", unitName: "g" }, amount: 0 },
      { nutrient: { id: "1004", number: "204", unitName: "g" }, amount: 0 },
      { nutrient: { id: "1079", number: "291", unitName: "g" }, amount: 0 },
      { nutrient: { id: "2000", number: "269", unitName: "g" }, amount: 0 },
    ] });
  });
  const result = await estimatePlannerRecipeNutrition({ salt: 1, "unmatched grain": 100 });
  assert.equal(result.nutritionStatus, "unavailable");
  assert.deepEqual(result.nutrition, { calories: null, protein: null, carbs: null, fats: null, fibre: null, sugar: null });
  assert.deepEqual(result.unmatchedIngredients, ["unmatched grain"]);
});

test("provider failures on one ingredient do not erase another verified subtotal", async t => {
  clearFoodDataCentralCache();
  process.env.FDC_API_KEY = "fixture-key";
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/foods/search")) {
      const query = JSON.parse(init?.body || "{}").query;
      if (query === "unknown greens") throw new Error("temporary network detail must not be returned as a secret");
      return response({ foods: [{ fdcId: 511, description: "Tomato, raw", dataType: "Foundation" }] });
    }
    return response({ fdcId: 2709719, description: "Tomatoes, raw", dataType: "Foundation", foodNutrients: [
      { nutrient: { id: "1008", number: "208", unitName: "kcal" }, amount: 18 },
    ] });
  });
  const result = await estimatePlannerRecipeNutrition({ tomato: 100, "unknown greens": 50 });
  assert.equal(result.nutritionStatus, "incomplete");
  assert.equal(result.nutrition.calories, 18);
  assert.deepEqual(result.unmatchedIngredients, ["unknown greens"]);
  assert.match(result.nutritionMessage, /nutrition database could not be reached/);
  assert.equal(result.nutritionMessage.includes("temporary network detail"), false);
});

test("a null USDA amount is unavailable while a source-measured zero stays zero", async t => {
  clearFoodDataCentralCache();
  process.env.FDC_API_KEY = "fixture-key";
  t.mock.method(globalThis, "fetch", async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith("/foods/search")) return response({ foods: [{ fdcId: 512, description: "Test ingredient", dataType: "Foundation" }] });
    return response({ fdcId: 512, description: "Test ingredient", dataType: "Foundation", foodNutrients: [
      { nutrient: { id: "1008", number: "208", unitName: "kcal" }, amount: null },
      { nutrient: { id: "1003", number: "203", unitName: "g" }, amount: 0 },
      { nutrient: { id: "1005", number: "205", unitName: "g" }, amount: 20 },
    ] });
  });
  const result = await estimatePlannerRecipeNutrition({ "Test ingredient": 50 });
  assert.equal(result.nutrition.calories, null);
  assert.equal(result.nutrition.protein, 0);
  assert.equal(result.nutrition.carbs, 10);
  assert.equal(result.nutritionStatus, "incomplete");
  assert.ok(result.unavailableNutrients.includes("calories"));
});

