import db from "../database/db.js";
import { recommendMeals, analyzeNutrition } from "../algorithms/recommendation.js";

function jsonArray(value) {
  try { return JSON.parse(value || "[]"); } catch { return []; }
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
  if (!name?.trim()) return res.status(400).json({ success: false, message: "Ingredient name is required." });
  db.prepare("INSERT INTO ingredients (user_id,name,quantity,category) VALUES (?,?,?,?)").run(req.user.id, name.trim(), quantity?.trim() || "", category?.trim() || "");
  res.status(201).json({ success: true, message: "Ingredient added." });
}

export function deleteIngredient(req, res) {
  db.prepare("DELETE FROM ingredients WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  res.json({ success: true, message: "Ingredient removed." });
}

export function getRecommendations(req, res) {
  const { mealType, budget, availableIngredients = [], dietaryType } = req.body;
  const profile = db.prepare("SELECT monthly_budget,dietary_type FROM user_profiles WHERE user_id=?").get(req.user.id);
  const allergyRows = db.prepare("SELECT allergy_name FROM user_allergies WHERE user_id=?").all(req.user.id);
  const meals = recommendMeals({
    mealType,
    budget: budget || profile?.monthly_budget || 100,
    availableIngredients,
    allergies: allergyRows.map(row => row.allergy_name),
    dietaryType: dietaryType || profile?.dietary_type || "",
  });
  res.json({ success: true, meals });
}

export function saveMealPlan(req, res) {
  const { name, mealType, planDate, budget, ingredients = [], nutrition = {}, estimatedCost, prepTime } = req.body;
  if (!name?.trim()) return res.status(400).json({ success: false, message: "Meal name is required." });
  const result = db.prepare("INSERT INTO meal_plans (user_id,name,meal_type,plan_date,budget,ingredients,nutrition,estimated_cost,prep_time) VALUES (?,?,?,?,?,?,?,?,?)").run(req.user.id, name.trim(), mealType || "snacks", planDate || null, budget || null, JSON.stringify(ingredients), JSON.stringify(nutrition), estimatedCost || null, prepTime || null);
  res.status(201).json({ success: true, meal: { id: Number(result.lastInsertRowid) }, message: "Meal plan saved." });
}

export function listMealPlans(req, res) {
  const rows = db.prepare("SELECT * FROM meal_plans WHERE user_id=? ORDER BY created_at DESC").all(req.user.id);
  res.json({ success: true, mealPlans: rows.map(row => ({ ...row, ingredients: jsonArray(row.ingredients), nutrition: jsonArray(row.nutrition) })) });
}

export function markMealEaten(req, res) {
  const { mealName, mealType, portion, calories, protein, carbs, fats, fibre } = req.body;
  if (!mealName?.trim()) return res.status(400).json({ success: false, message: "Meal name is required." });
  db.prepare("INSERT INTO meal_history (user_id,meal_name,meal_type,portion,calories,protein,carbs,fats,fibre) VALUES (?,?,?,?,?,?,?,?,?)").run(req.user.id, mealName.trim(), mealType || "", portion || "", calories || 0, protein || 0, carbs || 0, fats || 0, fibre || 0);
  res.status(201).json({ success: true, message: "Meal added to history." });
}

export function listMealHistory(req, res) {
  const rows = db.prepare("SELECT * FROM meal_history WHERE user_id=? ORDER BY eaten_at DESC").all(req.user.id);
  res.json({ success: true, history: rows });
}

export function analyzeFood(req, res) {
  const { foodName, portionGrams } = req.body;
  const nutrition = analyzeNutrition(foodName, portionGrams);
  if (!nutrition) return res.status(404).json({ success: false, message: "This food is not in the local sample nutrition dataset. Try oats, milk, egg, chicken, rice, dal, paneer, tomato, spinach or banana." });
  res.json({ success: true, nutrition, source: "Local transparent sample dataset (approximate per provided portion)" });
}

export function listShopping(req, res) {
  const rows = db.prepare("SELECT * FROM shopping_lists WHERE user_id=? ORDER BY created_at DESC").all(req.user.id);
  res.json({ success: true, items: rows });
}

export function saveShopping(req, res) {
  const { name, quantity, items } = req.body;
  const insert = db.prepare("INSERT INTO shopping_lists (user_id,name,quantity) VALUES (?,?,?)");
  if (Array.isArray(items)) {
    const transaction = db.transaction(() => items.filter(item => item?.trim()).forEach(item => insert.run(req.user.id, item.trim(), "")));
    transaction();
  } else if (name?.trim()) insert.run(req.user.id, name.trim(), quantity?.trim() || "");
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
  let settings = db.prepare("SELECT theme,language,notifications FROM user_settings WHERE user_id=?").get(req.user.id);
  if (!settings) settings = { theme: "light", language: "en", notifications: 1 };
  res.json({ success: true, settings });
}

export function saveSettings(req, res) {
  const { theme = "light", language = "en", notifications = 1 } = req.body;
  db.prepare("INSERT INTO user_settings (user_id,theme,language,notifications) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme,language=excluded.language,notifications=excluded.notifications,updated_at=CURRENT_TIMESTAMP").run(req.user.id, ["light", "dark"].includes(theme) ? theme : "light", ["en", "kn"].includes(language) ? language : "en", notifications ? 1 : 0);
  res.json({ success: true, message: "Settings saved." });
}

export function assistant(req, res) {
  const message = String(req.body.message || "").toLowerCase();
  let reply;
  if (!message.trim()) reply = "Ask me about nutrition, recipes, ingredients, or meal planning.";
  else if (message.includes("protein")) reply = "For protein, locally available options include dal, paneer, egg and chicken. The listed values are estimates from the local sample dataset.";
  else if (message.includes("recipe") || message.includes("ingredient")) reply = "Try a dal rice bowl, masala oats, paneer spinach bowl or banana oat porridge. Add your kitchen ingredients to the planner for filtered recommendations.";
  else if (message.includes("allerg")) reply = "Your profile allergies are excluded automatically by the meal recommendation filter.";
  else if (message.includes("budget")) reply = "Set a meal budget in the planner. The recommendation algorithm filters meals by estimated cost before ranking them.";
  else reply = "I am a local rule-based food assistant. I can help with recipes, substitutions, budget planning and general nutrition. This is not a medical diagnosis.";
  res.json({ success: true, reply, mode: "rule-based local assistant" });
}
