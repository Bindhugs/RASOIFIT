import db from "../database/db.js";
import {
  normalizeIngredient,
  recommendMeals,
  analyzeNutrition,
  getAnalyzableFoods,
  suggestAlternatives,
} from "../algorithms/recommendation.js";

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

export function saveIngredient(req, res) {
  const { name, quantity, category } = req.body;
  if (typeof name !== "string" || !name.trim()) return res.status(400).json({ success: false, message: "Ingredient name is required." });
  if ((quantity !== undefined && typeof quantity !== "string") || (category !== undefined && typeof category !== "string")) {
    return res.status(400).json({ success: false, message: "Ingredient quantity and category must be text." });
  }
  const cleanName = name.trim().replace(/\s+/g, " ");
  const duplicate = db.prepare("SELECT name FROM ingredients WHERE user_id=?").all(req.user.id)
    .some(item => normalizeIngredient(item.name) === normalizeIngredient(cleanName));
  if (duplicate) return res.status(409).json({ success: false, message: "This ingredient is already in your kitchen inventory." });
  db.prepare("INSERT INTO ingredients (user_id,name,quantity,category) VALUES (?,?,?,?)").run(req.user.id, cleanName, quantity?.trim() || "", category?.trim() || "");
  res.status(201).json({ success: true, message: "Ingredient added." });
}

export function updateIngredient(req, res) {
  const ingredientId = Number(req.params.id);
  const owned = db.prepare("SELECT id FROM ingredients WHERE id=? AND user_id=?").get(ingredientId, req.user.id);
  if (!owned) return res.status(404).json({ success: false, message: "Ingredient not found." });
  const { name, quantity, category } = req.body || {};
  if (typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ success: false, message: "Ingredient name is required." });
  }
  if ((quantity !== undefined && typeof quantity !== "string") || (category !== undefined && typeof category !== "string")) {
    return res.status(400).json({ success: false, message: "Ingredient quantity and category must be text." });
  }
  const cleanName = name.trim().replace(/\s+/g, " ");
  const duplicate = db.prepare("SELECT id, name FROM ingredients WHERE user_id=? AND id != ?").all(req.user.id, ingredientId)
    .some(item => normalizeIngredient(item.name) === normalizeIngredient(cleanName));
  if (duplicate) return res.status(409).json({ success: false, message: "This ingredient is already in your kitchen inventory." });
  db.prepare("UPDATE ingredients SET name=?, quantity=?, category=? WHERE id=? AND user_id=?").run(
    cleanName,
    quantity?.trim() || "",
    category?.trim() || "",
    ingredientId,
    req.user.id,
  );
  res.json({ success: true, message: "Ingredient updated." });
}

export function deleteIngredient(req, res) {
  db.prepare("DELETE FROM ingredients WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  res.json({ success: true, message: "Ingredient removed." });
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
  const preferences = db.prepare("SELECT meal_type,budget,available_ingredients FROM planner_preferences WHERE user_id=?").get(req.user.id);
  if (preferences) {
    return res.json({
      success: true,
      preferences: {
        mealType: preferences.meal_type,
        budget: preferences.budget,
        availableIngredients: jsonArray(preferences.available_ingredients),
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
  db.prepare(`
    INSERT INTO planner_preferences (user_id,meal_type,budget,available_ingredients)
    VALUES (?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET
      meal_type=excluded.meal_type,
      budget=excluded.budget,
      available_ingredients=excluded.available_ingredients,
      updated_at=CURRENT_TIMESTAMP
  `).run(req.user.id, mealType, Number(budget), JSON.stringify(normalizedIngredients));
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
  const { mealName, mealType, portion, calories, protein, carbs, fats, fibre } = req.body;
  if (!mealName?.trim()) return res.status(400).json({ success: false, message: "Meal name is required." });
  db.prepare("INSERT INTO meal_history (user_id,meal_name,meal_type,portion,calories,protein,carbs,fats,fibre) VALUES (?,?,?,?,?,?,?,?,?)").run(req.user.id, mealName.trim(), mealType || "", portion || "", Number(calories) || 0, Number(protein) || 0, Number(carbs) || 0, Number(fats) || 0, Number(fibre) || 0);
  res.status(201).json({ success: true, message: "Meal added to history." });
}

export function listMealHistory(req, res) {
  const rows = db.prepare("SELECT * FROM meal_history WHERE user_id=? ORDER BY eaten_at DESC, id DESC").all(req.user.id);
  res.json({ success: true, history: rows });
}

export function deleteMealHistory(req, res) {
  db.prepare("DELETE FROM meal_history WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  res.json({ success: true, message: "Meal history entry removed." });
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

const SUPPORTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export function analyzeFoodImage(req, res) {
  const { fileName, mimeType, fileSize } = req.body || {};
  if (typeof fileName !== "string" || !fileName.trim()) {
    return res.status(400).json({ success: false, message: "Select a food image file first." });
  }
  if (!SUPPORTED_IMAGE_TYPES.includes(mimeType)) {
    return res.status(400).json({ success: false, message: "Upload a valid JPEG, PNG, or WebP image." });
  }
  if (!Number.isFinite(Number(fileSize)) || Number(fileSize) <= 0 || Number(fileSize) > MAX_IMAGE_SIZE_BYTES) {
    return res.status(400).json({ success: false, message: "Image size must be greater than 0 and up to 5 MB." });
  }
  return res.status(501).json({
    success: false,
    configured: false,
    message: "Automated food image recognition is not configured in this local environment. No vision AI model is connected; please select the food in the local nutrition lookup for approximate estimates.",
  });
}

export function listShopping(req, res) {
  const rows = db.prepare("SELECT * FROM shopping_lists WHERE user_id=? ORDER BY created_at DESC").all(req.user.id);
  res.json({ success: true, items: rows });
}

export function saveShopping(req, res) {
  const { name, quantity, items } = req.body;
  const insert = db.prepare("INSERT INTO shopping_lists (user_id,name,quantity) VALUES (?,?,?)");
  if (Array.isArray(items)) {
    const validItems = items.map(item => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
    if (!validItems.length) {
      return res.status(400).json({ success: false, message: "Enter at least one shopping list item." });
    }
    const transaction = db.transaction(() => validItems.forEach(item => insert.run(req.user.id, item, "")));
    transaction();
  } else if (name?.trim()) {
    insert.run(req.user.id, name.trim(), quantity?.trim() || "");
  } else {
    return res.status(400).json({ success: false, message: "Item name is required." });
  }
  res.status(201).json({ success: true, message: "Shopping list updated." });
}

export function updateShopping(req, res) {
  db.prepare("UPDATE shopping_lists SET is_checked=? WHERE id=? AND user_id=?").run(req.body.isChecked ? 1 : 0, req.params.id, req.user.id);
  res.json({ success: true });
}

export function deleteShopping(req, res) {
  db.prepare("DELETE FROM shopping_lists WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  res.json({ success: true });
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
  if (!["en", "kn", "hi", "ta"].includes(language)) {
    return res.status(400).json({ success: false, message: "Choose a supported language." });
  }
  if (typeof notifications !== "boolean" && notifications !== 0 && notifications !== 1) {
    return res.status(400).json({ success: false, message: "Notification setting must be enabled or disabled." });
  }
  db.prepare("INSERT INTO user_settings (user_id,theme,language,notifications) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme,language=excluded.language,notifications=excluded.notifications,updated_at=CURRENT_TIMESTAMP").run(req.user.id, theme, language, notifications ? 1 : 0);
  res.json({ success: true, message: "Settings saved." });
}

export function assistant(req, res) {
  const message = String(req.body?.message || "").toLowerCase();
  let reply;
  if (!message.trim()) reply = "Ask me about nutrition, recipes, ingredients, or meal planning.";
  else if (message.includes("protein")) reply = "For protein, locally available options include dal, paneer, egg and chicken. The listed values are estimates from the local sample dataset.";
  else if (message.includes("recipe") || message.includes("ingredient")) reply = "Try a dal rice bowl, masala oats, paneer spinach bowl or banana oat porridge. Add your kitchen ingredients to the planner for filtered recommendations.";
  else if (message.includes("allerg")) reply = "Your profile allergies are excluded automatically by the meal recommendation filter.";
  else if (message.includes("budget")) reply = "Set a meal budget in the planner. The recommendation algorithm filters meals by estimated cost before ranking them.";
  else if (message.includes("weight") || message.includes("goal") || message.includes("muscle")) reply = "Set your health goal in My profile. The planner ranks higher-fibre meals for weight loss, calorie-dense meals for weight gain, and higher-protein meals for muscle building.";
  else if (message.includes("breakfast") || message.includes("lunch") || message.includes("dinner") || message.includes("snack")) reply = "Choose Breakfast, Lunch, Dinner, or Snacks in the Food planner along with your available ingredients to see matching Indian recipes.";
  else if (message.includes("calorie") || message.includes("nutrition") || message.includes("carb") || message.includes("fibre") || message.includes("fat")) reply = "Open the Nutrition page to inspect approximate calories, protein, carbs, fats, and fibre per gram from the local sample dataset.";
  else reply = "I am a local rule-based food assistant. I can help with recipes, substitutions, budget planning and general nutrition. This is not a medical diagnosis.";
  res.json({ success: true, reply, mode: "rule-based local assistant" });
}
