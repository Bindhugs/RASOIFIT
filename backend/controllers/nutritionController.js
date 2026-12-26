import db from "../database/db.js";
import { findFoodWarnings } from "../algorithms/recommendation.js";
import {
  analyzeFoodDataCentralMeal,
  getFoodDataCentralDetails,
  NutritionDataError,
  searchFoodDataCentral,
} from "../services/foodDataCentral.js";

function sendNutritionError(res, error) {
  if (error instanceof NutritionDataError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  console.error("Food nutrition analysis could not be completed");
  return res.status(500).json({ success: false, message: "Unable to complete nutrition analysis. Please retry." });
}

function getWarnings(userId, foods) {
  const profile = db.prepare("SELECT dietary_type FROM user_profiles WHERE user_id=?").get(userId);
  const allergies = db.prepare("SELECT allergy_name FROM user_allergies WHERE user_id=?").all(userId).map(row => row.allergy_name);
  const restrictions = db.prepare("SELECT preference FROM user_dietary_preferences WHERE user_id=?").all(userId).map(row => row.preference);
  return findFoodWarnings(foods, { dietaryType: profile?.dietary_type || "", allergies, restrictions });
}

export async function searchNutritionFoods(req, res) {
  try {
    const foods = await searchFoodDataCentral(req.body?.query);
    if (!foods.length) {
      return res.status(404).json({ success: false, message: "No FoodData Central record matched that name. Try a more specific food name; no nutrition values were estimated." });
    }
    return res.json({ success: true, foods, source: "USDA FoodData Central" });
  } catch (error) {
    return sendNutritionError(res, error);
  }
}

export async function getNutritionFoodDetails(req, res) {
  try {
    const food = await getFoodDataCentralDetails(req.params.fdcId);
    return res.json({ success: true, food });
  } catch (error) {
    return sendNutritionError(res, error);
  }
}

export async function analyzeNutritionMeal(req, res) {
  try {
    const result = await analyzeFoodDataCentralMeal(req.body?.items);
    const warnings = getWarnings(req.user.id, result.items.map(item => item.foodName));
    return res.json({ success: true, ...result, warnings });
  } catch (error) {
    return sendNutritionError(res, error);
  }
}

export async function analyzeNutritionFood(req, res) {
  try {
    const query = req.body?.foodName;
    const grams = Number(req.body?.portionGrams ?? 100);
    if (typeof query !== "string" || !query.trim() || !Number.isFinite(grams) || grams <= 0 || grams > 10000) {
      return res.status(400).json({ success: false, message: "Enter a food name and a portion from 1 to 10000 grams." });
    }
    const foods = await searchFoodDataCentral(query);
    const exact = foods.find(food => food.description.toLocaleLowerCase() === query.trim().toLocaleLowerCase());
    if (!exact) {
      return res.status(409).json({ success: false, message: "Choose the matching USDA food record from search results to avoid analyzing the wrong food.", foods });
    }
    const result = await analyzeFoodDataCentralMeal([{ fdcId: exact.fdcId, grams }]);
    return res.json({ success: true, foodName: result.items[0].foodName, foods, nutrition: result.nutrition, items: result.items, source: result.source, warnings: getWarnings(req.user.id, [result.items[0].foodName]) });
  } catch (error) {
    return sendNutritionError(res, error);
  }
}
