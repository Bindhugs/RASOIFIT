import test from "node:test";
import assert from "node:assert/strict";
import {
  analyzeFoodDataCentralMeal,
  clearFoodDataCentralCache,
  getFoodDataCentralDetails,
  NutritionDataError,
  searchFoodDataCentral,
} from "../services/foodDataCentral.js";
import { scaleNutritionForGrams } from "../../src/services/nutritionMath.js";

const nutrient = (id, number, name, unitName, amount) => ({ nutrient: { id, number, name, unitName }, amount });
const detail = (fdcId, description, portions = []) => ({
  fdcId,
  description,
  dataType: "Survey (FNDDS)",
  foodPortions: portions,
  foodNutrients: [
    nutrient(1008, "208", "Energy", "kcal", 146),
    nutrient(1003, "203", "Protein", "g", 4.5),
    nutrient(1005, "205", "Carbohydrate, by difference", "g", 28),
    nutrient(1004, "204", "Total lipid (fat)", "g", 0.7),
    nutrient(1079, "291", "Fiber, total dietary", "g", 1.2),
    nutrient(2000, "269", "Sugars, total", "g", 1.1),
  ],
});

test("selected-record preview scaling matches backend quantities and preserves unavailable nutrients", () => {
  assert.deepEqual(scaleNutritionForGrams({ calories: 146, protein: 4.5, carbs: 28, fats: 0.7, fibre: 1.2, sugar: null }, 80), {
    calories: 116.8,
    protein: 3.6,
    carbs: 22.4,
    fats: 0.6,
    fibre: 1,
    sugar: null,
    sodium: null,
    saturatedFat: null,
    addedSugar: null,
  });
});

test("nutrition scaling preserves a measured zero and never converts missing nutrient values to zero", () => {
  assert.deepEqual(scaleNutritionForGrams({ calories: null, protein: 0, carbs: undefined, fats: "", fibre: 2, sugar: null }, 50), {
    calories: null,
    protein: 0,
    carbs: null,
    fats: null,
    fibre: 1,
    sugar: null,
    sodium: null,
    saturatedFat: null,
    addedSugar: null,
  });
});

function mockFoodDataCentral(t, records = [detail(101, "Idli, steamed", [{ portionDescription: "1 piece", gramWeight: 40, amount: 1, measureUnit: { name: "piece" } }])]) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options = {}) => {
    const parsed = new URL(url);
    calls.push({ path: parsed.pathname, options, hasKey: parsed.searchParams.has("api_key") });
    if (parsed.pathname.endsWith("/foods/search")) {
      return { ok: true, json: async () => ({ foods: records.map(item => ({ fdcId: item.fdcId, description: item.description, dataType: item.dataType })) }) };
    }
    const id = Number(parsed.pathname.split("/").at(-1));
    const match = records.find(item => item.fdcId === id);
    return match
      ? { ok: true, json: async () => match }
      : { ok: false, status: 404 };
  });
  return calls;
}

test("FoodData Central search is source-filtered and details expose documented portions", async t => {
  const oldKey = process.env.FDC_API_KEY;
  process.env.FDC_API_KEY = "test-only-key";
  clearFoodDataCentralCache();
  try {
    const calls = mockFoodDataCentral(t);
    const foods = await searchFoodDataCentral("idli");
    assert.equal(foods[0].description, "Idli, steamed");
    assert.equal(foods[0].source, "USDA FoodData Central");
    const searchBody = JSON.parse(calls[0].options.body);
    assert.deepEqual(searchBody.dataType, ["Foundation", "SR Legacy", "Survey (FNDDS)"]);
    assert.equal(calls[0].hasKey, true);
    const selected = await getFoodDataCentralDetails(101);
    assert.equal(selected.portions[0].grams, 40);
    assert.equal(selected.nutritionPer100g.calories, 146);
    assert.equal(selected.nutritionPer100g.sodium, null);
    assert.equal(selected.nutritionPer100g.saturatedFat, null);
    assert.equal(selected.nutritionPer100g.addedSugar, null);
    assert.equal(selected.sourceUrl, "https://fdc.nal.usda.gov/food/101");
  } finally {
    clearFoodDataCentralCache();
    if (oldKey === undefined) delete process.env.FDC_API_KEY;
    else process.env.FDC_API_KEY = oldKey;
  }
});

test("food quantity scaling and multi-item totals use selected record weights", async t => {
  const oldKey = process.env.FDC_API_KEY;
  process.env.FDC_API_KEY = "test-only-key";
  clearFoodDataCentralCache();
  try {
    const sambar = { ...detail(202, "Sambar", [{ portionDescription: "1 cup", gramWeight: 240, amount: 1, measureUnit: { name: "cup" } }]), foodNutrients: [
      nutrient(1008, "208", "Energy", "kcal", 60), nutrient(1003, "203", "Protein", "g", 3),
      nutrient(1005, "205", "Carbohydrate", "g", 8), nutrient(1004, "204", "Fat", "g", 2),
      nutrient(1079, "291", "Fiber", "g", 3), nutrient(2000, "269", "Sugars", "g", 1),
    ] };
    mockFoodDataCentral(t, [detail(101, "Idli, steamed", [{ portionDescription: "1 piece", gramWeight: 40 }]), sambar]);
    const meal = await analyzeFoodDataCentralMeal([
      { fdcId: 101, quantity: 2, portionIndex: 0 },
      { fdcId: 202, quantity: 1, portionIndex: 0 },
    ]);
    assert.equal(meal.items[0].grams, 80);
    assert.equal(meal.items[0].nutrition.calories, 116.8);
    assert.equal(meal.items[1].grams, 240);
    assert.equal(meal.items[1].nutrition.calories, 144);
    assert.equal(meal.nutrition.calories, 260.8);
    assert.equal(meal.nutrition.protein, 10.8);
    const grams = await analyzeFoodDataCentralMeal([{ fdcId: 101, grams: 50 }]);
    assert.equal(grams.items[0].nutrition.calories, 73);
  } finally {
    clearFoodDataCentralCache();
    if (oldKey === undefined) delete process.env.FDC_API_KEY;
    else process.env.FDC_API_KEY = oldKey;
  }
});

test("requested Indian meal examples scale their independently selected portions", async t => {
  const oldKey = process.env.FDC_API_KEY;
  process.env.FDC_API_KEY = "test-only-key";
  clearFoodDataCentralCache();
  try {
    const records = [
      [101, "Idli, steamed", "piece", 40, 146], [202, "Sambar", "bowl", 240, 60],
      [303, "Masala dosa", "piece", 180, 210], [304, "Coconut chutney", "serving", 30, 290],
      [401, "Rice, cooked", "bowl", 160, 130], [402, "Dal", "bowl", 180, 116],
      [501, "Chapati", "piece", 40, 297], [502, "Paneer curry", "serving", 200, 180],
      [601, "Chicken biryani", "serving", 300, 170], [701, "Egg, boiled", "large egg", 50, 155],
      [801, "Banana", "medium banana", 118, 89], [802, "Milk", "glass", 240, 61],
    ].map(([fdcId, description, measure, grams, calories]) => {
      const item = detail(fdcId, description, [{ portionDescription: `1 ${measure}`, gramWeight: grams }]);
      item.foodNutrients = [
        nutrient(1008, "208", "Energy", "kcal", calories),
        nutrient(1003, "203", "Protein", "g", 10), nutrient(1005, "205", "Carbohydrate", "g", 20),
        nutrient(1004, "204", "Fat", "g", 5), nutrient(1079, "291", "Fiber", "g", 3),
      ];
      return item;
    });
    mockFoodDataCentral(t, records);
    const examples = [
      [[101, 2], [202, 1]], [[303, 1], [304, 1]], [[401, 1], [402, 1]],
      [[501, 2], [502, 1]], [[601, 1]], [[701, 2]], [[801, 1], [802, 1]],
    ];
    for (const example of examples) {
      const meal = await analyzeFoodDataCentralMeal(example.map(([fdcId, quantity]) => ({ fdcId, quantity, portionIndex: 0 })));
      assert.equal(meal.items.length, example.length);
      assert(meal.items.every(item => Number.isFinite(item.grams) && Number.isFinite(item.nutrition.calories)));
      assert.equal(meal.nutrition.calories, Math.round(meal.items.reduce((sum, item) => sum + item.nutrition.calories, 0) * 10) / 10);
    }
  } finally {
    clearFoodDataCentralCache();
    if (oldKey === undefined) delete process.env.FDC_API_KEY;
    else process.env.FDC_API_KEY = oldKey;
  }
});

test("missing source nutrients stay unavailable instead of becoming zero", async t => {
  const oldKey = process.env.FDC_API_KEY;
  process.env.FDC_API_KEY = "test-only-key";
  clearFoodDataCentralCache();
  try {
    const record = detail(303, "Food with incomplete analysis");
    record.foodNutrients = record.foodNutrients.filter(item => item.nutrient.id !== 1079 && item.nutrient.id !== 2000);
    mockFoodDataCentral(t, [record]);
    const result = await analyzeFoodDataCentralMeal([{ fdcId: 303, grams: 100 }]);
    assert.equal(result.nutrition.fibre, null);
    assert.equal(result.nutrition.sugar, null);
    assert.equal(result.nutrition.protein, 4.5);
  } finally {
    clearFoodDataCentralCache();
    if (oldKey === undefined) delete process.env.FDC_API_KEY;
    else process.env.FDC_API_KEY = oldKey;
  }
});

test("USDA sodium, saturated fat and added sugar values scale for portion-aware review", async t => {
  const oldKey = process.env.FDC_API_KEY;
  process.env.FDC_API_KEY = "test-only-key";
  clearFoodDataCentralCache();
  try {
    const record = detail(404, "Packaged potato chips");
    record.foodNutrients.push(
      nutrient(1093, "307", "Sodium, Na", "mg", 600),
      nutrient(1258, "606", "Fatty acids, total saturated", "g", 5),
      nutrient(1235, "539", "Sugars, added", "g", 12),
    );
    mockFoodDataCentral(t, [record]);
    const result = await analyzeFoodDataCentralMeal([{ fdcId: 404, grams: 50 }]);
    assert.equal(result.items[0].nutrition.sodium, 300);
    assert.equal(result.items[0].nutrition.saturatedFat, 2.5);
    assert.equal(result.items[0].nutrition.addedSugar, 6);
    const missing = await scaleNutritionForGrams({ sodium: null, saturatedFat: undefined, addedSugar: 0 }, 50);
    assert.equal(missing.sodium, null);
    assert.equal(missing.saturatedFat, null);
    assert.equal(missing.addedSugar, 0);
  } finally {
    clearFoodDataCentralCache();
    if (oldKey === undefined) delete process.env.FDC_API_KEY;
    else process.env.FDC_API_KEY = oldKey;
  }
});

test("missing API configuration and provider failures return safe errors", async t => {
  const oldKey = process.env.FDC_API_KEY;
  delete process.env.FDC_API_KEY;
  clearFoodDataCentralCache();
  await assert.rejects(searchFoodDataCentral("idli"), error => error instanceof NutritionDataError && error.status === 503 && /FDC_API_KEY/.test(error.message));
  process.env.FDC_API_KEY = "test-only-key";
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 401, json: async () => ({ message: "test-only-key should never be returned" }) }));
  try {
    await assert.rejects(searchFoodDataCentral("idli"), error => error instanceof NutritionDataError && error.status === 503 && !error.message.includes("test-only-key"));
  } finally {
    clearFoodDataCentralCache();
    if (oldKey === undefined) delete process.env.FDC_API_KEY;
    else process.env.FDC_API_KEY = oldKey;
  }
});

test("rate limits from FoodData Central are reported without fabricated data", async t => {
  const oldKey = process.env.FDC_API_KEY;
  process.env.FDC_API_KEY = "test-only-key";
  clearFoodDataCentralCache();
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 429 }));
  try {
    await assert.rejects(searchFoodDataCentral("sambar"), error => error.status === 503 && /too many requests/.test(error.message));
  } finally {
    clearFoodDataCentralCache();
    if (oldKey === undefined) delete process.env.FDC_API_KEY;
    else process.env.FDC_API_KEY = oldKey;
  }
});

test("invalid quantities and missing foods do not produce nutrition", async t => {
  const oldKey = process.env.FDC_API_KEY;
  process.env.FDC_API_KEY = "test-only-key";
  clearFoodDataCentralCache();
  try {
    mockFoodDataCentral(t, []);
    assert.deepEqual(await searchFoodDataCentral("unknown food"), []);
    await assert.rejects(analyzeFoodDataCentralMeal([]), error => error.status === 400);
  } finally {
    clearFoodDataCentralCache();
    if (oldKey === undefined) delete process.env.FDC_API_KEY;
    else process.env.FDC_API_KEY = oldKey;
  }
});
