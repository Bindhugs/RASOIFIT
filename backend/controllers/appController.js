import db from "../database/db.js";
import {
  normalizeIngredient,
  recommendMeals,
  analyzeNutrition,
  getAnalyzableFoods,
  suggestAlternatives,
} from "../algorithms/recommendation.js";
import { analyzeFoodImage, VisionAnalysisError } from "../services/foodImageAnalysis.js";

function jsonArray(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function jsonObject(value) {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function listFamily(req, res) {
  const rows = db.prepare("SELECT * FROM family_members WHERE user_id = ? ORDER BY id").all(req.user.id);
  res.json({ success: true, members: rows.map(row => ({ ...row, allergies: jsonArray(row.allergies), restrictions: jsonArray(row.restrictions) })) });
}

export function saveFamily(req, res) {
  const { id, name, age, dietaryType, allergies = [], restrictions = [] } = req.body;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 120) {
    return res.status(400).json({ success: false, message: "Enter a valid family member name." });
  }
  if (!Number.isInteger(age) || age < 1 || age > 120) {
    return res.status(400).json({ success: false, message: "Enter a family member age from 1 to 120." });
  }
  if (typeof dietaryType !== "string" || !dietaryType.trim() || dietaryType.trim().length > 100) {
    return res.status(400).json({ success: false, message: "Choose a family member dietary preference." });
  }
  if (
    !Array.isArray(allergies) ||
    !Array.isArray(restrictions) ||
    !allergies.every(item => typeof item === "string" && item.trim()) ||
    !restrictions.every(item => typeof item === "string" && item.trim())
  ) {
    return res.status(400).json({ success: false, message: "Family allergies and restrictions must be lists of values." });
  }
  if (id) {
    const owned = db.prepare("SELECT id FROM family_members WHERE id = ? AND user_id = ?").get(id, req.user.id);
    if (!owned) return res.status(404).json({ success: false, message: "Family member not found." });
    db.prepare("UPDATE family_members SET name=?, age=?, dietary_type=?, allergies=?, restrictions=? WHERE id=?").run(name.trim(), age, dietaryType.trim(), JSON.stringify(allergies), JSON.stringify(restrictions), id);
  } else {
    db.prepare("INSERT INTO family_members (user_id,name,age,dietary_type,allergies,restrictions) VALUES (?,?,?,?,?,?)").run(req.user.id, name.trim(), age, dietaryType.trim(), JSON.stringify(allergies), JSON.stringify(restrictions));
  }
  res.status(id ? 200 : 201).json({ success: true, message: "Family member saved." });
}

export function deleteFamily(req, res) {
  db.prepare("DELETE FROM family_members WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  res.json({ success: true, message: "Family member removed." });
}

export function listIngredients(req, res) {
  const rows = db.prepare("SELECT * FROM ingredients WHERE user_id=? ORDER BY name").all(req.user.id);
  res.json({ success: true, ingredients: rows });
}

export function getRecommendations(req, res) {
  const { mealType, budget, availableIngredients = [], dietaryType, includeFamily = false } = req.body;
  if (!Array.isArray(availableIngredients) || !availableIngredients.every(item => typeof item === "string")) {
    return res.status(400).json({ success: false, message: "Available ingredients must be a list of names." });
  }
  if (budget !== undefined && (!Number.isFinite(Number(budget)) || Number(budget) < 1)) {
    return res.status(400).json({ success: false, message: "Enter a valid meal budget." });
  }
  const profile = db.prepare("SELECT monthly_budget,dietary_type,living_arrangement,living_mode,health_goal FROM user_profiles WHERE user_id=?").get(req.user.id);
  const allergyRows = db.prepare("SELECT allergy_name FROM user_allergies WHERE user_id=?").all(req.user.id);
  const preferenceRows = db.prepare("SELECT preference FROM user_dietary_preferences WHERE user_id=?").all(req.user.id);

  const allergies = allergyRows.map(row => row.allergy_name);
  const restrictions = preferenceRows.map(row => row.preference);

  if (includeFamily && profile?.living_mode === "Family mode") {
    const familyRows = db.prepare("SELECT allergies, restrictions FROM family_members WHERE user_id=?").all(req.user.id);
    for (const member of familyRows) {
      allergies.push(...jsonArray(member.allergies));
      restrictions.push(...jsonArray(member.restrictions));
    }
  }

  const meals = recommendMeals({
    mealType,
    budget: budget ?? 100,
    availableIngredients,
    allergies,
    dietaryType: dietaryType || profile?.dietary_type || "",
    restrictions,
    healthGoal: profile?.health_goal || "",
    livingArrangement: profile?.living_arrangement || "",
  });
  res.json({ success: true, meals });
}

export function getPlannerPreferences(req, res) {
  const preferences = db.prepare("SELECT meal_type,budget,available_ingredients,dietary_type FROM planner_preferences WHERE user_id=?").get(req.user.id);
  const profile = db.prepare("SELECT dietary_type FROM user_profiles WHERE user_id=?").get(req.user.id);
  if (preferences) {
    return res.json({
      success: true,
      preferences: {
        mealType: preferences.meal_type,
        budget: preferences.budget,
        availableIngredients: jsonArray(preferences.available_ingredients),
        dietaryType: preferences.dietary_type || profile?.dietary_type || "Vegetarian",
      },
    });
  }
  const inventory = db.prepare("SELECT name FROM ingredients WHERE user_id=? ORDER BY name").all(req.user.id);
  res.json({
    success: true,
    preferences: {
      mealType: "breakfast",
      budget: 100,
      availableIngredients: inventory.map(item => item.name),
      dietaryType: profile?.dietary_type || "Vegetarian",
    },
  });
}

export function savePlannerPreferences(req, res) {
  const { mealType = "breakfast", budget = 100, availableIngredients = [] } = req.body || {};
  if (!["breakfast", "lunch", "dinner", "snacks"].includes(mealType)) {
    return res.status(400).json({ success: false, message: "Choose a valid meal type." });
  }
  if (!Number.isFinite(Number(budget)) || Number(budget) < 1) {
    return res.status(400).json({ success: false, message: "Enter a valid meal budget." });
  }
  if (!Array.isArray(availableIngredients) || !availableIngredients.every(item => typeof item === "string" && item.trim())) {
    return res.status(400).json({ success: false, message: "Planner ingredients must be a list of names." });
  }
  const normalizedIngredients = [];
  const seen = new Set();
  for (const item of availableIngredients) {
    const name = item.trim().replace(/\s+/g, " ");
    const key = normalizeIngredient(name);
    if (key && !seen.has(key)) {
      seen.add(key);
      normalizedIngredients.push(name);
    }
  }
  const existing = db.prepare("SELECT dietary_type FROM planner_preferences WHERE user_id=?").get(req.user.id);
  const profile = db.prepare("SELECT dietary_type FROM user_profiles WHERE user_id=?").get(req.user.id);
  const dietaryType = req.body?.dietaryType === undefined
    ? existing?.dietary_type || profile?.dietary_type || "Vegetarian"
    : req.body.dietaryType;
  if (!["Vegetarian", "Non-vegetarian", "Vegan", "Eggetarian"].includes(dietaryType)) {
    return res.status(400).json({ success: false, message: "Choose a valid planner dietary type." });
  }
  db.prepare(`
    INSERT INTO planner_preferences (user_id,meal_type,budget,available_ingredients,dietary_type)
    VALUES (?,?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET
      meal_type=excluded.meal_type,
      budget=excluded.budget,
      available_ingredients=excluded.available_ingredients,
      dietary_type=excluded.dietary_type,
      updated_at=CURRENT_TIMESTAMP
  `).run(req.user.id, mealType, Number(budget), JSON.stringify(normalizedIngredients), dietaryType);
  res.json({ success: true, message: "Planner preferences saved." });
}

export function saveMealPlan(req, res) {
  const { name, mealType, planDate, budget, ingredients = [], nutrition = {}, estimatedCost, prepTime } = req.body;
  if (!name?.trim()) return res.status(400).json({ success: false, message: "Meal name is required." });
  const result = db.prepare("INSERT INTO meal_plans (user_id,name,meal_type,plan_date,budget,ingredients,nutrition,estimated_cost,prep_time) VALUES (?,?,?,?,?,?,?,?,?)").run(req.user.id, name.trim(), mealType || "snacks", planDate || null, budget || null, JSON.stringify(ingredients), JSON.stringify(nutrition), estimatedCost || null, prepTime || null);
  res.status(201).json({ success: true, meal: { id: Number(result.lastInsertRowid) }, message: "Meal plan saved." });
}

export function listMealPlans(req, res) {
  const rows = db.prepare("SELECT * FROM meal_plans WHERE user_id=? ORDER BY created_at DESC, id DESC").all(req.user.id);
  res.json({ success: true, mealPlans: rows.map(row => ({ ...row, ingredients: jsonArray(row.ingredients), nutrition: jsonObject(row.nutrition) })) });
}

export function deleteMealPlan(req, res) {
  db.prepare("DELETE FROM meal_plans WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  res.json({ success: true, message: "Saved meal removed." });
}

export function markMealEaten(req, res) {
  const { mealName, mealType, portion, calories, protein, carbs, fats, sugar, fibre, nutritionDetails } = req.body || {};
  if (typeof mealName !== "string" || !mealName.trim()) return res.status(400).json({ success: false, message: "Meal name is required." });
  const nutrients = { calories, protein, carbs, fats, sugar, fibre };
  const values = {};
  for (const [name, value] of Object.entries(nutrients)) {
    if (value === undefined || value === null || value === "") {
      values[name] = null;
      continue;
    }
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ success: false, message: `Meal ${name} must be a non-negative number.` });
    }
    values[name] = amount;
  }
  if (nutritionDetails !== undefined && (!Array.isArray(nutritionDetails) || nutritionDetails.length > 12)) {
    return res.status(400).json({ success: false, message: "Meal nutrition details must contain at most 12 food items." });
  }
  const details = (nutritionDetails || []).map(item => {
    const fdcId = Number(item?.fdcId);
    const grams = Number(item?.grams);
    if (!Number.isInteger(fdcId) || fdcId <= 0 || !Number.isFinite(grams) || grams <= 0 || grams > 10000 ||
      typeof item?.foodName !== "string" || !item.foodName.trim() || item.foodName.length > 180 ||
      typeof item?.portionDescription !== "string" || item.portionDescription.length > 180 ||
      typeof item?.dataType !== "string" || item.dataType.length > 80 || item?.referenceGrams !== 100 ||
      !item?.nutrition || typeof item.nutrition !== "object" || Array.isArray(item.nutrition)) return null;
    const nutrients = {};
    for (const name of ["calories", "protein", "carbs", "fats", "fibre", "sugar"]) {
      const amount = item.nutrition[name];
      if (amount !== null && (!Number.isFinite(amount) || amount < 0)) return null;
      nutrients[name] = amount;
    }
    return {
      fdcId,
      foodName: item.foodName.trim(),
      dataType: item.dataType,
      source: "USDA FoodData Central",
      sourceUrl: `https://fdc.nal.usda.gov/food/${fdcId}`,
      referenceGrams: 100,
      portionDescription: item.portionDescription,
      grams,
      nutrition: nutrients,
    };
  });
  if (details.some(item => item === null) || JSON.stringify(details).length > 20000) {
    return res.status(400).json({ success: false, message: "One or more saved food source details were invalid." });
  }
  db.prepare("INSERT INTO meal_history (user_id,meal_name,meal_type,portion,calories,protein,carbs,fats,sugar,fibre,nutrition_details) VALUES (?,?,?,?,?,?,?,?,?,?,?)").run(req.user.id, mealName.trim(), typeof mealType === "string" ? mealType : "", typeof portion === "string" ? portion : "", values.calories, values.protein, values.carbs, values.fats, values.sugar, values.fibre, JSON.stringify(details));
  res.status(201).json({ success: true, message: "Meal added to history." });
}

export function listMealHistory(req, res) {
  const rows = db.prepare("SELECT * FROM meal_history WHERE user_id=? ORDER BY eaten_at DESC, id DESC").all(req.user.id);
  res.json({ success: true, history: rows.map(row => ({ ...row, nutritionDetails: jsonArray(row.nutrition_details) })) });
}

export function deleteMealHistory(req, res) {
  db.prepare("DELETE FROM meal_history WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  res.json({ success: true, message: "Meal history entry removed." });
}

export async function analyzeFoodPhoto(req, res) {
  const image = req.body?.image;
  const abortController = new AbortController();
  const abortIfDisconnected = () => {
    if (req.aborted || (res.destroyed && !res.writableEnded)) abortController.abort();
  };
  req.once("aborted", abortIfDisconnected);
  res.once("close", abortIfDisconnected);
  try {
    const result = await analyzeFoodImage(image, { signal: abortController.signal });
    if (req.aborted || res.destroyed) return;
    return res.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof VisionAnalysisError && error.status === 499) return;
    if (error instanceof VisionAnalysisError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error("Food photo analysis failed while preparing results");
    return res.status(500).json({ success: false, message: "Unable to prepare nutrition results. Please try again." });
  } finally {
    req.off("aborted", abortIfDisconnected);
    res.off("close", abortIfDisconnected);
  }
}

export function analyzeFood(req, res) {
  const { foodName, portionGrams = 100 } = req.body || {};
  const grams = Number(portionGrams);
  if (!Number.isFinite(grams) || grams <= 0 || grams > 10000) {
    return res.status(400).json({ success: false, message: "Enter a valid portion in grams between 1 and 10000." });
  }
  const nutrition = analyzeNutrition(foodName, grams);
  if (!nutrition) {
    return res.status(404).json({
      success: false,
      message: "This food is not in the local sample nutrition dataset. Try oats, milk, egg, chicken, rice, dal, paneer, tomato, spinach or banana.",
    });
  }
  const profile = db.prepare("SELECT dietary_type FROM user_profiles WHERE user_id=?").get(req.user.id);
  const allergyRows = db.prepare("SELECT allergy_name FROM user_allergies WHERE user_id=?").all(req.user.id);
  const normalizedFood = normalizeIngredient(foodName);
  const alternatives = suggestAlternatives(normalizedFood, {
    dietaryType: profile?.dietary_type || "",
    allergies: allergyRows.map(row => row.allergy_name),
  });
  res.json({
    success: true,
    foodName: normalizedFood,
    foods: getAnalyzableFoods(),
    nutrition,
    alternatives,
    source: "Local transparent sample dataset (approximate per provided portion)",
  });
}

export function getSettings(req, res) {
  let settings = db.prepare(`
    SELECT COALESCE(theme,'light') AS theme,
           COALESCE(language,'en') AS language,
           COALESCE(notifications,1) AS notifications
    FROM user_settings WHERE user_id=?
  `).get(req.user.id);
  if (!settings) settings = { theme: "light", language: "en", notifications: 1 };
  res.json({ success: true, settings });
}

export function saveSettings(req, res) {
  const existing = db.prepare("SELECT theme,language,notifications FROM user_settings WHERE user_id=?").get(req.user.id);
  const theme = req.body?.theme ?? existing?.theme ?? "light";
  const language = req.body?.language ?? existing?.language ?? "en";
  const notifications = req.body?.notifications ?? existing?.notifications ?? 1;
  if (!["light", "dark"].includes(theme)) {
    return res.status(400).json({ success: false, message: "Choose a valid theme." });
  }
  if (!["en", "kn", "hi", "ta", "te"].includes(language)) {
    return res.status(400).json({ success: false, message: "Choose a supported language." });
  }
  if (typeof notifications !== "boolean" && notifications !== 0 && notifications !== 1) {
    return res.status(400).json({ success: false, message: "Notification setting must be enabled or disabled." });
  }
  db.prepare("INSERT INTO user_settings (user_id,theme,language,notifications) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme,language=excluded.language,notifications=excluded.notifications,updated_at=CURRENT_TIMESTAMP").run(req.user.id, theme, language, notifications ? 1 : 0);
  res.json({ success: true, message: "Settings saved." });
}

export function assistant(req, res) {
  const rawMessage = String(req.body?.message || "").trim();
  const message = rawMessage.toLowerCase();
  const profile = db.prepare("SELECT dietary_type FROM user_profiles WHERE user_id=?").get(req.user.id);
  const allergies = db.prepare("SELECT allergy_name FROM user_allergies WHERE user_id=?").all(req.user.id).map(row => row.allergy_name);
  const preferences = db.prepare("SELECT preference FROM user_dietary_preferences WHERE user_id=?").all(req.user.id).map(row => row.preference);
  const setting = db.prepare("SELECT assistant_nickname FROM user_settings WHERE user_id=?").get(req.user.id);
  let reply;
  if (!message) reply = "What would you like help with? I can suggest meal ideas, explain nutrition estimates, or help you use the planner.";
  else if (message.includes("protein")) {
    const options = profile?.dietary_type === "Vegan" ? "dal, beans, chickpeas and tofu" : profile?.dietary_type === "Vegetarian" ? "dal, beans, paneer and yogurt" : profile?.dietary_type === "Eggetarian" ? "dal, paneer, yogurt and eggs" : "dal, beans, eggs, paneer or chicken";
    reply = `Some protein options to explore are ${options}. Check portions and the ingredient record for nutrition details.`;
  } else if (message.includes("recipe") || message.includes("ingredient")) reply = "Tell me what ingredients you have, or open the Food planner to find matching meal ideas. You can adjust the plan to your preferences.";
  else if (message.includes("allerg")) reply = allergies.length ? `Your profile lists ${allergies.join(", ")}. Please check every package and confirm preparation with the cook; suggestions cannot guarantee food is allergen-free.` : "I don’t see allergies saved in your profile. Add them in My profile, and still check labels and preparation with the cook.";
  else if (message.includes("diabet") || message.includes("blood sugar")) reply = preferences.some(item => /diabet|blood sugar/i.test(item)) ? "Your profile includes a diabetes or blood-sugar restriction, which can guide food swaps. For diabetes care or medication advice, please consult your healthcare professional." : "Your profile has no diabetes or blood-sugar restriction saved. Add it in My profile if relevant. For diabetes care or medication advice, please consult your healthcare professional.";
  else if (message.includes("blood pressure") || message.includes("hypertension")) reply = preferences.some(item => /blood pressure|hypertension|sodium|salt/i.test(item)) ? "Your saved salt or blood-pressure restriction can guide food swaps. Check sodium and serving sizes on labels and follow your healthcare professional’s advice." : "Your profile has no salt or blood-pressure restriction saved. Add it in My profile if relevant. Check sodium and serving sizes on labels.";
  else if (message.includes("budget")) reply = "Set a meal budget in the planner. It uses that amount to filter meal ideas by estimated cost.";
  else if (message.includes("weight") || message.includes("goal") || message.includes("muscle")) reply = "Your health goal is part of My profile. The planner uses it when ranking meal ideas; it is general guidance, not a medical plan.";
  else if (message.includes("breakfast") || message.includes("lunch") || message.includes("dinner") || message.includes("snack")) reply = "Choose a meal type in Food planner and add ingredients you have to see matching ideas.";
  else if (message.includes("calorie") || message.includes("nutrition") || message.includes("carb") || message.includes("fibre") || message.includes("fat")) reply = "In Nutrition, search USDA food records or confirm foods detected from a photo, then choose portions to calculate estimates from those records.";
  else reply = "I can help with recipes, food swaps, planner steps and general nutrition. I use simple local rules, so I may not know every ingredient or nutrition detail. This isn’t medical advice.";
  const nickname = typeof setting?.assistant_nickname === "string" ? setting.assistant_nickname : "";
  if (nickname && req.body?.useNickname === true && rawMessage.length > 0 && !/^(hi|hello|hey)\b/i.test(rawMessage)) reply = `${nickname}, ${reply.charAt(0).toLowerCase()}${reply.slice(1)}`;
  res.json({ success: true, reply, mode: "rule-based local assistant" });
}

export function getAssistantProfile(req, res) {
  const setting = db.prepare("SELECT assistant_nickname, assistant_nickname_skipped FROM user_settings WHERE user_id=?").get(req.user.id);
  res.json({ success: true, assistant: { nickname: setting?.assistant_nickname || "", skipped: Boolean(setting?.assistant_nickname_skipped) } });
}

export function saveAssistantProfile(req, res) {
  const nickname = req.body?.nickname;
  const skipped = req.body?.skipped;
  if (typeof skipped !== "boolean" || (!skipped && (typeof nickname !== "string" || nickname.trim().length < 1 || nickname.trim().length > 40))) {
    return res.status(400).json({ success: false, message: "Enter a nickname up to 40 characters or skip this step." });
  }
  const value = skipped ? null : nickname.trim();
  db.prepare("INSERT INTO user_settings (user_id, assistant_nickname, assistant_nickname_skipped) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET assistant_nickname=excluded.assistant_nickname, assistant_nickname_skipped=excluded.assistant_nickname_skipped, updated_at=CURRENT_TIMESTAMP").run(req.user.id, value, skipped ? 1 : 0);
  res.json({ success: true, assistant: { nickname: value || "", skipped } });
}
