import test from "node:test";
import assert from "node:assert/strict";
import { recommendMeals, findFoodWarnings, suggestAlternatives } from "../algorithms/recommendation.js";
import { analyzeFoodImage } from "../services/foodImageAnalysis.js";
import { uniqueIngredients, parseIngredientInput, replaceIngredient } from "../../src/services/ingredients.js";

const png = "data:image/png;base64,iVBORw0KGgo=";
test("diet filters and ingredient changes select appropriate meals", () => {
  const ingredients = ["egg", "chicken", "rice", "dal", "tomato", "spinach", "oats", "milk", "banana"];
  const names = diet => recommendMeals({ mealType: "lunch", availableIngredients: ingredients, dietaryType: diet }).map(meal => meal.name);
  for (const diet of ["Vegetarian", "Vegan"]) {
    assert(!names(diet).includes("Egg Rice"));
    assert(!names(diet).includes("Chicken Rice Bowl"));
  }
  assert(names("Eggetarian").includes("Egg Rice"));
  assert(!names("Eggetarian").includes("Chicken Rice Bowl"));
  assert(names("Non-vegetarian").includes("Chicken Rice Bowl"));
  assert(names("Non-vegetarian").includes("Dal Rice Bowl"));
  assert(!recommendMeals({ mealType: "lunch", availableIngredients: ["potato", "onion", "garlic", "rice", "dal", "tomato", "spinach"], dietaryType: "Jain" }).some(meal => meal.ingredients.some(item => /potato|onion|garlic/i.test(item))));
  const find = availableIngredients => recommendMeals({ mealType: "breakfast", dietaryType: "Vegetarian", availableIngredients });
  assert(find(["oats"]).some(meal => meal.name === "Masala Oats"));
  assert(!find(["banana"]).some(meal => meal.name === "Masala Oats"));
  assert(find(["banana"]).some(meal => meal.name === "Banana Oat Porridge"));
  assert.equal(find(["quinoa", "salt"]).length, 0);
  assert.equal(find([]).length, 0);
  assert.deepEqual(uniqueIngredients([...parseIngredientInput(" Tomatoes, rice "), "tomato"]), ["Tomatoes", "rice"]);
  assert.deepEqual(replaceIngredient(["oats", "rice"], 0, "banana"), ["banana", "rice"]);
  assert.deepEqual(replaceIngredient(["banana", "rice"], 1, ""), ["banana"]);
});

test("allergies, restrictions and vegan exclusions apply to recipes and swaps", () => {
  const meals = recommendMeals({ mealType: "breakfast", availableIngredients: ["oats", "milk", "banana"], dietaryType: "Vegan" });
  assert(!meals.some(meal => meal.name === "Banana Oat Porridge"));
  assert.equal(findFoodWarnings(["honey", "egg", "milk"], { dietaryType: "Vegan" }).length, 3);
  assert(findFoodWarnings(["peanut"], { allergies: ["peanuts"] }).length);
  assert(findFoodWarnings(["onion", "garlic"], { dietaryType: "Jain" }).length === 2);
  const swaps = suggestAlternatives("milk", { dietaryType: "Vegan", allergies: ["peanut"], restrictions: ["gluten-free"] });
  assert(swaps.every(swap => !["milk", "egg", "chicken", "paneer", "yogurt", "peanut", "wheat flour"].includes(swap.name)));
});

test("vision service handles unidentified and valid model responses without fallback values", async () => {
  const previous = { fetch: globalThis.fetch, model: process.env.VISION_MODEL, key: process.env.VISION_API_KEY };
  process.env.VISION_MODEL = "test-vision";
  process.env.VISION_API_KEY = "test-key";
  try {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ identified: false }) } }] }) });
    await assert.rejects(analyzeFoodImage(png), /No food/);
    const response = { identified: true, items: [{ name: "rice", ingredients: ["rice"] }], portionGrams: 120, nutrition: { calories: 156, protein: 3.2 } };
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(response) } }] }) });
    const result = await analyzeFoodImage(png);
    assert.equal(result.nutrition.calories, 156);
    assert.equal(result.nutrition.sugar, null);
    assert.equal(result.portionGrams, 120);
  } finally {
    globalThis.fetch = previous.fetch;
    if (previous.model === undefined) delete process.env.VISION_MODEL;
    else process.env.VISION_MODEL = previous.model;
    if (previous.key === undefined) delete process.env.VISION_API_KEY;
    else process.env.VISION_API_KEY = previous.key;
  }
});
