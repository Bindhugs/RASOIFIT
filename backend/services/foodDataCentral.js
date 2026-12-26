import { scaleNutritionForGrams } from "../../src/services/nutritionMath.js";

const BASE_URL = "https://api.nal.usda.gov/fdc/v1";
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const searchCache = new Map();
const detailCache = new Map();

const NUTRIENTS = {
  calories: { ids: new Set(["1008", "1062", "2047", "2048"]), numbers: new Set(["208", "268", "957", "958"]), unit: "kcal" },
  protein: { ids: new Set(["1003"]), numbers: new Set(["203"]), unit: "g" },
  carbs: { ids: new Set(["1005"]), numbers: new Set(["205"]), unit: "g" },
  fats: { ids: new Set(["1004"]), numbers: new Set(["204"]), unit: "g" },
  fibre: { ids: new Set(["1079", "2033"]), numbers: new Set(["291"]), unit: "g" },
  sugar: { ids: new Set(["2000", "1063"]), numbers: new Set(["269"]), unit: "g" },
  sodium: { ids: new Set(["1093"]), numbers: new Set(["307"]), unit: "mg" },
  saturatedFat: { ids: new Set(["1258"]), numbers: new Set(["606"]), unit: "g" },
  addedSugar: { ids: new Set(["1235"]), numbers: new Set(["539"]), unit: "g" },
};

export class NutritionDataError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "NutritionDataError";
    this.status = status;
  }
}

function cacheGet(cache, key) {
  const entry = cache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function cacheSet(cache, key, value) {
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

function apiUrl(path, key) {
  const base = (process.env.FDC_API_URL || BASE_URL).replace(/\/$/, "");
  const url = new URL(`${base}${path}`);
  url.searchParams.set("api_key", key);
  return url;
}

async function request(path, { method = "GET", body, operation }) {
  const key = process.env.FDC_API_KEY;
  if (!key) throw new NutritionDataError("Nutrition lookup is not configured. Set FDC_API_KEY on the backend to enable USDA FoodData Central.", 503);
  let response;
  try {
    response = await fetch(apiUrl(path, key), {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    console.warn("FoodData Central request could not connect", { operation });
    throw new NutritionDataError("The nutrition database could not be reached. Your entered foods are still here; retry when the service is available.", 503);
  }
  if (!response.ok) {
    const status = response.status;
    const category = status === 401 || status === 403 ? "authentication" : status === 429 ? "rate_limit" : status >= 500 ? "provider" : "request";
    console.warn("FoodData Central request failed", { operation, status, category });
    if (status === 401 || status === 403) throw new NutritionDataError("The USDA FoodData Central key was rejected. Check FDC_API_KEY on the backend.", 503);
    if (status === 429) throw new NutritionDataError("The USDA nutrition database is receiving too many requests. Please wait and retry.", 503);
    if (status >= 500) throw new NutritionDataError("The USDA nutrition database is temporarily unavailable. Please retry.", 503);
    throw new NutritionDataError("The nutrition database rejected this lookup. Check the food name and try again.", 502);
  }
  try {
    return await response.json();
  } catch {
    throw new NutritionDataError("The nutrition database returned an unreadable result. Please retry.", 502);
  }
}

export async function searchFoodDataCentral(query) {
  if (typeof query !== "string" || query.trim().length < 2 || query.trim().length > 120) {
    throw new NutritionDataError("Enter a food name between 2 and 120 characters.", 400);
  }
  const normalized = query.trim().replace(/\s+/g, " ");
  const cacheKey = normalized.toLocaleLowerCase();
  const cached = cacheGet(searchCache, cacheKey);
  if (cached) return cached;
  const result = await request("/foods/search", {
    method: "POST",
    operation: "search",
    body: {
      query: normalized,
      dataType: ["Foundation", "SR Legacy", "Survey (FNDDS)"],
      pageSize: 12,
    },
  });
  const foods = (Array.isArray(result.foods) ? result.foods : []).filter(item => Number.isInteger(item.fdcId) && typeof item.description === "string")
    .map(item => ({ fdcId: item.fdcId, description: item.description, dataType: item.dataType || "FoodData Central", source: "USDA FoodData Central" }));
  return cacheSet(searchCache, cacheKey, foods);
}

function amountForFoodNutrient(foodNutrient, nutrientDefinition) {
  const nutrient = foodNutrient.nutrient || foodNutrient;
  const id = String(nutrient.id ?? foodNutrient.nutrientId ?? "");
  const number = String(nutrient.number ?? foodNutrient.nutrientNumber ?? "");
  if (!nutrientDefinition.ids.has(id) && !nutrientDefinition.numbers.has(number)) return null;
  const raw = Number(foodNutrient.amount ?? foodNutrient.value);
  if (!Number.isFinite(raw) || raw < 0) return null;
  const unit = String(nutrient.unitName ?? foodNutrient.unitName ?? "").toLowerCase();
  if (nutrientDefinition.unit === "kcal" && (id === "1062" || unit === "kj")) return raw / 4.184;
  return raw;
}

function foodNutrientsPer100g(detail) {
  const nutrients = Array.isArray(detail.foodNutrients) ? detail.foodNutrients : [];
  return Object.fromEntries(Object.entries(NUTRIENTS).map(([key, definition]) => {
    const source = nutrients.find(item => amountForFoodNutrient(item, definition) !== null);
    return [key, source ? amountForFoodNutrient(source, definition) : null];
  }));
}

export async function getFoodDataCentralDetails(fdcId) {
  const id = Number(fdcId);
  if (!Number.isInteger(id) || id <= 0) throw new NutritionDataError("Choose a valid food record from the search results.", 400);
  const cached = cacheGet(detailCache, String(id));
  if (cached) return cached;
  const detail = await request(`/food/${id}`, { operation: "food_details" });
  if (!detail || detail.fdcId !== id || typeof detail.description !== "string") {
    throw new NutritionDataError("The selected food record is no longer available. Search again.", 404);
  }
  const portions = (Array.isArray(detail.foodPortions) ? detail.foodPortions : []).map((portion, index) => {
    const grams = Number(portion.gramWeight);
    if (!Number.isFinite(grams) || grams <= 0) return null;
    const description = typeof portion.portionDescription === "string" && portion.portionDescription.trim()
      ? portion.portionDescription.trim()
      : [portion.amount, portion.measureUnit?.name || portion.modifier].filter(Boolean).join(" ");
    return { index, description: description || `${grams} g`, grams };
  }).filter(Boolean);
  return cacheSet(detailCache, String(id), {
    fdcId: id,
    description: detail.description,
    dataType: detail.dataType || "FoodData Central",
    source: "USDA FoodData Central",
    sourceUrl: `https://fdc.nal.usda.gov/food/${id}`,
    referenceGrams: 100,
    nutritionPer100g: foodNutrientsPer100g(detail),
    portions,
  });
}

function round(value) {
  return Math.round(value * 10) / 10;
}

export async function analyzeFoodDataCentralMeal(items) {
  if (!Array.isArray(items) || !items.length || items.length > 12) {
    throw new NutritionDataError("Add between 1 and 12 foods before analyzing the meal.", 400);
  }
  const analyzedItems = [];
  for (const item of items) {
    const detail = await getFoodDataCentralDetails(item?.fdcId);
    let grams;
    let portionDescription;
    if (item?.portionIndex !== undefined && item?.portionIndex !== null) {
      const portionIndex = Number(item.portionIndex);
      const portion = detail.portions.find(entry => entry.index === portionIndex);
      const quantity = Number(item.quantity);
      if (!portion || !Number.isFinite(quantity) || quantity <= 0 || quantity > 100) {
        throw new NutritionDataError(`Enter a valid quantity for ${detail.description}.`, 400);
      }
      grams = portion.grams * quantity;
      portionDescription = `${quantity} × ${portion.description}`;
    } else {
      grams = Number(item?.grams);
      if (!Number.isFinite(grams) || grams <= 0 || grams > 10000) {
        throw new NutritionDataError(`Enter a valid gram amount for ${detail.description}.`, 400);
      }
      portionDescription = `${grams} g`;
    }
    const nutrition = scaleNutritionForGrams(detail.nutritionPer100g, grams);
    analyzedItems.push({
      fdcId: detail.fdcId,
      foodName: detail.description,
      quantity: item?.portionIndex === undefined || item?.portionIndex === null ? grams : Number(item.quantity),
      portionDescription,
      grams: round(grams),
      nutrition,
      source: detail.source,
      dataType: detail.dataType,
      sourceUrl: detail.sourceUrl,
      referenceGrams: detail.referenceGrams,
    });
  }
  const totals = Object.fromEntries(Object.keys(NUTRIENTS).map(key => {
    const values = analyzedItems.map(item => item.nutrition[key]);
    return [key, values.some(value => value === null) ? null : round(values.reduce((sum, value) => sum + value, 0))];
  }));
  return { items: analyzedItems, nutrition: totals, source: "USDA FoodData Central; values scaled from each selected record's per-100 g composition." };
}

export function clearFoodDataCentralCache() {
  searchCache.clear();
  detailCache.clear();
}
