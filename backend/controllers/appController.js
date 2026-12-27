import db from "../database/db.js";
import {
  normalizeIngredient,
  recommendMeals,
  diagnoseMealRecommendations,
  explainUnavailableMeal,
  findFoodWarnings,
  analyzeNutrition,
  getAnalyzableFoods,
  suggestAlternatives,
} from "../algorithms/recommendation.js";
import { analyzeFoodImage, VisionAnalysisError } from "../services/foodImageAnalysis.js";
import { estimatePlannerRecipeNutrition, NutritionDataError } from "../services/foodDataCentral.js";
import { CURRENT_PLANNER_NUTRITION_VERSION, preserveNutritionAfterRefreshFailure, shouldRefreshSavedPlanNutrition } from "../services/plannerNutritionRecovery.js";
import { buildPlannedConsumptionEntries, refreshMissingPlannedConsumptionNutrition } from "../services/mealPlanConsumption.js";
import { isAssistantAIConfigured, requestAssistantReply } from "../services/assistantAI.js";
import { getPersonalization, sharedEligibility, conditionRestrictions } from "../services/personalization.js";
import { createHash, randomUUID } from "node:crypto";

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
  return Number.isFinite(monthly) && monthly > 0 ? Math.max(1, monthly / 120) : 100;
}

function hideUnverifiedRecipeNutrition(meals) {
  return meals.map(meal => ({
    ...meal,
    nutrition: { calories: null, protein: null, carbs: null, fats: null, fibre: null },
    nutritionStatus: "unavailable until USDA food records are selected",
  }));
}

function fitsCookingFacilities(meal, facilities = []) {
  const settings = facilities.map(value => String(value).trim().toLowerCase()).filter(Boolean);
  if (!settings.length) return true;
  const limits = settings.join(", ");
  const explicitlyNoStove = /\b(no stove|no hob|no cooktop|no kitchen|no cooking|microwave only|kettle only|no cooking equipment|ready[- ]to[- ]eat only)\b/.test(limits);
  const listsOnlySmallAppliances = settings.every(value => /\b(microwave|kettle|toaster|rice cooker|refrigerator|fridge|blender)\b/.test(value)) && !settings.some(value => /\b(stove|hob|cooktop|range|full kitchen)\b/.test(value));
  if (!explicitlyNoStove && !listsOnlySmallAppliances) return true;
  return meal.preparationMode === "no-cook" || meal.preparationMode === "microwave" || meal.preparationMode === "kettle";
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
  const { mealType, budget, availableIngredients = [], availableIngredientsOnly = false, dietaryType, includeFamily = false } = req.body;
  if (!Array.isArray(availableIngredients) || !availableIngredients.every(item => typeof item === "string")) {
    return res.status(400).json({ success: false, message: "Available ingredients must be a list of names." });
  }
  if (typeof availableIngredientsOnly !== "boolean") return res.status(400).json({ success: false, message: "The use-only-available-ingredients setting must be a boolean." });
  if (budget !== undefined && (!Number.isFinite(Number(budget)) || Number(budget) < 1)) {
    return res.status(400).json({ success: false, message: "Enter a valid meal budget." });
  }
  const { owner, family } = getPersonalization(req.user.id);
  const ownerRestrictions = [...owner.restrictions, ...conditionRestrictions(owner.healthConditions)];
  const ownerRecommendationOptions = {
    mealType,
    budget: budget ?? profileMealBudget(owner.budget),
    availableIngredients,
    availableIngredientsOnly,
    allergies: owner.allergies,
    dietaryType: dietaryType || owner.dietaryType,
    restrictions: ownerRestrictions,
    healthGoal: owner.healthGoal,
    livingArrangement: owner.livingArrangement,
  };
  const ownerCandidates = recommendMeals(ownerRecommendationOptions);
  const ownerMeals = ownerCandidates.filter(meal => fitsCookingFacilities(meal, owner.cookingFacilities));
  const ownerDiagnostics = diagnoseMealRecommendations(ownerRecommendationOptions, meal => fitsCookingFacilities(meal, owner.cookingFacilities));
  const ownerUnavailableReason = ownerMeals.length ? null : explainUnavailableMeal(ownerDiagnostics);
  // Family Meals explicitly requests separately screened member results. Use
  // the saved member rows even when an older profile has inconsistent
  // living_mode/living_arrangement fields; the authenticated account remains
  // the scope for every member returned here.
  const useFamily = includeFamily === true && family.length > 0;
  if (!useFamily) return res.json({ success: true, meals: hideUnverifiedRecipeNutrition(ownerMeals), unavailableReason: ownerUnavailableReason, diagnostics: ownerDiagnostics, familyRecommendations: [], sharedMeals: [], healthConditionCaution: owner.healthConditions.length ? "Health conditions are considered only for explicit ingredient-avoidance terms such as gluten sensitivity or lactose intolerance. Other conditions are not clinically assessed; follow your clinician's advice." : null });

  const familyRecommendations = family.map(member => {
    const memberOptions = {
      mealType,
      budget: budget ?? profileMealBudget(owner.budget),
      availableIngredients,
      availableIngredientsOnly,
      allergies: member.allergies,
      dietaryType: member.dietaryType,
      restrictions: [...member.restrictions, ...conditionRestrictions(member.healthConditions)],
      healthGoal: member.healthGoal,
      livingArrangement: owner.livingArrangement,
    };
    const memberCandidates = recommendMeals(memberOptions);
    const meals = memberCandidates.filter(meal => fitsCookingFacilities(meal, owner.cookingFacilities));
    const diagnostics = diagnoseMealRecommendations(memberOptions, meal => fitsCookingFacilities(meal, owner.cookingFacilities));
    return {
      memberId: member.id,
      memberName: member.name,
      reason: `Screened for ${[member.dietaryType, ...member.allergies.map(item => `${item} allergy`), ...member.restrictions, ...member.healthConditions].filter(Boolean).join(", ") || "this member's saved profile"}.`,
      unavailableReason: meals.length ? null : explainUnavailableMeal(diagnostics),
      diagnostics,
      meals: hideUnverifiedRecipeNutrition(meals),
    };
  });
  const activeOwner = { ...owner, dietaryType: dietaryType || owner.dietaryType };
  const shared = sharedEligibility(activeOwner, family);
  const sharedDietSupported = [activeOwner, ...family].every(person => ["vegan", "vegetarian", "eggetarian", "non-vegetarian", "jain", "no specific preference"].includes(String(person.dietaryType || "").trim().toLowerCase()));
  const sharedOptions = {
    mealType,
    budget: budget ?? profileMealBudget(owner.budget),
    availableIngredients,
    availableIngredientsOnly,
    allergies: shared.allergies,
    dietaryType: "No specific preference",
    restrictions: [...shared.restrictions, ...[activeOwner, ...family].flatMap(person => conditionRestrictions(person.healthConditions))],
    healthGoal: shared.healthGoal,
    livingArrangement: shared.livingArrangement,
  };
  const sharedCandidates = sharedDietSupported ? recommendMeals(sharedOptions).filter(meal => [activeOwner, ...family].every(person => !findFoodWarnings(meal.ingredients, {
    dietaryType: person.dietaryType,
    allergies: person.allergies,
      restrictions: [...person.restrictions, ...conditionRestrictions(person.healthConditions)],
  }).length) && fitsCookingFacilities(meal, owner.cookingFacilities)) : [];
  const sharedMeals = sharedCandidates;
  const sharedDiagnostics = diagnoseMealRecommendations(sharedOptions, meal => sharedDietSupported && [activeOwner, ...family].every(person => !findFoodWarnings(meal.ingredients, {
    dietaryType: person.dietaryType,
    allergies: person.allergies,
    restrictions: [...person.restrictions, ...conditionRestrictions(person.healthConditions)],
  }).length) && fitsCookingFacilities(meal, owner.cookingFacilities));
  const sharedUnavailableReason = sharedMeals.length ? null : !sharedDietSupported
    ? "The saved family dietary preferences do not support one shared-diet category."
    : explainUnavailableMeal(sharedDiagnostics);
  const healthConditionCaution = [...owner.healthConditions, ...family.flatMap(person => person.healthConditions)].length
    ? "Health conditions are considered only for explicit ingredient-avoidance terms such as gluten sensitivity or lactose intolerance. Other conditions are not clinically assessed; follow your clinician's advice."
    : null;
  return res.json({ success: true, meals: hideUnverifiedRecipeNutrition(ownerMeals), unavailableReason: ownerUnavailableReason, diagnostics: ownerDiagnostics, familyRecommendations, sharedMeals: hideUnverifiedRecipeNutrition(sharedMeals), sharedMealExplanation: sharedMeals.length ? null : sharedUnavailableReason, sharedUnavailableReason, sharedDiagnostics, healthConditionCaution });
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
  if (planDate) {
    const normalizedMealType = mealType || "snacks";
    if (typeof planDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(planDate) || Number.isNaN(new Date(`${planDate}T00:00:00Z`).getTime()) || new Date(`${planDate}T00:00:00Z`).toISOString().slice(0, 10) !== planDate || !["breakfast", "lunch", "snacks", "dinner"].includes(normalizedMealType)) {
      return res.status(400).json({ success: false, message: "Choose a valid date and meal slot." });
    }
    const occupied = overlappingPlansForSlot(req.user.id, planDate, normalizedMealType).some(existing => planAssignments(existing).includes("owner"));
    if (occupied) return res.status(409).json({ success: false, message: "A meal already exists for this person and daily slot. Use the existing plan's replacement action." });
  }
  const result = db.prepare("INSERT INTO meal_plans (user_id,name,meal_type,plan_date,budget,ingredients,nutrition,estimated_cost,prep_time) VALUES (?,?,?,?,?,?,?,?,?)").run(req.user.id, name.trim(), mealType || "snacks", planDate || null, budget || null, JSON.stringify(ingredients), JSON.stringify({}), estimatedCost || null, prepTime || null);
  res.status(201).json({ success: true, meal: { id: Number(result.lastInsertRowid) }, message: "Meal plan saved." });
}

function planAssignments(meal) {
  const targetScope = meal.targetScope || meal.target_scope || "owner";
  if (targetScope === "member") {
    const id = Number(meal.familyMemberId ?? meal.family_member_id);
    return Number.isInteger(id) ? [`member:${id}`] : [];
  }
  if (targetScope === "shared") {
    const memberIds = jsonArray(meal.assignedFamilyMemberIds ?? meal.assigned_family_member_ids).map(Number).filter(Number.isInteger);
    return ["owner", ...[...new Set(memberIds)].sort((first, second) => first - second).map(id => `member:${id}`)];
  }
  return ["owner"];
}

function planAssignmentSignature(meal) {
  return planAssignments(meal).sort().join("|");
}

function overlappingPlansForSlot(userId, planDate, mealType) {
  return db.prepare("SELECT * FROM meal_plans WHERE user_id=? AND plan_date=? AND lower(meal_type)=lower(?)").all(userId, planDate, mealType);
}

function hasConsumedAssignmentOverlap(userId, existing, incoming) {
  const incomingAssignments = new Set(planAssignments(incoming));
  if (!planAssignments(existing).some(assignment => incomingAssignments.has(assignment))) return false;
  const rows = db.prepare("SELECT family_member_id FROM meal_history WHERE user_id=? AND planned_meal_id=?").all(userId, existing.id);
  return rows.some(row => incomingAssignments.has(row.family_member_id === null ? "owner" : `member:${Number(row.family_member_id)}`));
}

export async function saveMealPlanBatch(req, res) {
  const { durationDays, days, requestKey } = req.body || {};
  if (typeof requestKey !== "string" || requestKey.length < 10 || requestKey.length > 80) {
    return res.status(400).json({ success: false, message: "A valid plan request key is required to prevent duplicate plans." });
  }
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
      (meal.ingredientQuantities === undefined || (meal.ingredientQuantities && typeof meal.ingredientQuantities === "object" && !Array.isArray(meal.ingredientQuantities) && Object.entries(meal.ingredientQuantities).every(([name, grams]) => typeof name === "string" && Number.isFinite(grams) && grams > 0 && grams <= 100000))) &&
      (meal.estimatedCost === undefined || meal.estimatedCost === null || (typeof meal.estimatedCost === "number" && Number.isFinite(meal.estimatedCost) && meal.estimatedCost >= 0)) &&
      ["owner", "shared", "member", undefined].includes(meal.targetScope) &&
      (meal.targetScope !== "member" || (Number.isInteger(meal.familyMemberId) && ownedFamilyMemberIds.has(meal.familyMemberId))) &&
      (meal.targetScope !== "shared" || Array.isArray(meal.assignedFamilyMemberIds)) &&
      (meal.assignedFamilyMemberIds === undefined || (Array.isArray(meal.assignedFamilyMemberIds) && (meal.targetScope === "shared" || meal.assignedFamilyMemberIds.length === 0) && new Set(meal.assignedFamilyMemberIds).size === meal.assignedFamilyMemberIds.length && meal.assignedFamilyMemberIds.every(id => Number.isInteger(id) && ownedFamilyMemberIds.has(id)))) &&
      (meal.servingCount === undefined || (Number.isInteger(meal.servingCount) && meal.servingCount >= Math.max(1, (meal.assignedFamilyMemberIds || []).length + (meal.targetScope === "shared" ? 1 : 0)) && meal.servingCount <= 21)) &&
      (meal.targetScope === "member" || meal.familyMemberId === undefined || meal.familyMemberId === null));
  });
  if (!valid) return res.status(400).json({ success: false, message: "Each plan day needs a valid date and meal entries." });
  const duplicateSlot = days.some(day => {
    const seen = new Set();
    for (const meal of day.meals) {
      const mealType = String(meal.mealType).toLowerCase();
      for (const assignment of planAssignments(meal)) {
        const key = `${mealType}|${assignment}`;
        if (seen.has(key)) return true;
        seen.add(key);
      }
    }
    return false;
  });
  if (duplicateSlot) return res.status(400).json({ success: false, message: "Each person can have only one planned meal in each daily meal slot." });
  const requestHash = createHash("sha256").update(JSON.stringify({ durationDays, days })).digest("hex");
  const existingRequest = db.prepare("SELECT plan_group_id,request_hash FROM meal_plan_requests WHERE user_id=? AND request_key=?").get(req.user.id, requestKey);
  if (existingRequest) {
    if (existingRequest.request_hash !== requestHash) return res.status(409).json({ success: false, message: "This plan request key was already used for different plan contents. Start a new plan request." });
    return res.json({ success: true, plan: { id: existingRequest.plan_group_id, reused: true, durationDays, days: days.length }, message: "This plan request was already saved." });
  }
  const consumedOverlap = days.some(day => day.meals.some(meal => overlappingPlansForSlot(req.user.id, day.planDate, meal.mealType).some(existing => hasConsumedAssignmentOverlap(req.user.id, existing, meal))));
  if (consumedOverlap) return res.status(409).json({ success: false, message: "A meal in this date and slot already has a saved consumption record. Undo that consumption before replacing the plan." });
  // Nutrition is calculated from USDA ingredient records using the saved recipe
  // quantities. Provider/configuration failures leave nutrition unavailable and
  // never prevent a valid meal plan from being saved.
  const verifiedNutrition = new Map();
  const uniqueRecipes = new Map();
  for (const day of days) {
    for (const meal of day.meals) {
      if (meal.available === false || !Object.keys(meal.ingredientQuantities || {}).length) continue;
      const signature = JSON.stringify(Object.entries(meal.ingredientQuantities).sort(([a], [b]) => a.localeCompare(b)));
      if (!uniqueRecipes.has(signature)) uniqueRecipes.set(signature, meal.ingredientQuantities);
    }
  }
  const nutritionJobs = [...uniqueRecipes.entries()];
  let nutritionCursor = 0;
  const nutritionWorkers = Array.from({ length: Math.min(3, nutritionJobs.length) }, async () => {
    while (nutritionCursor < nutritionJobs.length) {
      const index = nutritionCursor++;
      const [signature, quantities] = nutritionJobs[index];
      try {
        verifiedNutrition.set(signature, { ...await estimatePlannerRecipeNutrition(quantities), nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION, nutritionCheckedAt: new Date().toISOString() });
      } catch (error) {
        if (!(error instanceof NutritionDataError)) console.warn("Planner nutrition lookup did not complete", { errorType: error?.name || "Error" });
        verifiedNutrition.set(signature, {
          nutrition: { calories: null, protein: null, carbs: null, fats: null, fibre: null, sugar: null },
          nutritionStatus: "unavailable",
          nutritionSource: null,
          nutritionRecords: [],
          unmatchedIngredients: [],
          nutritionMessage: error instanceof NutritionDataError ? error.message : "USDA nutrition lookup could not be completed. Try again later.",
          nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION,
          nutritionCheckedAt: new Date().toISOString(),
        });
      }
    }
  });
  await Promise.all(nutritionWorkers);
  const groupId = randomUUID();
  const insertDay = db.prepare("INSERT INTO meal_plan_days (user_id,plan_group_id,plan_date) VALUES (?,?,?)");
  const insertMeal = db.prepare("INSERT INTO meal_plans (user_id,name,meal_type,plan_date,budget,ingredients,ingredient_quantities,serving_count,assigned_family_member_ids,nutrition,estimated_cost,prep_time,plan_group_id,status,target_scope,family_member_id,description,instructions,unavailable_reason) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
  const insertRequest = db.prepare("INSERT INTO meal_plan_requests (user_id,request_key,request_hash,plan_group_id) VALUES (?,?,?,?)");
  const overlapping = db.prepare("SELECT * FROM meal_plans WHERE user_id=? AND plan_date=? AND lower(meal_type)=lower(?)");
  const removeMeal = db.prepare("DELETE FROM meal_plans WHERE id=? AND user_id=?");
  const removeEmptyDay = db.prepare("DELETE FROM meal_plan_days WHERE user_id=? AND plan_group_id=? AND plan_date=? AND NOT EXISTS (SELECT 1 FROM meal_plans WHERE user_id=? AND plan_group_id=? AND plan_date=?)");
  const removeEmptyGroup = db.prepare("DELETE FROM meal_plan_requests WHERE user_id=? AND plan_group_id=? AND NOT EXISTS (SELECT 1 FROM meal_plans WHERE user_id=? AND plan_group_id=?)");
  const create = db.transaction(() => {
    insertRequest.run(req.user.id, requestKey, requestHash, groupId);
    for (const day of days) {
      insertDay.run(req.user.id, groupId, day.planDate);
      for (const meal of day.meals) {
        const assignment = planAssignmentSignature(meal);
        for (const existing of overlapping.all(req.user.id, day.planDate, meal.mealType)) {
          if (planAssignmentSignature(existing) !== assignment) continue;
          const hasConsumption = db.prepare("SELECT 1 FROM meal_history WHERE user_id=? AND planned_meal_id=? LIMIT 1").get(req.user.id, existing.id);
          if (hasConsumption) continue;
          removeMeal.run(existing.id, req.user.id);
          removeEmptyDay.run(req.user.id, existing.plan_group_id, existing.plan_date, req.user.id, existing.plan_group_id, existing.plan_date);
          removeEmptyGroup.run(req.user.id, existing.plan_group_id, req.user.id, existing.plan_group_id);
        }
        const signature = JSON.stringify(Object.entries(meal.ingredientQuantities || {}).sort(([a], [b]) => a.localeCompare(b)));
        const nutrition = meal.available === false ? {} : verifiedNutrition.get(signature) || {};
        const servingCount = meal.servingCount ?? (meal.targetScope === "shared" ? (meal.assignedFamilyMemberIds?.length || 0) + 1 : 1);
        insertMeal.run(req.user.id, meal.name.trim(), meal.mealType, day.planDate, meal.budget ?? null, JSON.stringify(meal.ingredients || []), JSON.stringify(meal.ingredientQuantities || {}), servingCount, JSON.stringify(meal.assignedFamilyMemberIds || []), JSON.stringify(nutrition), meal.estimatedCost ?? null, meal.prepTime ?? null, groupId, meal.available === false ? "needs_replacement" : "planned", meal.targetScope || "owner", meal.familyMemberId ?? null, typeof meal.description === "string" ? meal.description : "", JSON.stringify(Array.isArray(meal.instructions) ? meal.instructions : []), typeof meal.unavailableReason === "string" ? meal.unavailableReason : "");
      }
    }
  });
  create();
  res.status(201).json({ success: true, plan: { id: groupId, durationDays, days: days.length }, message: "Multi-day plan saved." });
}

function recordPlannedMealConsumption(meal, userId, { onlyFamilyMemberId, updatePlanStatus = true } = {}) {
  const insert = db.prepare(`INSERT OR IGNORE INTO meal_history
    (user_id,meal_name,meal_type,portion,calories,protein,carbs,fats,sugar,fibre,nutrition_status,nutrition_details,planned_meal_id,family_member_id,consumed_ingredients,ingredient_quantities,estimated_cost)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const consumedMealIds = [];
  const entries = buildPlannedConsumptionEntries(meal).filter(entry => onlyFamilyMemberId === undefined || Number(entry.familyMemberId) === Number(onlyFamilyMemberId));
  for (const entry of entries) {
    const result = insert.run(
      userId, meal.name, meal.meal_type, entry.portion,
      entry.nutrition.calories, entry.nutrition.protein, entry.nutrition.carbs,
      entry.nutrition.fats, entry.nutrition.sugar, entry.nutrition.fibre,
      entry.nutritionStatus, JSON.stringify(entry.nutritionDetails), meal.id, entry.familyMemberId,
      JSON.stringify(entry.consumedIngredients), JSON.stringify(entry.ingredientQuantities), entry.estimatedCost,
    );
    if (result.changes) consumedMealIds.push(Number(result.lastInsertRowid));
    else {
      const existing = db.prepare("SELECT id FROM meal_history WHERE user_id=? AND planned_meal_id=? AND IFNULL(family_member_id,0)=IFNULL(?,0)").get(userId, meal.id, entry.familyMemberId);
      if (existing) consumedMealIds.push(existing.id);
    }
  }
  if (updatePlanStatus) db.prepare("UPDATE meal_plans SET completed_at=COALESCE(completed_at,CURRENT_TIMESTAMP), status='completed' WHERE id=? AND user_id=?").run(meal.id, userId);
  return consumedMealIds;
}

export function completeMealPlanMeal(req, res) {
  const meal = db.prepare("SELECT * FROM meal_plans WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
  if (!meal) return res.status(404).json({ success: false, message: "Planned meal not found." });
  if (meal.status === "needs_replacement") return res.status(409).json({ success: false, message: meal.unavailable_reason || "Replace this unavailable meal before recording consumption." });
  const consumedMealIds = db.transaction(() => recordPlannedMealConsumption(meal, req.user.id))();
  res.json({ success: true, consumedMealId: consumedMealIds[0] ?? null, consumedMealIds, message: "Meal marked as consumed and added to meal history." });
}

export function completeFamilyMemberMeal(req, res) {
  const familyMemberId = Number(req.params.familyMemberId);
  if (!Number.isInteger(familyMemberId) || familyMemberId < 1) return res.status(400).json({ success: false, message: "Choose a valid family member." });
  const meal = db.prepare("SELECT * FROM meal_plans WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
  if (!meal) return res.status(404).json({ success: false, message: "Planned meal not found." });
  const assignedIds = jsonArray(meal.assigned_family_member_ids).map(Number);
  const assigned = meal.target_scope === "member"
    ? Number(meal.family_member_id) === familyMemberId
    : meal.target_scope === "shared" && assignedIds.includes(familyMemberId);
  const memberOwned = db.prepare("SELECT 1 FROM family_members WHERE id=? AND user_id=?").get(familyMemberId, req.user.id);
  if (!assigned || !memberOwned) return res.status(404).json({ success: false, message: "This meal is not assigned to that family member." });
  if (meal.status === "needs_replacement") return res.status(409).json({ success: false, message: meal.unavailable_reason || "Replace this unavailable meal before recording consumption." });
  const completed = db.transaction(() => {
    const consumedMealIds = recordPlannedMealConsumption(meal, req.user.id, { onlyFamilyMemberId: familyMemberId, updatePlanStatus: false });
    const recipients = meal.target_scope === "shared" ? [null, ...assignedIds] : [familyMemberId];
    const completedRecipients = recipients.filter(memberId => Boolean(db.prepare("SELECT 1 FROM meal_history WHERE user_id=? AND planned_meal_id=? AND IFNULL(family_member_id,0)=IFNULL(?,0)").get(req.user.id, meal.id, memberId))).length;
    const fullyCompleted = completedRecipients >= recipients.length;
    db.prepare("UPDATE meal_plans SET completed_at=CASE WHEN ? THEN COALESCE(completed_at,CURRENT_TIMESTAMP) ELSE NULL END,status=? WHERE id=? AND user_id=?").run(fullyCompleted ? 1 : 0, fullyCompleted ? "completed" : "partially_completed", meal.id, req.user.id);
    return { consumedMealIds, fullyCompleted };
  })();
  res.json({ success: true, consumedMealId: completed.consumedMealIds[0] ?? null, consumedMealIds: completed.consumedMealIds, completed: completed.fullyCompleted, message: "This family member's meal was recorded as consumed." });
}

async function calculateReplacementNutrition(quantities) {
  try {
    return { ...await estimatePlannerRecipeNutrition(quantities), nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION, nutritionCheckedAt: new Date().toISOString() };
  } catch (error) {
    if (!(error instanceof NutritionDataError)) console.warn("Replacement meal nutrition lookup did not complete", { errorType: error?.name || "Error" });
    return {
      nutrition: { calories: null, protein: null, carbs: null, fats: null, fibre: null, sugar: null },
      nutritionStatus: "unavailable",
      nutritionSource: null,
      nutritionRecords: [],
      unmatchedIngredients: Object.keys(quantities || {}),
      unavailableNutrients: ["calories", "protein", "carbs", "fats", "fibre", "sugar"],
      nutritionMessage: error instanceof NutritionDataError ? error.message : "USDA nutrition lookup could not be completed. Try again later.",
      nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION,
      nutritionCheckedAt: new Date().toISOString(),
    };
  }
}

export function removeFamilyMemberMealAssignment(req, res) {
  const familyMemberId = Number(req.params.familyMemberId);
  if (!Number.isInteger(familyMemberId) || familyMemberId < 1) return res.status(400).json({ success: false, message: "Choose a valid family member." });
  const result = db.transaction(() => {
    const meal = db.prepare("SELECT * FROM meal_plans WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
    if (!meal) return "missing";
    if (meal.target_scope !== "shared") return "not_shared";
    const assignedIds = jsonArray(meal.assigned_family_member_ids).map(Number);
    if (!assignedIds.includes(familyMemberId) || !db.prepare("SELECT 1 FROM family_members WHERE id=? AND user_id=?").get(familyMemberId, req.user.id)) return "not_assigned";
    if (db.prepare("SELECT 1 FROM meal_history WHERE user_id=? AND planned_meal_id=? AND family_member_id=? LIMIT 1").get(req.user.id, meal.id, familyMemberId)) return "consumed";
    db.prepare("UPDATE meal_plans SET assigned_family_member_ids=? WHERE id=? AND user_id=?").run(JSON.stringify(assignedIds.filter(id => id !== familyMemberId)), meal.id, req.user.id);
    return "removed";
  })();
  if (result === "missing") return res.status(404).json({ success: false, message: "Planned meal not found." });
  if (result === "not_shared" || result === "not_assigned") return res.status(404).json({ success: false, message: "This meal is not assigned to that family member." });
  if (result === "consumed") return res.status(409).json({ success: false, message: "Undo this family member's consumption before removing the meal from their plan." });
  res.json({ success: true, message: "Meal removed from this family member's plan." });
}

export async function replaceFamilyMemberMeal(req, res) {
  const familyMemberId = Number(req.params.familyMemberId);
  const meal = req.body || {};
  const current = db.prepare("SELECT * FROM meal_plans WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
  const member = db.prepare("SELECT * FROM family_members WHERE id=? AND user_id=?").get(familyMemberId, req.user.id);
  if (!current || !member) return res.status(404).json({ success: false, message: "Planned meal or family member not found." });
  const assignedIds = jsonArray(current.assigned_family_member_ids).map(Number);
  if (current.target_scope !== "shared" || !assignedIds.includes(familyMemberId)) return res.status(409).json({ success: false, message: "This meal is not an assigned shared meal for that family member." });
  if (db.prepare("SELECT 1 FROM meal_history WHERE user_id=? AND planned_meal_id=? AND family_member_id=? LIMIT 1").get(req.user.id, current.id, familyMemberId)) return res.status(409).json({ success: false, message: "Undo this family member's consumption before replacing the meal." });
  if (typeof meal.name !== "string" || !meal.name.trim() || !Array.isArray(meal.ingredients) || !meal.ingredients.length || !meal.ingredients.every(item => typeof item === "string" && item.trim())) return res.status(400).json({ success: false, message: "Choose a replacement with a name and listed ingredients." });
  if (meal.mealType !== current.meal_type) return res.status(400).json({ success: false, message: "Replacement must use the existing meal slot." });
  const { owner } = getPersonalization(req.user.id);
  const conditions = conditionRestrictions(jsonArray(member.health_conditions));
  const conflicts = findFoodWarnings(meal.ingredients, { dietaryType: member.dietary_type, allergies: jsonArray(member.allergies), restrictions: [...jsonArray(member.restrictions), ...conditions] });
  if (conflicts.length) return res.status(422).json({ success: false, message: "This replacement conflicts with the family member's saved dietary restriction or allergy." });
  if (!fitsCookingFacilities({ preparationMode: meal.preparationMode || "stove" }, owner.cookingFacilities)) return res.status(422).json({ success: false, message: "This replacement requires cooking facilities that are not available in the saved profile." });
  const quantities = meal.ingredientQuantities && typeof meal.ingredientQuantities === "object" && !Array.isArray(meal.ingredientQuantities) ? meal.ingredientQuantities : {};
  const nutrition = await calculateReplacementNutrition(quantities);
  const cost = meal.estimatedCost === null || meal.estimatedCost === undefined ? null : Number(meal.estimatedCost);
  if (cost !== null && (!Number.isFinite(cost) || cost < 0)) return res.status(400).json({ success: false, message: "Replacement price must be a non-negative number." });
  const created = db.transaction(() => {
    db.prepare("UPDATE meal_plans SET assigned_family_member_ids=? WHERE id=? AND user_id=?").run(JSON.stringify(assignedIds.filter(id => id !== familyMemberId)), current.id, req.user.id);
    return db.prepare(`INSERT INTO meal_plans (user_id,name,meal_type,plan_date,budget,ingredients,ingredient_quantities,serving_count,assigned_family_member_ids,nutrition,estimated_cost,prep_time,plan_group_id,status,target_scope,family_member_id,description,instructions,unavailable_reason)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(req.user.id, meal.name.trim(), current.meal_type, current.plan_date, current.budget, JSON.stringify(meal.ingredients), JSON.stringify(quantities), 1, "[]", JSON.stringify(nutrition), cost, Number.isInteger(meal.prepTime) ? meal.prepTime : null, current.plan_group_id, "planned", "member", familyMemberId, typeof meal.description === "string" ? meal.description.trim() : "", JSON.stringify(Array.isArray(meal.instructions) ? meal.instructions : []), "");
  })();
  res.json({ success: true, mealPlanId: Number(created.lastInsertRowid), message: "Meal replaced for this family member." });
}

export async function replaceMealPlanMeal(req, res) {
  const meal = req.body || {};
  if (typeof meal.name !== "string" || !meal.name.trim()) return res.status(400).json({ success: false, message: "Enter a replacement meal name." });
  if (!Array.isArray(meal.ingredients) || meal.ingredients.length === 0 || !meal.ingredients.every(item => typeof item === "string" && item.trim())) return res.status(400).json({ success: false, message: "Choose a replacement with listed ingredients." });
  if (meal.mealType !== undefined && !["breakfast", "lunch", "snacks", "dinner"].includes(meal.mealType)) return res.status(400).json({ success: false, message: "Choose a valid meal slot for the replacement." });
  if (meal.ingredientQuantities !== undefined && (!meal.ingredientQuantities || typeof meal.ingredientQuantities !== "object" || Array.isArray(meal.ingredientQuantities) || Object.entries(meal.ingredientQuantities).some(([name, grams]) => !name.trim() || !Number.isFinite(grams) || grams <= 0 || grams > 100000))) {
    return res.status(400).json({ success: false, message: "Replacement ingredient quantities must be positive gram values." });
  }
  if (meal.ingredients !== undefined && (!Array.isArray(meal.ingredients) || !meal.ingredients.every(item => typeof item === "string" && item.trim()))) {
    return res.status(400).json({ success: false, message: "Replacement ingredients must be a list of names." });
  }
  const existing = db.prepare("SELECT * FROM meal_plans WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
  if (!existing) return res.status(404).json({ success: false, message: "Planned meal not found." });
  if (existing.completed_at || db.prepare("SELECT 1 FROM meal_history WHERE user_id=? AND planned_meal_id=? LIMIT 1").get(req.user.id, req.params.id)) return res.status(409).json({ success: false, message: "Undo this meal's consumption in Meal History before replacing its plan." });
  const ingredients = meal.ingredients || [];
  const { owner, family } = getPersonalization(req.user.id);
  const assignedIds = jsonArray(existing.assigned_family_member_ids).map(Number);
  const people = existing.target_scope === "shared"
    ? [owner, ...family.filter(member => assignedIds.includes(Number(member.id)))]
    : existing.target_scope === "member"
      ? family.filter(member => Number(member.id) === Number(existing.family_member_id))
      : [owner];
  if (!people.length) return res.status(409).json({ success: false, message: "This meal's family assignment is no longer available. Refresh the plan and try again." });
  const conflicts = people.flatMap(person => findFoodWarnings(ingredients, {
    dietaryType: person.dietaryType,
    allergies: person.allergies,
    restrictions: [...person.restrictions, ...conditionRestrictions(person.healthConditions)],
  }));
  if (conflicts.length) return res.status(422).json({ success: false, message: "This replacement conflicts with a saved dietary restriction or allergy. Choose another recommendation." });
  if (!fitsCookingFacilities({ preparationMode: meal.preparationMode || "stove" }, owner.cookingFacilities)) {
    return res.status(422).json({ success: false, message: "This replacement requires cooking facilities that are not available in the saved profile." });
  }
  if (meal.description !== undefined && (typeof meal.description !== "string" || meal.description.length > 500)) return res.status(400).json({ success: false, message: "Replacement description must be 500 characters or fewer." });
  if (meal.instructions !== undefined && (!Array.isArray(meal.instructions) || meal.instructions.length > 30 || !meal.instructions.every(item => typeof item === "string" && item.trim() && item.length <= 500))) return res.status(400).json({ success: false, message: "Replacement instructions must be a list of short text steps." });
  const description = typeof meal.description === "string" ? meal.description.trim() : "";
  const instructions = Array.isArray(meal.instructions) ? meal.instructions : [];
  const quantities = meal.ingredientQuantities || {};
  const nutrition = await calculateReplacementNutrition(quantities);
  if (meal.estimatedCost !== undefined && meal.estimatedCost !== null && (typeof meal.estimatedCost !== "number" || !Number.isFinite(meal.estimatedCost) || meal.estimatedCost < 0)) return res.status(400).json({ success: false, message: "Replacement price must be a non-negative number." });
  if (meal.preparationMode !== undefined && !["stove", "no-cook", "microwave", "kettle"].includes(meal.preparationMode)) return res.status(400).json({ success: false, message: "Choose a supported preparation method." });
  const estimatedCost = typeof meal.estimatedCost === "number" ? meal.estimatedCost : null;
  const result = db.prepare("UPDATE meal_plans SET name=?, meal_type=COALESCE(?,meal_type), ingredients=?, ingredient_quantities=?, nutrition=?, estimated_cost=?, prep_time=?, instructions=?, description=?, completed_at=NULL, status='planned' WHERE id=? AND user_id=?").run(meal.name.trim(), meal.mealType || null, JSON.stringify(ingredients), JSON.stringify(quantities), JSON.stringify(nutrition), estimatedCost, Number.isInteger(meal.prepTime) ? meal.prepTime : null, JSON.stringify(instructions), description, req.params.id, req.user.id);
  if (!result.changes) return res.status(404).json({ success: false, message: "Planned meal not found." });
  res.json({ success: true, message: "Planned meal replaced." });
}

export function completeMealPlanDay(req, res) {
  const day = db.prepare("SELECT * FROM meal_plan_days WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
  if (!day) return res.status(404).json({ success: false, message: "Planned day not found." });
  const meals = db.prepare("SELECT * FROM meal_plans WHERE user_id=? AND plan_group_id=? AND plan_date=? ORDER BY id").all(req.user.id, day.plan_group_id, day.plan_date);
  if (!meals.length) return res.status(409).json({ success: false, message: "This planned day has no meals to record." });
  const unavailable = meals.find(meal => meal.status === "needs_replacement");
  if (unavailable) return res.status(409).json({ success: false, message: unavailable.unavailable_reason || "Replace every unavailable meal before completing this day." });
  const consumeDay = db.transaction(() => {
    const consumedMealIds = meals.flatMap(meal => recordPlannedMealConsumption(meal, req.user.id));
    db.prepare("UPDATE meal_plan_days SET completed_at=COALESCE(completed_at,CURRENT_TIMESTAMP) WHERE id=? AND user_id=?").run(day.id, req.user.id);
    return consumedMealIds;
  });
  const consumedMealIds = consumeDay();
  res.json({ success: true, consumedMealIds, message: "Day completed and its planned meals were recorded as consumed." });
}

export function listMealPlanDays(req, res) {
  const days = db.prepare(`SELECT d.*,
    (SELECT COUNT(*) FROM meal_plans p WHERE p.user_id=d.user_id AND p.plan_group_id=d.plan_group_id AND p.plan_date=d.plan_date) AS meal_count,
    (SELECT COUNT(*) FROM meal_plans p WHERE p.user_id=d.user_id AND p.plan_group_id=d.plan_group_id AND p.plan_date=d.plan_date AND p.completed_at IS NOT NULL) AS completed_meals
    FROM meal_plan_days d WHERE d.user_id=? ORDER BY d.plan_date DESC, d.id DESC`).all(req.user.id);
  res.json({ success: true, days });
}

export async function listMealPlans(req, res) {
  const rows = db.prepare("SELECT p.*, f.name AS family_member_name FROM meal_plans p LEFT JOIN family_members f ON f.id=p.family_member_id AND f.user_id=p.user_id WHERE p.user_id=? ORDER BY p.created_at DESC, p.id DESC").all(req.user.id);
  for (const row of rows) {
    const quantities = jsonObject(row.ingredient_quantities);
    const stored = jsonObject(row.nutrition);
    if (row.status === "needs_replacement" || Object.keys(quantities).length || Number(stored.nutritionMethodVersion || 0) >= CURRENT_PLANNER_NUTRITION_VERSION) continue;
    const totals = stored.nutrition && typeof stored.nutrition === "object" && !Array.isArray(stored.nutrition)
      ? stored.nutrition
      : jsonObject(stored.nutrition || stored);
    if (!["calories", "protein", "carbs", "fats", "fibre", "sugar"].some(key => totals[key] === 0)) continue;
    const cleaned = {
      ...preserveNutritionAfterRefreshFailure(stored, "Saved ingredient gram quantities are missing, so legacy zero values cannot be verified."),
      nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION,
    };
    const serialized = JSON.stringify(cleaned);
    const saved = db.prepare("UPDATE meal_plans SET nutrition=? WHERE id=? AND user_id=? AND nutrition=?").run(serialized, row.id, req.user.id, row.nutrition);
    // Some legacy SQLite rows have a non-canonical text representation. The
    // row was read under this authenticated account, so fall back to an
    // account-scoped id update when the compare-and-set text match misses.
    if (!saved.changes) db.prepare("UPDATE meal_plans SET nutrition=? WHERE id=? AND user_id=?").run(serialized, row.id, req.user.id);
    row.nutrition = serialized;
  }
  // Older plans may have a persisted `unavailable` result from a temporary
  // USDA outage or before the key was configured. Revisit those without
  // replacing any verified or intentionally partial nutrition.
  const candidates = rows.filter(row => shouldRefreshSavedPlanNutrition(row)).slice(0, 24);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(3, candidates.length) }, async () => {
    while (cursor < candidates.length) {
      const row = candidates[cursor++];
      const expectedNutrition = row.nutrition;
      try {
        const result = { ...await estimatePlannerRecipeNutrition(jsonObject(row.ingredient_quantities)), nutritionMethodVersion: CURRENT_PLANNER_NUTRITION_VERSION, nutritionCheckedAt: new Date().toISOString() };
        // A missing FDC configuration or a provider outage can be represented
        // as an unavailable result instead of throwing. Treat that the same
        // as a failed refresh so legacy non-zero measured subtotals survive.
        const safeResult = result.nutritionStatus === "unavailable"
          ? preserveNutritionAfterRefreshFailure(expectedNutrition, result.nutritionMessage)
          : result;
        const serialized = JSON.stringify(safeResult);
        db.transaction(() => {
          const saved = db.prepare("UPDATE meal_plans SET nutrition=? WHERE id=? AND user_id=? AND nutrition=?").run(serialized, row.id, req.user.id, expectedNutrition);
          if (saved.changes) refreshMissingPlannedConsumptionNutrition(db, { ...row, nutrition: serialized }, req.user.id);
        })();
        row.nutrition = serialized;
      } catch (error) {
        if (!(error instanceof NutritionDataError)) console.warn("Saved planner nutrition refresh did not complete", { errorType: error?.name || "Error" });
        const unavailable = preserveNutritionAfterRefreshFailure(row.nutrition, error instanceof NutritionDataError ? error.message : "");
        const serialized = JSON.stringify(unavailable);
        db.transaction(() => {
          const saved = db.prepare("UPDATE meal_plans SET nutrition=? WHERE id=? AND user_id=? AND nutrition=?").run(serialized, row.id, req.user.id, expectedNutrition);
          if (saved.changes) refreshMissingPlannedConsumptionNutrition(db, { ...row, nutrition: serialized }, req.user.id);
        })();
        row.nutrition = serialized;
      }
    }
  }));
  res.json({ success: true, mealPlans: rows.map(row => ({ ...row, ingredients: jsonArray(row.ingredients), ingredientQuantities: jsonObject(row.ingredient_quantities), assignedFamilyMemberIds: jsonArray(row.assigned_family_member_ids), nutrition: jsonObject(row.nutrition), instructions: jsonArray(row.instructions) })) });
}

export function deleteMealPlan(req, res) {
  const remove = db.transaction(() => {
    const meal = db.prepare("SELECT id,plan_group_id,plan_date FROM meal_plans WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
    if (!meal) return "missing";
    if (db.prepare("SELECT 1 FROM meal_history WHERE user_id=? AND planned_meal_id=? LIMIT 1").get(req.user.id, meal.id)) return "consumed";
    db.prepare("DELETE FROM meal_plans WHERE id=? AND user_id=?").run(meal.id, req.user.id);
    const remaining = db.prepare("SELECT 1 FROM meal_plans WHERE user_id=? AND plan_group_id=? AND plan_date=? LIMIT 1").get(req.user.id, meal.plan_group_id, meal.plan_date);
    if (!remaining) db.prepare("DELETE FROM meal_plan_days WHERE user_id=? AND plan_group_id=? AND plan_date=?").run(req.user.id, meal.plan_group_id, meal.plan_date);
    const groupRemaining = db.prepare("SELECT 1 FROM meal_plans WHERE user_id=? AND plan_group_id=? LIMIT 1").get(req.user.id, meal.plan_group_id);
    if (!groupRemaining) db.prepare("DELETE FROM meal_plan_requests WHERE user_id=? AND plan_group_id=?").run(req.user.id, meal.plan_group_id);
    return "removed";
  });
  const result = remove();
  if (result === "missing") return res.status(404).json({ success: false, message: "Saved meal not found." });
  if (result === "consumed") return res.status(409).json({ success: false, message: "Undo this meal's consumption in Meal History before removing its plan." });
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
  const nutrientValues = [values.calories, values.protein, values.carbs, values.fats, values.sugar, values.fibre];
  const nutritionStatus = details.length === 0 ? "unknown"
    : nutrientValues.every(value => typeof value === "number" && Number.isFinite(value)) ? "verified"
      : nutrientValues.some(value => typeof value === "number" && Number.isFinite(value)) ? "incomplete" : "unavailable";
  db.prepare("INSERT INTO meal_history (user_id,meal_name,meal_type,portion,calories,protein,carbs,fats,sugar,fibre,nutrition_status,nutrition_details) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").run(req.user.id, mealName.trim(), typeof mealType === "string" ? mealType : "", typeof portion === "string" ? portion : "", values.calories, values.protein, values.carbs, values.fats, values.sugar, values.fibre, nutritionStatus, JSON.stringify(details));
  res.status(201).json({ success: true, message: "Meal added to history." });
}

export function listMealHistory(req, res) {
  const rows = db.prepare("SELECT h.*, f.name AS family_member_name FROM meal_history h LEFT JOIN family_members f ON f.id=h.family_member_id AND f.user_id=h.user_id WHERE h.user_id=? ORDER BY h.eaten_at DESC, h.id DESC").all(req.user.id);
  res.json({ success: true, history: rows.map(row => ({ ...row, nutritionStatus: row.nutrition_status || "unknown", nutritionDetails: jsonArray(row.nutrition_details), consumedIngredients: jsonArray(row.consumed_ingredients), ingredientQuantities: jsonObject(row.ingredient_quantities) })) });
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
  const remove = db.transaction(() => {
    const entry = db.prepare("SELECT planned_meal_id,family_member_id FROM meal_history WHERE id=? AND user_id=?").get(req.params.id, req.user.id);
    if (!entry) return null;
    db.prepare("DELETE FROM meal_history WHERE id=? AND user_id=?").run(req.params.id, req.user.id);
    if (entry.planned_meal_id !== null) {
      const meal = db.prepare("SELECT * FROM meal_plans WHERE id=? AND user_id=?").get(entry.planned_meal_id, req.user.id);
      if (meal) {
        const assignedIds = jsonArray(meal.assigned_family_member_ids).map(Number);
        const recipients = meal.target_scope === "shared" ? [null, ...assignedIds]
          : meal.target_scope === "member" ? [Number(meal.family_member_id)] : [null];
        const consumedRecipients = recipients.filter(memberId => Boolean(db.prepare("SELECT 1 FROM meal_history WHERE user_id=? AND planned_meal_id=? AND IFNULL(family_member_id,0)=IFNULL(?,0)").get(req.user.id, meal.id, memberId))).length;
        const fullyCompleted = recipients.length > 0 && consumedRecipients >= recipients.length;
        const status = fullyCompleted ? "completed" : consumedRecipients ? "partially_completed" : "planned";
        db.prepare("UPDATE meal_plans SET completed_at=CASE WHEN ? THEN COALESCE(completed_at,CURRENT_TIMESTAMP) ELSE NULL END,status=? WHERE id=? AND user_id=?").run(fullyCompleted ? 1 : 0, status, meal.id, req.user.id);
        if (!fullyCompleted && meal.plan_group_id && meal.plan_date) {
          db.prepare("UPDATE meal_plan_days SET completed_at=NULL WHERE user_id=? AND plan_group_id=? AND plan_date=?").run(req.user.id, meal.plan_group_id, meal.plan_date);
        }
      }
    }
    const remainsConsumed = entry.planned_meal_id !== null && Boolean(db.prepare("SELECT 1 FROM meal_history WHERE user_id=? AND planned_meal_id=? LIMIT 1").get(req.user.id, entry.planned_meal_id));
    return { plannedMealId: entry.planned_meal_id, fullyUndone: entry.planned_meal_id !== null && !remainsConsumed };
  });
  const result = remove();
  res.json({ success: true, undonePlanConsumption: Boolean(result?.fullyUndone), message: result?.plannedMealId !== null && result?.plannedMealId !== undefined ? result.fullyUndone ? "Consumption undone. The meal is available to mark as consumed again." : "This family member's consumption was removed." : "Meal history entry removed." });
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

function localAssistantReply({ rawMessage, profile, allergies, preferences }) {
  const message = rawMessage.toLowerCase();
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
  return reply;
}

export async function assistant(req, res) {
  const rawMessage = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!rawMessage || rawMessage.length > 2000) return res.status(400).json({ success: false, message: "Enter a message up to 2,000 characters." });
  const { owner, family } = getPersonalization(req.user.id);
  const preferences = db.prepare("SELECT preference FROM user_dietary_preferences WHERE user_id=?").all(req.user.id).map(row => row.preference);
  const setting = db.prepare("SELECT assistant_nickname FROM user_settings WHERE user_id=?").get(req.user.id);
  const lowerMessage = rawMessage.toLocaleLowerCase();
  const askAboutFamily = /\b(family|member|household)\b/i.test(rawMessage) || family.some(member => lowerMessage.includes(String(member.name || "").toLocaleLowerCase()));
  const context = {
    language: db.prepare("SELECT language FROM user_settings WHERE user_id=?").get(req.user.id)?.language || "en",
    nickname: setting?.assistant_nickname || null,
    dietaryType: owner.dietaryType,
    allergies: owner.allergies,
    restrictions: [...owner.restrictions, ...conditionRestrictions(owner.healthConditions)],
    healthConditions: owner.healthConditions,
    healthGoal: owner.healthGoal,
    ...(askAboutFamily ? { familyMembers: family.map(member => ({ name: member.name, dietaryType: member.dietaryType, allergies: member.allergies, restrictions: [...member.restrictions, ...conditionRestrictions(member.healthConditions)], healthConditions: member.healthConditions, healthGoal: member.healthGoal })) } : {}),
  };
  if (isAssistantAIConfigured()) {
    try {
      const answer = await requestAssistantReply({ message: rawMessage, history: req.body?.history, context });
      return res.json({ success: true, reply: answer.reply, mode: "external-ai", model: answer.model, configured: true });
    } catch (error) {
      console.warn("Food Assistant provider request failed", { status: error.status || 503, errorType: error.name || "Error" });
      return res.status(error.status || 503).json({ success: false, message: error.message || "The Food Assistant could not respond. Please retry." });
    }
  }
  const reply = localAssistantReply({ rawMessage, profile: { dietary_type: owner.dietaryType }, allergies: owner.allergies, preferences });
  return res.json({ success: true, reply, mode: "rule-based local assistant", configured: false, setupMessage: "External AI is not configured. Set ASSISTANT_API_KEY on the backend to enable AI answers." });
}

export function getAssistantProfile(req, res) {
  const setting = db.prepare("SELECT assistant_nickname, assistant_nickname_skipped, assistant_avatar, assistant_theme FROM user_settings WHERE user_id=?").get(req.user.id);
  res.json({ success: true, aiConfigured: isAssistantAIConfigured(), assistant: { nickname: setting?.assistant_nickname || "", skipped: Boolean(setting?.assistant_nickname_skipped), avatar: setting?.assistant_avatar || "leaf", theme: setting?.assistant_theme || "sage" } });
}

export function saveAssistantProfile(req, res) {
  const nickname = req.body?.nickname;
  const skipped = req.body?.skipped;
  const current = db.prepare("SELECT assistant_nickname, assistant_nickname_skipped, assistant_avatar, assistant_theme FROM user_settings WHERE user_id=?").get(req.user.id);
  const avatar = req.body?.avatar ?? current?.assistant_avatar ?? "leaf";
  const theme = req.body?.theme ?? current?.assistant_theme ?? "sage";
  const allowedAvatars = ["leaf", "bowl", "spark", "lion", "panda", "bear", "elephant", "tiger", "penguin", "girl", "boy", "web-hero", "masked-hero", "green-hero", "flying-hero"];
  const hasNickname = Object.prototype.hasOwnProperty.call(req.body || {}, "nickname");
  const hasSkipped = Object.prototype.hasOwnProperty.call(req.body || {}, "skipped");
  if ((hasSkipped && typeof skipped !== "boolean") || (hasNickname && typeof nickname !== "string") || !allowedAvatars.includes(avatar) || !["sage", "sand", "night"].includes(theme)) {
    return res.status(400).json({ success: false, message: "Nickname, avatar or theme settings are invalid." });
  }
  const skippedValue = hasSkipped ? skipped : Boolean(current?.assistant_nickname_skipped);
  const value = skippedValue ? null : hasNickname ? nickname.trim() : current?.assistant_nickname || "";
  db.prepare("INSERT INTO user_settings (user_id, assistant_nickname, assistant_nickname_skipped, assistant_avatar, assistant_theme) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET assistant_nickname=excluded.assistant_nickname, assistant_nickname_skipped=excluded.assistant_nickname_skipped, assistant_avatar=excluded.assistant_avatar, assistant_theme=excluded.assistant_theme, updated_at=CURRENT_TIMESTAMP").run(req.user.id, value, skippedValue ? 1 : 0, avatar, theme);
  res.json({ success: true, assistant: { nickname: value || "", skipped: skippedValue, avatar, theme } });
}
