import db from "../database/db.js";
import {
  normalizeIngredient,
  recommendMeals,
  findFoodWarnings,
  analyzeNutrition,
  getAnalyzableFoods,
  suggestAlternatives,
} from "../algorithms/recommendation.js";
import { analyzeFoodImage, VisionAnalysisError } from "../services/foodImageAnalysis.js";
import { getPersonalization, sharedEligibility, conditionRestrictions } from "../services/personalization.js";
import { randomUUID } from "node:crypto";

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

function profileMealBudget(monthlyBudget) {
  const monthly = Number(monthlyBudget);
  return Number.isFinite(monthly) && monthly > 0 ? Math.max(1, Math.round(monthly / 120)) : 100;
}

function hideUnverifiedRecipeNutrition(meals) {
  return meals.map(meal => ({
    ...meal,
    nutrition: { calories: null, protein: null, carbs: null, fats: null, fibre: null },
    nutritionStatus: "unavailable until USDA food records are selected",
  }));
}

function fitsCookingFacilities(meal, facilities = []) {
  const limits = facilities.join(" ").toLowerCase();
  if (!/(no stove|no kitchen|no cooking|microwave only|no cooking equipment)/.test(limits)) return true;
  return !meal.instructions.some(step => /\b(pan|stove|stovetop|boil|cook|simmer|fry)\b/i.test(step));
}

export function listFamily(req, res) {
  const rows = db.prepare("SELECT * FROM family_members WHERE user_id = ? ORDER BY id").all(req.user.id);
  res.json({ success: true, members: rows.map(row => ({ ...row, allergies: jsonArray(row.allergies), restrictions: jsonArray(row.restrictions), health_conditions: jsonArray(row.health_conditions), health_goal: row.health_goal || "" })) });
}

export function saveFamily(req, res) {
  const { id, name, age, dietaryType, allergies = [], restrictions = [], healthGoal = "", healthConditions = [] } = req.body;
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
    !Array.isArray(healthConditions) ||
    !allergies.every(item => typeof item === "string" && item.trim()) ||
    !restrictions.every(item => typeof item === "string" && item.trim()) ||
    !healthConditions.every(item => typeof item === "string" && item.trim() && item.length <= 120)
  ) {
    return res.status(400).json({ success: false, message: "Family allergies and restrictions must be lists of values." });
  }
  if (typeof healthGoal !== "string" || healthGoal.length > 150) {
    return res.status(400).json({ success: false, message: "Enter a family health goal of 150 characters or fewer." });
  }
  if (id) {
    const owned = db.prepare("SELECT id FROM family_members WHERE id = ? AND user_id = ?").get(id, req.user.id);
    if (!owned) return res.status(404).json({ success: false, message: "Family member not found." });
    db.prepare("UPDATE family_members SET name=?, age=?, dietary_type=?, allergies=?, restrictions=?, health_goal=?, health_conditions=? WHERE id=? AND user_id=?").run(name.trim(), age, dietaryType.trim(), JSON.stringify(allergies), JSON.stringify(restrictions), healthGoal.trim(), JSON.stringify(healthConditions), id, req.user.id);
  } else {
    db.prepare("INSERT INTO family_members (user_id,name,age,dietary_type,allergies,restrictions,health_goal,health_conditions) VALUES (?,?,?,?,?,?,?,?)").run(req.user.id, name.trim(), age, dietaryType.trim(), JSON.stringify(allergies), JSON.stringify(restrictions), healthGoal.trim(), JSON.stringify(healthConditions));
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
  const { owner, family, livingMode } = getPersonalization(req.user.id);
  const ownerRestrictions = [...owner.restrictions, ...conditionRestrictions(owner.healthConditions)];
  const ownerMeals = recommendMeals({
    mealType,
    budget: budget ?? profileMealBudget(owner.budget),
    availableIngredients,
    allergies: owner.allergies,
    dietaryType: dietaryType || owner.dietaryType,
    restrictions: ownerRestrictions,
    healthGoal: owner.healthGoal,
    livingArrangement: owner.livingArrangement,
  }).filter(meal => fitsCookingFacilities(meal, owner.cookingFacilities));
  const useFamily = includeFamily === true && livingMode === "Family mode" && family.length > 0;
  if (!useFamily) return res.json({ success: true, meals: hideUnverifiedRecipeNutrition(ownerMeals), familyRecommendations: [], sharedMeals: [], healthConditionCaution: owner.healthConditions.length ? "Health conditions are considered only for explicit ingredient-avoidance terms such as gluten sensitivity or lactose intolerance. Other conditions are not clinically assessed; follow your clinician's advice." : null });

  const familyRecommendations = family.map(member => ({
    memberId: member.id,
    memberName: member.name,
    reason: `Screened for ${[member.dietaryType, ...member.allergies.map(item => `${item} allergy`), ...member.restrictions, ...member.healthConditions].filter(Boolean).join(", ") || "this member's saved profile"}.`,
    meals: hideUnverifiedRecipeNutrition(recommendMeals({
      mealType,
      budget: budget ?? profileMealBudget(owner.budget),
      availableIngredients,
      allergies: member.allergies,
      dietaryType: member.dietaryType,
      restrictions: [...member.restrictions, ...conditionRestrictions(member.healthConditions)],
      healthGoal: member.healthGoal,
      livingArrangement: owner.livingArrangement,
    }).filter(meal => fitsCookingFacilities(meal, owner.cookingFacilities))),
  }));
  const activeOwner = { ...owner, dietaryType: dietaryType || owner.dietaryType };
  const shared = sharedEligibility(activeOwner, family);
  const sharedDietSupported = [activeOwner, ...family].every(person => ["vegan", "vegetarian", "eggetarian", "non-vegetarian", "jain", "no specific preference"].includes(String(person.dietaryType || "").trim().toLowerCase()));
  const sharedMeals = sharedDietSupported ? recommendMeals({
    mealType,
    budget: budget ?? profileMealBudget(owner.budget),
    availableIngredients,
    allergies: shared.allergies,
    dietaryType: "No specific preference",
    restrictions: [...shared.restrictions, ...[activeOwner, ...family].flatMap(person => conditionRestrictions(person.healthConditions))],
    healthGoal: shared.healthGoal,
    livingArrangement: shared.livingArrangement,
    }).filter(meal => [activeOwner, ...family].every(person => !findFoodWarnings(meal.ingredients, {
    dietaryType: person.dietaryType,
    allergies: person.allergies,
      restrictions: [...person.restrictions, ...conditionRestrictions(person.healthConditions)],
  }).length) && fitsCookingFacilities(meal, owner.cookingFacilities)) : [];
  const healthConditionCaution = [...owner.healthConditions, ...family.flatMap(person => person.healthConditions)].length
    ? "Health conditions are considered only for explicit ingredient-avoidance terms such as gluten sensitivity or lactose intolerance. Other conditions are not clinically assessed; follow your clinician's advice."
    : null;
  return res.json({ success: true, meals: hideUnverifiedRecipeNutrition(ownerMeals), familyRecommendations, sharedMeals: hideUnverifiedRecipeNutrition(sharedMeals), sharedMealExplanation: sharedMeals.length ? null : "No catalog meal passed every listed family member's dietary, allergy and restriction checks for the available ingredients. Individual alternatives are screened separately.", healthConditionCaution });
}

export function getPlannerPreferences(req, res) {
  const preferences = db.prepare("SELECT meal_type,budget,available_ingredients,dietary_type FROM planner_preferences WHERE user_id=?").get(req.user.id);
  const profile = db.prepare("SELECT dietary_type, monthly_budget FROM user_profiles WHERE user_id=?").get(req.user.id);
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
      budget: profileMealBudget(profile?.monthly_budget),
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
  const { name, mealType, planDate, budget, ingredients = [], estimatedCost, prepTime } = req.body;
  if (!name?.trim()) return res.status(400).json({ success: false, message: "Meal name is required." });
  const result = db.prepare("INSERT INTO meal_plans (user_id,name,meal_type,plan_date,budget,ingredients,nutrition,estimated_cost,prep_time) VALUES (?,?,?,?,?,?,?,?,?)").run(req.user.id, name.trim(), mealType || "snacks", planDate || null, budget || null, JSON.stringify(ingredients), JSON.stringify({}), estimatedCost || null, prepTime || null);
  res.status(201).json({ success: true, meal: { id: Number(result.lastInsertRowid) }, message: "Meal plan saved." });
}

export function saveMealPlanBatch(req, res) {
  const { durationDays, days, requestKey } = req.body || {};
  if (typeof requestKey !== "string" || requestKey.length < 10 || requestKey.length > 80) {
    return res.status(400).json({ success: false, message: "A valid plan request key is required to prevent duplicate plans." });
  }
  const existingRequest = db.prepare("SELECT plan_group_id FROM meal_plan_requests WHERE user_id=? AND request_key=?").get(req.user.id, requestKey);
  if (existingRequest) return res.json({ success: true, plan: { id: existingRequest.plan_group_id, reused: true }, message: "This plan request was already saved." });
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365 || !Array.isArray(days) || days.length !== durationDays) {
    return res.status(400).json({ success: false, message: "A plan must include between 1 and 365 complete calendar days." });
  }
  const ownedFamilyMemberIds = new Set(db.prepare("SELECT id FROM family_members WHERE user_id=?").all(req.user.id).map(row => row.id));
  const dates = new Set();
  const valid = days.every(day => {
    const date = typeof day?.planDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day.planDate) ? new Date(`${day.planDate}T00:00:00Z`) : null;
    const validDate = date && !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day.planDate && !dates.has(day.planDate);
    if (validDate) dates.add(day.planDate);
    return validDate &&
    Array.isArray(day.meals) && day.meals.length <= 84 && day.meals.every(meal => typeof meal?.name === "string" && meal.name.trim() &&
      ["breakfast", "lunch", "snacks", "dinner"].includes(meal.mealType) && Array.isArray(meal.ingredients || []) && typeof (meal.nutrition || {}) === "object" && (meal.available === undefined || typeof meal.available === "boolean") &&
      ["owner", "shared", "member", undefined].includes(meal.targetScope) &&
      (meal.targetScope !== "member" || (Number.isInteger(meal.familyMemberId) && ownedFamilyMemberIds.has(meal.familyMemberId))) &&
      (meal.targetScope === "member" || meal.familyMemberId === undefined || meal.familyMemberId === null));
  });
  if (!valid) return res.status(400).json({ success: false, message: "Each plan day needs a valid date and meal entries." });
  const groupId = randomUUID();
  const insertDay = db.prepare("INSERT INTO meal_plan_days (user_id,plan_group_id,plan_date) VALUES (?,?,?)");
  const insertMeal = db.prepare("INSERT INTO meal_plans (user_id,name,meal_type,plan_date,budget,ingredients,nutrition,estimated_cost,prep_time,plan_group_id,status,target_scope,family_member_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)");
  const insertRequest = db.prepare("INSERT INTO meal_plan_requests (user_id,request_key,plan_group_id) VALUES (?,?,?)");
  const create = db.transaction(() => {
    insertRequest.run(req.user.id, requestKey, groupId);
    for (const day of days) {
      insertDay.run(req.user.id, groupId, day.planDate);
      for (const meal of day.meals) {
        insertMeal.run(req.user.id, meal.name.trim(), meal.mealType, day.planDate, meal.budget ?? null, JSON.stringify(meal.ingredients || []), JSON.stringify({}), meal.estimatedCost ?? null, meal.prepTime ?? null, groupId, meal.available === false ? "needs_replacement" : "planned", meal.targetScope || "owner", meal.familyMemberId ?? null);
      }
    }
  });
  create();
  res.status(201).json({ success: true, plan: { id: groupId, durationDays, days: days.length }, message: "Multi-day plan saved." });
}

export function completeMealPlanMeal(req, res) {
  const result = db.prepare("UPDATE meal_plans SET completed_at=COALESCE(completed_at,CURRENT_TIMESTAMP), status='completed' WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ success: false, message: "Planned meal not found." });
  res.json({ success: true, message: "Planned meal marked complete. This does not record consumption." });
}

export function replaceMealPlanMeal(req, res) {
  const meal = req.body || {};
  if (typeof meal.name !== "string" || !meal.name.trim()) return res.status(400).json({ success: false, message: "Enter a replacement meal name." });
  const result = db.prepare("UPDATE meal_plans SET name=?, meal_type=COALESCE(?,meal_type), ingredients=?, nutrition=?, estimated_cost=?, prep_time=?, completed_at=NULL, status='planned' WHERE id=? AND user_id=?").run(meal.name.trim(), meal.mealType || null, JSON.stringify(Array.isArray(meal.ingredients) ? meal.ingredients : []), JSON.stringify({}), Number.isFinite(Number(meal.estimatedCost)) ? Number(meal.estimatedCost) : null, Number.isInteger(meal.prepTime) ? meal.prepTime : null, req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ success: false, message: "Planned meal not found." });
  res.json({ success: true, message: "Planned meal replaced." });
}

export function completeMealPlanDay(req, res) {
  const result = db.prepare("UPDATE meal_plan_days SET completed_at=COALESCE(completed_at,CURRENT_TIMESTAMP) WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ success: false, message: "Planned day not found." });
  res.json({ success: true, message: "Plan activity marked complete. This does not record meals as consumed." });
}

export function listMealPlanDays(req, res) {
  const days = db.prepare(`SELECT d.*,
    (SELECT COUNT(*) FROM meal_plans p WHERE p.user_id=d.user_id AND p.plan_group_id=d.plan_group_id AND p.plan_date=d.plan_date) AS meal_count,
    (SELECT COUNT(*) FROM meal_plans p WHERE p.user_id=d.user_id AND p.plan_group_id=d.plan_group_id AND p.plan_date=d.plan_date AND p.completed_at IS NOT NULL) AS completed_meals
    FROM meal_plan_days d WHERE d.user_id=? ORDER BY d.plan_date DESC, d.id DESC`).all(req.user.id);
  res.json({ success: true, days });
}

export function listMealPlans(req, res) {
  const rows = db.prepare("SELECT p.*, f.name AS family_member_name FROM meal_plans p LEFT JOIN family_members f ON f.id=p.family_member_id AND f.user_id=p.user_id WHERE p.user_id=? ORDER BY p.created_at DESC, p.id DESC").all(req.user.id);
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

export function listPersonalizedSwaps(req, res) {
  const { owner } = getPersonalization(req.user.id);
  const meals = db.prepare("SELECT nutrition_details FROM meal_history WHERE user_id=? ORDER BY eaten_at DESC, id DESC").all(req.user.id);
  const records = meals.flatMap(row => jsonArray(row.nutrition_details)).map(item => {
    const grams = Number(item.grams);
    if (!(grams > 0) || !item.nutrition) return null;
    const per100 = Object.fromEntries(["calories", "protein", "carbs", "fats", "fibre", "sugar"].map(key => {
      const value = item.nutrition[key];
      return [key, Number.isFinite(Number(value)) ? Math.round(Number(value) / grams * 1000) / 10 : null];
    }));
    return { foodName: item.foodName, fdcId: item.fdcId, dataType: item.dataType, nutrition: per100 };
  }).filter(item => item && Object.values(item.nutrition).some(value => value !== null));
  const unique = [...new Map(records.map(item => [`${item.fdcId}:${item.foodName.toLowerCase()}`, item])).values()];
  const goal = owner.healthGoal.toLowerCase();
  const rows = [];
  for (const current of unique) {
    for (const alternative of unique) {
      if (current === alternative || current.foodName.toLowerCase() === alternative.foodName.toLowerCase()) continue;
      if (findFoodWarnings([alternative.foodName], owner).length) continue;
      const hasComparable = ["calories", "protein", "carbs", "fats"].every(key => Number.isFinite(current.nutrition[key]) && Number.isFinite(alternative.nutrition[key]));
      if (!hasComparable) continue;
      let reason = "";
      if (/weight loss|reduce weight|manage weight/.test(goal) && alternative.nutrition.calories < current.nutrition.calories * 0.9) reason = "At least 10% fewer calories per 100 g in the selected USDA records.";
      else if (/muscle|strength|higher protein/.test(goal) && alternative.nutrition.protein > current.nutrition.protein * 1.15) reason = "At least 15% more protein per 100 g in the selected USDA records.";
      if (!reason) continue;
      rows.push({ current, alternative, reason, basis: "Per 100 g, calculated from your saved USDA-selected meal records." });
    }
  }
  res.json({ success: true, swaps: rows.slice(0, 30), sourceRecordCount: unique.length });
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
  const setting = db.prepare("SELECT assistant_nickname, assistant_nickname_skipped, assistant_avatar, assistant_theme FROM user_settings WHERE user_id=?").get(req.user.id);
  res.json({ success: true, assistant: { nickname: setting?.assistant_nickname || "", skipped: Boolean(setting?.assistant_nickname_skipped), avatar: setting?.assistant_avatar || "leaf", theme: setting?.assistant_theme || "sage" } });
}

export function saveAssistantProfile(req, res) {
  const nickname = req.body?.nickname;
  const skipped = req.body?.skipped;
  const avatar = req.body?.avatar ?? db.prepare("SELECT assistant_avatar FROM user_settings WHERE user_id=?").get(req.user.id)?.assistant_avatar ?? "leaf";
  const theme = req.body?.theme ?? db.prepare("SELECT assistant_theme FROM user_settings WHERE user_id=?").get(req.user.id)?.assistant_theme ?? "sage";
  if (typeof skipped !== "boolean" || (!skipped && (typeof nickname !== "string" || nickname.trim().length < 1 || nickname.trim().length > 40)) || !["leaf", "bowl", "spark"].includes(avatar) || !["sage", "sand", "night"].includes(theme)) {
    return res.status(400).json({ success: false, message: "Enter a nickname up to 40 characters or skip this step." });
  }
  const value = skipped ? null : nickname.trim();
  db.prepare("INSERT INTO user_settings (user_id, assistant_nickname, assistant_nickname_skipped, assistant_avatar, assistant_theme) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET assistant_nickname=excluded.assistant_nickname, assistant_nickname_skipped=excluded.assistant_nickname_skipped, assistant_avatar=excluded.assistant_avatar, assistant_theme=excluded.assistant_theme, updated_at=CURRENT_TIMESTAMP").run(req.user.id, value, skipped ? 1 : 0, avatar, theme);
  res.json({ success: true, assistant: { nickname: value || "", skipped, avatar, theme } });
}
