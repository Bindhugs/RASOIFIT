import { scaleNutritionForGrams } from "../../src/services/nutritionMath.js";

const BASE_URL = "https://api.nal.usda.gov/fdc/v1";
const CACHE_TTL_MS = 15 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const searchCache = new Map();
const detailCache = new Map();
const recipeNutritionCache = new Map();
const inFlightSearches = new Map();
const inFlightDetails = new Map();

// Small, reviewed ingredient-to-record crosswalk for names that repeatedly
// produce several plausible USDA search results. These are record identifiers,
// never nutrient constants: nutrient values are fetched from FoodData Central
// and scaled from the recipe's saved gram quantities on every cache miss.
const PREFERRED_RECIPE_RECORDS = new Map([
  ["oat", 2346396], // Oats, whole grain, rolled, old fashioned (Foundation)
  ["rolled oat", 2346396],
  ["tomato", 2709719], // Tomatoes, raw (Survey / FNDDS)
  ["spinach", 168462], // Spinach, raw (SR Legacy)
]);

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
  if (inFlightSearches.has(`search:${cacheKey}`)) return inFlightSearches.get(`search:${cacheKey}`);
  const pending = (async () => {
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
  })();
  inFlightSearches.set(`search:${cacheKey}`, pending);
  try { return await pending; }
  finally { inFlightSearches.delete(`search:${cacheKey}`); }
}

function normalizedFoodName(value) {
  return foodNameTokens(value).join(" ");
}

function foodNameTokens(value) {
  return String(value || "").toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean).map(token => {
    if (token === "chilli" || token === "chillies") return "chili";
    if (token.endsWith("ies") && token.length > 4) return `${token.slice(0, -3)}y`;
    if (token.endsWith("oes") && token.length > 4) return token.slice(0, -2);
    if (token.endsWith("s") && !/(ss|us|is)$/.test(token) && token.length > 3) return token.slice(0, -1);
    return token;
  });
}

function confidentIngredientMatch(query, foods) {
  const wanted = normalizedFoodName(query);
  if (!wanted) return null;
  const exact = foods.filter(food => normalizedFoodName(food.description) === wanted);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  // USDA descriptions often append preparation details after a comma. Accept
  // that form only when the leading food name is an exact, unique match.
  const leading = foods.filter(food => normalizedFoodName(food.description.split(",")[0]) === wanted);
  if (leading.length === 1) return leading[0];
  if (leading.length > 1) return null;
  const wantedTokens = foodNameTokens(query);
  if (!wantedTokens.length) return null;
  const equivalent = foods.filter(food => {
    const available = new Set(foodNameTokens(food.description));
    return wantedTokens.every(token => available.has(token));
  });
  return equivalent.length === 1 ? equivalent[0] : null;
}

const RECIPE_NUTRIENTS = ["calories", "protein", "carbs", "fats", "fibre", "sugar"];

export async function estimatePlannerRecipeNutrition(ingredientQuantities) {
  if (!ingredientQuantities || typeof ingredientQuantities !== "object" || Array.isArray(ingredientQuantities)) {
    return { nutrition: Object.fromEntries(RECIPE_NUTRIENTS.map(key => [key, null])), nutritionStatus: "unavailable", nutritionSource: null, unmatchedIngredients: [] };
  }
  const entries = Object.entries(ingredientQuantities).filter(([name, grams]) => typeof name === "string" && name.trim() && Number.isFinite(Number(grams)) && Number(grams) > 0);
  const cacheKey = JSON.stringify(entries.map(([name, grams]) => [normalizedFoodName(name), Number(grams)]).sort(([a], [b]) => a.localeCompare(b)));
  const cached = cacheGet(recipeNutritionCache, cacheKey);
  if (cached) return cached;
  if (!entries.length) return { nutrition: Object.fromEntries(RECIPE_NUTRIENTS.map(key => [key, null])), nutritionStatus: "unavailable", nutritionSource: null, unmatchedIngredients: [] };

  const settled = await Promise.allSettled(entries.map(async ([ingredient, grams]) => {
    try {
      const preferredFdcId = PREFERRED_RECIPE_RECORDS.get(normalizedFoodName(ingredient));
      const matches = preferredFdcId ? [] : await searchFoodDataCentral(ingredient);
      const selected = preferredFdcId
        ? { fdcId: preferredFdcId, description: "Reviewed USDA FoodData Central ingredient record", dataType: "FoodData Central" }
        : confidentIngredientMatch(ingredient, matches);
      if (!selected) return { ingredient, record: null, nutrition: null };
      const detail = await getFoodDataCentralDetails(selected.fdcId);
      const amount = Number(grams);
      const nutrition = Object.fromEntries(RECIPE_NUTRIENTS.map(key => {
        const per100g = detail.nutritionPer100g?.[key];
        return [key, Number.isFinite(per100g) ? per100g * amount / 100 : null];
      }));
      return { ingredient, record: { fdcId: detail.fdcId, foodName: detail.description, dataType: detail.dataType, sourceUrl: detail.sourceUrl, grams: amount, nutrition }, nutrition };
      } catch (error) {
        if (error instanceof NutritionDataError) throw error;
        throw new NutritionDataError("The USDA nutrition lookup could not be completed. Please retry.", 503);
      }
  }));
  const analyzed = settled.map((result, index) => result.status === "fulfilled"
    ? result.value
    : { ingredient: entries[index][0], record: null, nutrition: null, lookupError: result.reason });
  const unmatchedIngredients = analyzed.filter(item => !item.record).map(item => item.ingredient);
  const hasUnmatchedIngredients = analyzed.some(item => !item.record);
  const nutrition = Object.fromEntries(RECIPE_NUTRIENTS.map(key => {
    const values = analyzed.map(item => item.nutrition?.[key]);
    const knownValues = values.filter(value => typeof value === "number" && Number.isFinite(value));
    const subtotal = knownValues.reduce((sum, value) => sum + value, 0);
    // A zero subtotal from only matched ingredients (often salt) says nothing
    // about the meal when other ingredients are still unmatched. Keep an
    // actual measured zero when all ingredients were matched.
    return [key, knownValues.length && (!hasUnmatchedIngredients || subtotal > 0) ? round(subtotal) : null];
  }));
  const anyKnown = Object.values(nutrition).some(value => value !== null);
  const allComplete = unmatchedIngredients.length === 0 && RECIPE_NUTRIENTS.every(key => analyzed.every(item => typeof item.nutrition?.[key] === "number" && Number.isFinite(item.nutrition[key])));
  const unavailableNutrients = RECIPE_NUTRIENTS.filter(key => analyzed.some(item => typeof item.nutrition?.[key] !== "number" || !Number.isFinite(item.nutrition[key])));
  const lookupErrors = analyzed.filter(item => item.lookupError).map(item => ({ ingredient: item.ingredient, message: item.lookupError.message }));
  const result = {
    nutrition,
    nutritionStatus: allComplete ? "verified" : anyKnown ? "incomplete" : "unavailable",
    nutritionSource: analyzed.some(item => item.record) ? "USDA FoodData Central; ingredient quantities scaled from verified records." : null,
    nutritionRecords: analyzed.filter(item => item.record).map(item => item.record),
    unmatchedIngredients,
    unavailableNutrients,
    ...(lookupErrors.length ? { lookupErrors, nutritionMessage: lookupErrors[0].message } : {}),
  };
  return cacheSet(recipeNutritionCache, cacheKey, result);
}

function amountForFoodNutrient(foodNutrient, nutrientDefinition) {
  const nutrient = foodNutrient.nutrient || foodNutrient;
  const id = String(nutrient.id ?? foodNutrient.nutrientId ?? "");
  const number = String(nutrient.number ?? foodNutrient.nutrientNumber ?? "");
  if (!nutrientDefinition.ids.has(id) && !nutrientDefinition.numbers.has(number)) return null;
  const rawValue = foodNutrient.amount ?? foodNutrient.value;
  if (rawValue === null || rawValue === undefined || rawValue === "") return null;
  const raw = Number(rawValue);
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
  if (inFlightDetails.has(String(id))) return inFlightDetails.get(String(id));
  const pending = (async () => {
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
  })();
  inFlightDetails.set(String(id), pending);
  try { return await pending; }
  finally { inFlightDetails.delete(String(id)); }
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
  recipeNutritionCache.clear();
  inFlightSearches.clear();
  inFlightDetails.clear();
}
