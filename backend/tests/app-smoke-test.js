import "./test-env-guard.js";
import { randomUUID } from "node:crypto";
import { buildCalendarDays, buildFamilyCalendarDays, PLANNED_MEAL_TYPES } from "../../src/services/mealPlanCalendar.js";
import db from "../database/db.js";

const email = `app-test-${randomUUID()}@example.com`;
const password = "TestPass@12345";
const baseUrl = process.env.RASOIFIT_TEST_API_BASE_URL;
const userIds = [];

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error(`${path}: non-JSON response (${response.status})`); }
  if (!response.ok) throw new Error(`${path}: ${data.message || `request failed (${response.status})`}`);
  return data;
}

try {
  const mealHistoryColumns = db.prepare("PRAGMA table_info(meal_history)").all().map(column => column.name);
  if (!mealHistoryColumns.includes("nutrition_status")) throw new Error("Meal history did not migrate its nutrition completeness marker.");
  const registered = await request("/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  userIds.push(registered.user.id);
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${registered.token}` };

  const defaultSettings = await request("/app/settings", { headers });
  if (defaultSettings.settings.language !== "en") {
    throw new Error("A newly registered user did not receive English as the default language.");
  }
  await request("/app/settings", {
    method: "PUT",
    headers,
    body: JSON.stringify({ language: "kn" }),
  });
  const partialLanguageSetting = await request("/app/settings", { headers });
  if (
    partialLanguageSetting.settings.language !== "kn" ||
    partialLanguageSetting.settings.theme !== "light" ||
    partialLanguageSetting.settings.notifications !== 1
  ) {
    throw new Error("Saving a language choice overwrote unrelated account settings.");
  }
  console.log("PASS: New accounts default to English");

  await request("/profile", {
    method: "POST",
    headers,
    body: JSON.stringify({
      displayName: "App Test",
      age: 25,
      dietaryType: "Vegetarian",
      livingArrangement: "Home",
      monthlyBudget: 500,
      healthGoal: "Healthy eating",
      allergies: ["egg"],
      preferences: ["No dairy"],
    }),
  });
  const plannerSlots = await Promise.all(["breakfast", "lunch", "snacks", "dinner"].map(mealType => request("/app/recommendations", {
    method: "POST", headers,
    body: JSON.stringify({ mealType, budget: 25, availableIngredients: [], dietaryType: "Vegetarian" }),
  })));
  if (plannerSlots.some(result => !result.meals.length || result.diagnostics?.initial < result.diagnostics?.eligible || result.unavailableReason)) {
    throw new Error("A normal profile could not receive a safe catalog recommendation for every meal slot.");
  }
  const generatedDays = buildCalendarDays({
    durationDays: 7,
    startDate: "2026-12-28",
    mealOptions: plannerSlots.map(result => result.meals),
    budget: 100,
  });
  const savedGeneratedPlan = await request("/app/meal-plans/batch", {
    method: "POST",
    headers,
    body: JSON.stringify({ durationDays: 7, days: generatedDays, requestKey: randomUUID() }),
  });
  const retrievedGeneratedPlan = await request("/app/meal-plans", { headers });
  const persistedPlanRows = retrievedGeneratedPlan.mealPlans.filter(row => row.plan_group_id === savedGeneratedPlan.plan.id);
  const persistedDates = [...new Set(persistedPlanRows.map(row => row.plan_date))].sort();
  const rowsForDate = date => persistedPlanRows.filter(row => row.plan_date === date);
  if (
    savedGeneratedPlan.plan.durationDays !== 7 ||
    persistedDates.length !== 7 ||
    persistedPlanRows.length !== 28 ||
    [persistedDates[0], persistedDates[1]].some(date => rowsForDate(date).length !== PLANNED_MEAL_TYPES.length) ||
    persistedPlanRows.some(row => row.status !== "planned" || row.name.startsWith("No suitable") || !row.ingredients.length || !row.description || !row.instructions.length)
  ) {
    throw new Error("A saved seven-day plan did not retrieve four complete recipe records for each day.");
  }
  console.log("PASS: Seven-day recommendations persist and retrieve four complete recipe records per day");
  const dayOneBreakfast = persistedPlanRows.find(row => row.plan_date === persistedDates[0] && row.meal_type === "breakfast");
  const dayTwoBreakfast = persistedPlanRows.find(row => row.plan_date === persistedDates[1] && row.meal_type === "breakfast");
  await request(`/app/meal-plans/${dayTwoBreakfast.id}/complete`, { method: "PUT", headers });
  const afterDayTwoCompletion = await request("/app/meal-plans", { headers });
  const dayOneAfterCompletion = afterDayTwoCompletion.mealPlans.find(row => row.id === dayOneBreakfast.id);
  const dayTwoAfterCompletion = afterDayTwoCompletion.mealPlans.find(row => row.id === dayTwoBreakfast.id);
  const exactDayTwoConsumption = (await request("/app/meal-history", { headers })).history.filter(row => row.planned_meal_id === dayTwoBreakfast.id);
  if (dayOneAfterCompletion.status !== "planned" || dayOneAfterCompletion.completed_at || dayTwoAfterCompletion.status !== "completed" || exactDayTwoConsumption.length !== 1) {
    throw new Error("Completing Day 2 breakfast changed a different date or meal slot.");
  }
  await request(`/app/meal-history/${exactDayTwoConsumption[0].id}`, { method: "DELETE", headers });
  const afterDayTwoUndo = await request("/app/meal-plans", { headers });
  if ([dayOneBreakfast.id, dayTwoBreakfast.id].some(id => {
    const row = afterDayTwoUndo.mealPlans.find(plan => plan.id === id);
    return row.status !== "planned" || row.completed_at;
  }) || (await request("/app/meal-history", { headers })).history.some(row => row.planned_meal_id === dayTwoBreakfast.id)) {
    throw new Error("Undoing Day 2 breakfast changed another meal or failed to restore its own planned status.");
  }
  console.log("PASS: Day 2 breakfast completion and undo persist by exact meal ID without changing Day 1");
  const lowBudgetSlot = await request("/app/recommendations", { method: "POST", headers, body: JSON.stringify({ mealType: "dinner", budget: 1, availableIngredients: [], dietaryType: "No preference" }) });
  if (lowBudgetSlot.meals.length || lowBudgetSlot.diagnostics?.afterBudget !== 0 || !/budget/i.test(lowBudgetSlot.unavailableReason || "")) throw new Error("Budget diagnostics did not identify when every recipe exceeds the per-meal budget.");
  const inventorySlot = await request("/app/recommendations", { method: "POST", headers, body: JSON.stringify({ mealType: "breakfast", budget: 25, availableIngredients: ["oats"] }) });
  const strictInventorySlot = await request("/app/recommendations", { method: "POST", headers, body: JSON.stringify({ mealType: "breakfast", budget: 25, availableIngredients: ["oats"], availableIngredientsOnly: true }) });
  if (!inventorySlot.meals.some(meal => meal.name === "Masala Oats" && meal.missingIngredients.includes("tomato")) || strictInventorySlot.meals.some(meal => meal.name === "Masala Oats")) throw new Error("Inventory was not soft-prioritized by default and strictly enforced when requested.");
  db.prepare("UPDATE user_profiles SET cooking_facilities=? WHERE user_id=?").run(JSON.stringify(["Microwave"]), registered.user.id);
  const limitedFacilities = await Promise.all(["breakfast", "lunch", "snacks", "dinner"].map(mealType => request("/app/recommendations", { method: "POST", headers, body: JSON.stringify({ mealType, budget: 25, availableIngredients: [], dietaryType: "Vegetarian" }) })));
  if (limitedFacilities.some(result => result.meals.some(meal => !["no-cook", "microwave", "kettle"].includes(meal.preparationMode)))) throw new Error("Saved microwave-only facilities did not remove stove-dependent recipes.");
  db.prepare("UPDATE user_profiles SET cooking_facilities=? WHERE user_id=?").run(JSON.stringify(["Home kitchen"]), registered.user.id);
  console.log("PASS: Profile-aware planner slots, soft/strict inventory, per-meal budget diagnostics and saved cooking facilities");

  const initialAssistantProfile = await request("/app/assistant-profile", { headers });
  if (initialAssistantProfile.assistant.nickname || initialAssistantProfile.assistant.skipped) {
    throw new Error("A new account should receive the optional assistant nickname prompt.");
  }
  await request("/app/assistant-profile", {
    method: "PUT", headers, body: JSON.stringify({ avatar: "panda", theme: "sand" }),
  });
  const appearanceWithoutNickname = await request("/app/assistant-profile", { headers });
  if (appearanceWithoutNickname.assistant.nickname || appearanceWithoutNickname.assistant.avatar !== "panda" || appearanceWithoutNickname.assistant.theme !== "sand") throw new Error("Assistant appearance could not be saved without a nickname.");
  await request("/app/assistant-profile", { method: "PUT", headers, body: JSON.stringify({ avatar: "leaf", theme: "night" }) });
  const repeatedAppearanceWithoutNickname = await request("/app/assistant-profile", { headers });
  if (repeatedAppearanceWithoutNickname.assistant.nickname || repeatedAppearanceWithoutNickname.assistant.avatar !== "leaf" || repeatedAppearanceWithoutNickname.assistant.theme !== "night") throw new Error("Repeated appearance saves without a nickname changed nickname state or failed to persist.");
  await request("/app/assistant-profile", {
    method: "PUT", headers, body: JSON.stringify({ nickname: "Raso", skipped: false, avatar: "panda", theme: "sand" }),
  });
  const savedAssistantProfile = await request("/app/assistant-profile", { headers });
  if (savedAssistantProfile.assistant.nickname !== "Raso" || savedAssistantProfile.assistant.avatar !== "panda" || savedAssistantProfile.assistant.theme !== "sand") throw new Error("Assistant nickname or appearance did not persist for this account.");
  const longNickname = "Chef".repeat(30);
  const longNicknameSave = await request("/app/assistant-profile", { method: "PUT", headers, body: JSON.stringify({ nickname: longNickname, skipped: false }) });
  if (longNicknameSave.assistant.nickname !== longNickname || (await request("/app/assistant-profile", { headers })).assistant.nickname !== longNickname) throw new Error("A nickname longer than 40 characters was rejected or did not persist.");
  await request("/app/assistant-profile", { method: "PUT", headers, body: JSON.stringify({ avatar: "lion", theme: "sage" }) });
  const nicknameAfterAppearanceOnly = await request("/app/assistant-profile", { headers });
  if (nicknameAfterAppearanceOnly.assistant.nickname !== longNickname || nicknameAfterAppearanceOnly.assistant.avatar !== "lion" || nicknameAfterAppearanceOnly.assistant.theme !== "sage") throw new Error("Saving appearance without nickname fields changed the saved nickname.");
  await request("/app/assistant-profile", { method: "PUT", headers, body: JSON.stringify({ nickname: "Raso", skipped: false }) });
  const assistantReply = await request("/app/assistant", { method: "POST", headers, body: JSON.stringify({ message: "What about allergies?" }) });
  if (!assistantReply.reply.includes("egg") || !assistantReply.reply.includes("cannot guarantee")) {
    throw new Error("Assistant did not use the saved allergy or clearly explain its limits.");
  }
  if (assistantReply.configured !== false || assistantReply.mode !== "rule-based local assistant" || !assistantReply.setupMessage?.includes("ASSISTANT_API_KEY")) throw new Error("The assistant falsely reported external AI when no provider key was configured.");
  console.log("PASS: Account-scoped assistant nickname, diet/allergy-aware rules and validation");

  const firstRecommendations = await request("/app/recommendations", {
    method: "POST",
    headers,
    body: JSON.stringify({ mealType: "breakfast", budget: 100, availableIngredients: ["tomatoes", "spinach"] }),
  });
  const masalaOats = firstRecommendations.meals.find(meal => meal.name === "Masala Oats");
  if (
    firstRecommendations.meals.some(meal => meal.ingredients.includes("egg") || meal.ingredients.includes("milk")) ||
    !masalaOats ||
    masalaOats.availableIngredients.join(",") !== "tomato,spinach" ||
    masalaOats.missingIngredients.join(",") !== "oats"
  ) {
    throw new Error("Allergy exclusion test failed.");
  }
  const changedRecommendations = await request("/app/recommendations", {
    method: "POST",
    headers,
    body: JSON.stringify({ mealType: "breakfast", budget: 100, availableIngredients: ["oats"] }),
  });
  const changedOats = changedRecommendations.meals.find(meal => meal.name === "Masala Oats");
  if (!changedOats || changedOats.missingIngredients.join(",") !== "tomato,spinach") {
    throw new Error("Changing the API ingredient payload did not change recommendation matches.");
  }
  const noMatches = await request("/app/recommendations", {
    method: "POST",
    headers,
    body: JSON.stringify({ mealType: "breakfast", budget: 100, availableIngredients: ["quinoa"] }),
  });
  if (!noMatches.meals.length || noMatches.meals.some(meal => !Array.isArray(meal.missingIngredients))) throw new Error("A partial inventory suppressed otherwise safe recipes instead of listing ingredients still needed.");
  console.log("PASS: Allergy/restriction-safe recommendations prioritize inventory and preserve recipes with missing ingredients");

  const unconfiguredNutrition = await fetch(`${baseUrl}/app/nutrition/search`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query: "idli" }),
  });
  const unconfiguredNutritionBody = await unconfiguredNutrition.json();
  if (unconfiguredNutrition.status !== 503 || !unconfiguredNutritionBody.message.includes("FDC_API_KEY")) {
    throw new Error("Nutrition lookup without backend configuration did not return a safe configuration error.");
  }
  console.log("PASS: Nutrition lookup configuration errors do not fabricate values or expose credentials");

  for (const dietaryType of ["Vegetarian", "Non-vegetarian", "Vegan", "Eggetarian"]) {
    await request("/profile/dietary-type", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ dietaryType }),
    });
    const savedProfile = await request("/profile", { headers });
    if (savedProfile.profile.dietary_type !== dietaryType) {
      throw new Error(`${dietaryType} profile preference did not persist.`);
    }
  }
  await request("/profile/dietary-type", { method: "PATCH", headers, body: JSON.stringify({ dietaryType: "No specific preference" }) });
  const noDietPreference = await request("/profile", { headers });
  if (noDietPreference.profile.dietary_type !== "No specific preference") throw new Error("Explicit no-preference choice did not persist.");
  await request("/profile/dietary-type", { method: "PATCH", headers, body: JSON.stringify({ dietaryType: "Eggetarian" }) });

  db.prepare("INSERT INTO ingredients (user_id,name,quantity) VALUES (?,?,?)").run(registered.user.id, "tomato", "4");
  const ingredients = await request("/app/ingredients", { headers });
  if (!ingredients.ingredients.some(item => item.name === "tomato")) throw new Error("The planner could not read saved inventory.");
  const initialPlannerPreferences = await request("/app/planner-preferences", { headers });
  if (initialPlannerPreferences.preferences.availableIngredients.join(",") !== "tomato") {
    throw new Error("The planner did not initialize with the authenticated user's saved inventory.");
  }
  await request("/app/planner-preferences", {
    method: "PUT",
    headers,
    body: JSON.stringify({ mealType: "dinner", budget: 45, availableIngredients: ["rice", " Rice ", "tomatoes"], dietaryType: "Vegan" }),
  });
  const savedPlannerPreferences = await request("/app/planner-preferences", { headers });
  if (
    savedPlannerPreferences.preferences.mealType !== "dinner" ||
    savedPlannerPreferences.preferences.budget !== 45 ||
    savedPlannerPreferences.preferences.availableIngredients.join(",") !== "rice,tomatoes" ||
    savedPlannerPreferences.preferences.dietaryType !== "Vegan"
  ) {
    throw new Error("Planner preferences were not saved or normalized.");
  }
  const profileAfterPlannerSave = await request("/profile", { headers });
  if (profileAfterPlannerSave.profile.dietary_type !== "Eggetarian") {
    throw new Error("Changing the planner dietary preference overwrote the saved profile preference.");
  }
  console.log("PASS: User-scoped planner inventory and preference persistence");

  await request("/app/settings", {
    method: "PUT",
    headers,
    body: JSON.stringify({ theme: "light", language: "te", notifications: false }),
  });
  const settings = await request("/app/settings", { headers });
  if (settings.settings.language !== "te" || settings.settings.notifications !== 0) {
    throw new Error("Regional language settings were not persisted.");
  }
  const login = await request("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const loginSettings = await request("/app/settings", {
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${login.token}` },
  });
  if (loginSettings.settings.language !== "te") throw new Error("Telugu language preference did not survive a subsequent login.");
  const loginProfile = await request("/profile", {
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${login.token}` },
  });
  if (loginProfile.profile.dietary_type !== "Eggetarian") {
    throw new Error("Eggetarian preference did not survive a subsequent login.");
  }
  const invalidLanguage = await fetch(`${baseUrl}/app/settings`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ theme: "light", language: "xx", notifications: true }),
  });
  if (invalidLanguage.status !== 400) throw new Error("Unsupported language was accepted.");
  console.log("PASS: Telugu language settings persistence and validation");

  const secondEmail = `app-test-${randomUUID()}@example.com`;
  const secondUser = await request("/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: secondEmail, password }),
  });
  userIds.push(secondUser.user.id);
  const secondHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${secondUser.token}` };
  await request("/app/meal-history", {
    method: "POST",
    headers,
    body: JSON.stringify({
      mealName: "History coverage meal", mealType: "lunch", portion: "200 g", calories: 250, protein: 12, carbs: 30, fats: 8, sugar: 6, fibre: 4,
      nutritionDetails: [{
        fdcId: 101, foodName: "Idli, steamed", dataType: "Survey (FNDDS)", source: "USDA FoodData Central",
        portionDescription: "2 × 1 piece", grams: 80, referenceGrams: 100,
        nutrition: { calories: 116.8, protein: 3.6, carbs: 22.4, fats: 0.6, fibre: 1, sugar: 0.9 },
      }],
    }),
  });
  await request("/app/meal-history", {
    method: "POST",
    headers: secondHeaders,
    body: JSON.stringify({ mealName: "Private meal", calories: 90, protein: 3, carbs: 15, fats: 2 }),
  });
  const firstHistory = await request("/app/meal-history", { headers });
  const secondHistory = await request("/app/meal-history", { headers: secondHeaders });
  const savedHistoryEntry = firstHistory.history.find(entry => entry.meal_name === "History coverage meal");
  const savedSecondHistoryEntry = secondHistory.history.find(entry => entry.meal_name === "Private meal");
  if (
    !savedHistoryEntry || savedHistoryEntry.meal_name !== "History coverage meal" || savedHistoryEntry.calories !== 250 ||
    savedHistoryEntry.protein !== 12 || savedHistoryEntry.carbs !== 30 || savedHistoryEntry.fats !== 8 || savedHistoryEntry.sugar !== 6 || savedHistoryEntry.fibre !== 4 ||
    !savedHistoryEntry.eaten_at || savedHistoryEntry.nutritionDetails?.[0]?.sourceUrl !== "https://fdc.nal.usda.gov/food/101" ||
    savedHistoryEntry.nutritionDetails?.[0]?.grams !== 80 || firstHistory.history.some(entry => entry.meal_name === "Private meal") ||
    secondHistory.history.length !== 1 || !savedSecondHistoryEntry || savedSecondHistoryEntry.sugar !== null || savedSecondHistoryEntry.fibre !== null
  ) {
    throw new Error("Meal history values or user isolation were not preserved.");
  }
  const invalidMeal = await fetch(`${baseUrl}/app/meal-history`, {
    method: "POST",
    headers,
    body: JSON.stringify({ mealName: "Invalid meal", calories: -1 }),
  });
  if (invalidMeal.status !== 400) throw new Error("Negative meal nutrition was accepted.");
  await request(`/app/meal-history/${savedHistoryEntry.id}`, { method: "DELETE", headers });
  const historyAfterDelete = await request("/app/meal-history", { headers });
  if (historyAfterDelete.history.some(entry => entry.id === savedHistoryEntry.id)) {
    throw new Error("Deleted meal history entry remained in the user's history.");
  }
  console.log("PASS: Meal history nutrition, persistence, deletion validation and user isolation");

  db.prepare("UPDATE user_profiles SET health_goal=? WHERE user_id=?").run("Weight loss", registered.user.id);
  await request("/app/meal-history", {
    method: "POST", headers,
    body: JSON.stringify({ mealName: "USDA comparison fixture", portion: "100 g each", calories: 700, protein: 22, carbs: 60, fats: 20, fibre: 8,
      nutritionDetails: [
        { fdcId: 201, foodName: "Recorded higher energy item", dataType: "Foundation", portionDescription: "100 g", grams: 100, referenceGrams: 100, nutrition: { calories: 400, protein: 10, carbs: 45, fats: 18, fibre: 3, sugar: null } },
        { fdcId: 202, foodName: "Recorded lower energy item", dataType: "Foundation", portionDescription: "100 g", grams: 100, referenceGrams: 100, nutrition: { calories: 300, protein: 12, carbs: 40, fats: 8, fibre: 5, sugar: null } },
      ] }),
  });
  const personalizedSwaps = await request("/app/personalized-swaps", { headers });
  const privateSwaps = await request("/app/personalized-swaps", { headers: secondHeaders });
  if (!personalizedSwaps.swaps.some(item => item.reason.includes("10% fewer calories per 100 g")) || privateSwaps.swaps.length !== 0) {
    throw new Error("Personalized swaps did not use comparable user-owned USDA records and the saved goal.");
  }
  console.log("PASS: Healthy swaps compare only user-owned recorded USDA foods with matching profile rules");

  db.prepare("INSERT INTO ingredients (user_id,name) VALUES (?,?)").run(secondUser.user.id, "banana");
  const secondInventory = await request("/app/ingredients", { headers: secondHeaders });
  const firstInventory = await request("/app/ingredients", { headers });
  const secondPlannerPreferences = await request("/app/planner-preferences", { headers: secondHeaders });
  if (
    secondInventory.ingredients.length !== 1 ||
    secondInventory.ingredients[0].name !== "banana" ||
    firstInventory.ingredients.length !== 1 ||
    firstInventory.ingredients[0].name !== "tomato" ||
    secondPlannerPreferences.preferences.availableIngredients.join(",") !== "banana"
  ) {
    throw new Error("Ingredient inventories were not isolated between users.");
  }
  console.log("PASS: Ingredient inventories are isolated between accounts");

  const savedPlan = await request("/app/meal-plans", {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "Masala Oats", mealType: "breakfast", budget: 100, nutrition: { calories: 200, protein: 7 } }),
  });
  const plansList = await request("/app/meal-plans", { headers });
  if (!plansList.mealPlans.some(plan => plan.id === savedPlan.meal.id)) {
    throw new Error("Saved meal plan was not listed.");
  }
  await request(`/app/meal-plans/${savedPlan.meal.id}`, { method: "DELETE", headers });

  const calendarPlan = await request("/app/meal-plans/batch", {
    method: "POST", headers,
    body: JSON.stringify({ requestKey: "app-smoke-calendar-request-1", durationDays: 2, days: [
      { planDate: "2026-12-27", meals: [
        { name: "Plan-only oats", mealType: "breakfast", description: "Warm oats with fruit.", ingredients: ["oats"], ingredientQuantities: { oats: 30 }, instructions: ["Cook the oats.", "Serve warm."], nutrition: {} },
        { name: "No suitable snack recommendation available", mealType: "snacks", ingredients: [], available: false, unavailableReason: "Every catalog snack conflicts with saved allergies." },
      ] },
      { planDate: "2026-12-28", meals: [{ name: "Plan-only rice", mealType: "dinner", ingredients: ["rice"], nutrition: {} }] },
    ] }),
  });
  if (calendarPlan.plan.durationDays !== 2 || calendarPlan.plan.days !== 2) throw new Error("Custom multi-day plan length was not saved.");
  const duplicateCalendarPlan = await request("/app/meal-plans/batch", {
    method: "POST", headers,
    body: JSON.stringify({ requestKey: "app-smoke-calendar-request-1", durationDays: 2, days: [
      { planDate: "2026-12-27", meals: [
        { name: "Plan-only oats", mealType: "breakfast", description: "Warm oats with fruit.", ingredients: ["oats"], ingredientQuantities: { oats: 30 }, instructions: ["Cook the oats.", "Serve warm."], nutrition: {} },
        { name: "No suitable snack recommendation available", mealType: "snacks", ingredients: [], available: false, unavailableReason: "Every catalog snack conflicts with saved allergies." },
      ] },
      { planDate: "2026-12-28", meals: [{ name: "Plan-only rice", mealType: "dinner", ingredients: ["rice"], nutrition: {} }] },
    ] }),
  });
  if (duplicateCalendarPlan.plan.id !== calendarPlan.plan.id || !duplicateCalendarPlan.plan.reused) throw new Error("A retried plan request created a second plan.");
  const mismatchedCalendarRetry = await fetch(`${baseUrl}/app/meal-plans/batch`, {
    method: "POST", headers,
    body: JSON.stringify({ requestKey: "app-smoke-calendar-request-1", durationDays: 1, days: [
      { planDate: "2026-12-27", meals: [{ name: "Different duration", mealType: "breakfast", ingredients: ["rice"] }] },
    ] }),
  });
  if (mismatchedCalendarRetry.status !== 409) throw new Error("A reused plan request key accepted different duration or content.");
  const durationPlanDays = count => Array.from({ length: count }, (_, index) => ({
    planDate: new Date(Date.UTC(2027, 0, 27 + index)).toISOString().slice(0, 10),
    meals: [{ name: `Duration test meal ${index + 1}`, mealType: "breakfast", ingredients: ["oats"], instructions: ["Prepare oats."] }],
  }));
  for (const durationDays of [7, 30]) {
    const plan = await request("/app/meal-plans/batch", {
      method: "POST", headers,
      body: JSON.stringify({ requestKey: `app-smoke-duration-${durationDays}-request`, durationDays, days: durationPlanDays(durationDays) }),
    });
    const stored = await request("/app/meal-plans", { headers });
    const actualDuration = new Set(stored.mealPlans.filter(item => item.plan_group_id === plan.plan.id).map(item => item.plan_date)).size;
    if (plan.plan.durationDays !== durationDays || plan.plan.days !== durationDays || actualDuration !== durationDays) throw new Error(`A ${durationDays}-day plan did not persist its exact duration.`);
  }
  const priorOverlap = await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-overlap-old", durationDays: 1, days: [{ planDate: "2027-03-04", meals: [{ name: "Earlier overlapping breakfast", mealType: "breakfast", ingredients: ["oats"] }] }] }) });
  const latestOverlap = await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-overlap-new", durationDays: 1, days: [{ planDate: "2027-03-04", meals: [{ name: "Latest overlapping breakfast", mealType: "breakfast", ingredients: ["rice"] }] }] }) });
  const overlapRows = db.prepare("SELECT id,name,plan_group_id FROM meal_plans WHERE user_id=? AND plan_date=? AND meal_type='breakfast' ORDER BY id").all(registered.user.id, "2027-03-04");
  if (overlapRows.length !== 1 || overlapRows[0].name !== "Latest overlapping breakfast" || overlapRows[0].plan_group_id !== latestOverlap.plan.id || db.prepare("SELECT 1 FROM meal_plans WHERE user_id=? AND plan_group_id=?").get(registered.user.id, priorOverlap.plan.id)) throw new Error("Saving a replacement plan retained an older unconsumed meal in the same person/date/slot.");
  const duplicateSlots = await fetch(`${baseUrl}/app/meal-plans/batch`, { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-duplicate-slot", durationDays: 1, days: [{ planDate: "2027-03-05", meals: [{ name: "First breakfast", mealType: "breakfast", ingredients: ["oats"] }, { name: "Second breakfast", mealType: "breakfast", ingredients: ["rice"] }] }] }) });
  if (duplicateSlots.status !== 400) throw new Error("A saved plan accepted duplicate meals for the same person/date/slot.");
  const savedCalendarMeals = await request("/app/meal-plans", { headers });
  const savedCalendarDays = await request("/app/meal-plan-days", { headers });
  const planOnlyMeal = savedCalendarMeals.mealPlans.find(item => item.name === "Plan-only oats");
  const savedUnavailableMeal = savedCalendarMeals.mealPlans.find(item => item.name === "No suitable snack recommendation available");
  const mealToReplace = savedCalendarMeals.mealPlans.find(item => item.name === "Plan-only rice");
  const planOnlyDay = savedCalendarDays.days.find(item => item.plan_group_id === calendarPlan.plan.id && item.plan_date === "2026-12-27");
  if (!planOnlyMeal || planOnlyMeal.ingredientQuantities?.oats !== 30 || !savedUnavailableMeal || savedUnavailableMeal.status !== "needs_replacement" || savedUnavailableMeal.unavailable_reason !== "Every catalog snack conflicts with saved allergies." || !mealToReplace || !planOnlyDay || planOnlyDay.meal_count !== 2 || planOnlyDay.completed_meals !== 0 || !planOnlyMeal.nutrition || planOnlyMeal.description !== "Warm oats with fruit." || planOnlyMeal.instructions.join("|") !== "Cook the oats.|Serve warm.") throw new Error("Saved planning calendar did not preserve duration grouping, quantities, instructions, unavailable reason or nutrition availability state.");
  const dashboardNutritionFixture = {
    nutrition: { calories: 315, protein: 12.5, carbs: 48, fats: 7.2, fibre: null, sugar: null },
    nutritionStatus: "incomplete",
    nutritionMethodVersion: 3,
    nutritionCheckedAt: new Date().toISOString(),
    nutritionRecords: [{ fdcId: 173904, foodName: "Oats, rolled, dry", grams: 30, nutrition: { calories: 315, protein: 12.5, carbs: 48, fats: 7.2, fibre: null, sugar: null } }],
  };
  db.prepare("UPDATE meal_plans SET nutrition=? WHERE id=? AND user_id=?").run(JSON.stringify(dashboardNutritionFixture), planOnlyMeal.id, registered.user.id);
  planOnlyMeal.nutrition = dashboardNutritionFixture;
  const unavailableConsumption = await fetch(`${baseUrl}/app/meal-plans/${savedUnavailableMeal.id}/complete`, { method: "PUT", headers });
  if (unavailableConsumption.status !== 409) throw new Error("An unavailable placeholder was allowed to create a consumed meal record.");
  await request(`/app/meal-plans/${mealToReplace.id}/replace`, { method: "PUT", headers, body: JSON.stringify({ name: "Replacement rice meal", mealType: "dinner", ingredients: ["rice"], ingredientQuantities: { rice: 80 }, estimatedCost: 15, prepTime: 10, preparationMode: "stove", description: "Cook rice.", instructions: ["Cook rice."], nutrition: { calories: 9999 } }) });
  const afterPlanReplacement = await request("/app/meal-plans", { headers });
  const replacedMeal = afterPlanReplacement.mealPlans.find(item => item.id === mealToReplace.id);
  if (!afterPlanReplacement.mealPlans.some(item => item.id === planOnlyMeal.id && item.name === "Plan-only oats") || !replacedMeal || replacedMeal.name !== "Replacement rice meal" || replacedMeal.ingredientQuantities.rice !== 80 || replacedMeal.instructions.join("|") !== "Cook rice." || replacedMeal.description !== "Cook rice." || replacedMeal.nutrition.nutrition?.calories !== null) throw new Error("Replacing one plan meal removed another planned meal, lost the selected recipe details or stored unverified nutrition.");
  const isolatedDeletePlan = await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-single-meal-delete", durationDays: 1, days: [{ planDate: "2026-12-31", meals: [{ name: "Delete test breakfast", mealType: "breakfast", ingredients: ["oats"] }, { name: "Keep test dinner", mealType: "dinner", ingredients: ["rice"] }] }] }) });
  const beforeSingleDelete = (await request("/app/meal-plans", { headers })).mealPlans.filter(item => item.plan_group_id === isolatedDeletePlan.plan.id);
  const singleDeleteResponse = await fetch(`${baseUrl}/app/meal-plans/${beforeSingleDelete.find(item => item.name === "Delete test breakfast").id}`, { method: "DELETE", headers });
  if (!singleDeleteResponse.ok) throw new Error("Deleting one unconsumed planned meal failed.");
  const afterSingleDelete = (await request("/app/meal-plans", { headers })).mealPlans.filter(item => item.plan_group_id === isolatedDeletePlan.plan.id);
  if (afterSingleDelete.length !== 1 || afterSingleDelete[0].name !== "Keep test dinner") throw new Error("Deleting one planned meal removed another meal from its day.");
  const consumedPlanMeal = await request(`/app/meal-plans/${planOnlyMeal.id}/complete`, { method: "PUT", headers });
  const repeatedConsumption = await request(`/app/meal-plans/${planOnlyMeal.id}/complete`, { method: "PUT", headers });
  if (consumedPlanMeal.consumedMealId !== repeatedConsumption.consumedMealId) throw new Error("Repeated meal completion created a duplicate consumption record.");
  const unavailableDayCompletion = await fetch(`${baseUrl}/app/meal-plan-days/${planOnlyDay.id}/complete`, { method: "PUT", headers });
  if (unavailableDayCompletion.status !== 409 || (await request("/app/meal-history", { headers })).history.filter(item => item.planned_meal_id === savedUnavailableMeal.id).length) throw new Error("A day with an unavailable recipe was marked consumed or partially recorded.");
  const unsafeReplacement = await fetch(`${baseUrl}/app/meal-plans/${mealToReplace.id}/replace`, { method: "PUT", headers, body: JSON.stringify({ name: "Unsafe egg replacement", mealType: "dinner", ingredients: ["egg"], ingredientQuantities: { egg: 50 } }) });
  if (unsafeReplacement.status !== 422) throw new Error("A replacement containing a saved allergy was accepted.");
  await request(`/app/meal-plans/${savedUnavailableMeal.id}/replace`, { method: "PUT", headers, body: JSON.stringify({ name: "Plan-only banana snack", mealType: "snacks", ingredients: ["banana"], ingredientQuantities: {} }) });
  await request(`/app/meal-plan-days/${planOnlyDay.id}/complete`, { method: "PUT", headers });
  const repeatedDayCompletion = await request(`/app/meal-plan-days/${planOnlyDay.id}/complete`, { method: "PUT", headers });
  const completedCalendarDays = await request("/app/meal-plan-days", { headers });
  const actualHistoryAfterPlanning = await request("/app/meal-history", { headers });
  const consumedHistoryRow = actualHistoryAfterPlanning.history.find(item => item.planned_meal_id === planOnlyMeal.id);
  const expectedPlanCalories = planOnlyMeal.nutrition?.nutrition?.calories ?? null;
  if (!completedCalendarDays.days.find(item => item.id === planOnlyDay.id)?.completed_at || actualHistoryAfterPlanning.history.filter(item => item.planned_meal_id === planOnlyMeal.id).length !== 1 || actualHistoryAfterPlanning.history.filter(item => item.planned_meal_id === savedUnavailableMeal.id).length !== 1 || actualHistoryAfterPlanning.history.some(item => item.planned_meal_id === mealToReplace.id) || !consumedHistoryRow || !["verified", "incomplete", "unavailable"].includes(consumedHistoryRow.nutritionStatus) || consumedHistoryRow.meal_name !== "Plan-only oats" || consumedHistoryRow.meal_type !== "breakfast" || consumedHistoryRow.consumedIngredients.join(",") !== "oats" || consumedHistoryRow.ingredientQuantities.oats !== 30 || consumedHistoryRow.calories !== expectedPlanCalories || consumedHistoryRow.protein !== 12.5 || consumedHistoryRow.carbs !== 48 || consumedHistoryRow.fats !== 7.2 || consumedHistoryRow.fibre !== null || consumedHistoryRow.estimated_cost !== planOnlyMeal.estimated_cost || !Array.isArray(repeatedDayCompletion.consumedMealIds)) {
    throw new Error(`Daily completion did not record each now-available planned meal exactly once with honest nutrition state: ${JSON.stringify({ dayCompleted: Boolean(completedCalendarDays.days.find(item => item.id === planOnlyDay.id)?.completed_at), planHistoryCount: actualHistoryAfterPlanning.history.filter(item => item.planned_meal_id === planOnlyMeal.id).length, unavailableHistoryCount: actualHistoryAfterPlanning.history.filter(item => item.planned_meal_id === savedUnavailableMeal.id).length, replacedHistoryExists: actualHistoryAfterPlanning.history.some(item => item.planned_meal_id === mealToReplace.id), hasConsumedRow: Boolean(consumedHistoryRow), consumedStatus: consumedHistoryRow?.nutritionStatus, consumedName: consumedHistoryRow?.meal_name, consumedMealType: consumedHistoryRow?.meal_type, consumedIngredients: consumedHistoryRow?.consumedIngredients, consumedQuantities: consumedHistoryRow?.ingredientQuantities, consumedNutrition: [consumedHistoryRow?.calories, consumedHistoryRow?.protein, consumedHistoryRow?.carbs, consumedHistoryRow?.fats, consumedHistoryRow?.fibre], expectedNutrition: [planOnlyMeal.nutrition?.nutrition?.calories ?? null, planOnlyMeal.nutrition?.nutrition?.protein, planOnlyMeal.nutrition?.nutrition?.carbs, planOnlyMeal.nutrition?.nutrition?.fats], consumedPrice: consumedHistoryRow?.estimated_cost, planPrice: planOnlyMeal.estimated_cost, hasRepeatedIds: Array.isArray(repeatedDayCompletion.consumedMealIds) })}`);
  }
  await request(`/app/meal-history/${consumedHistoryRow.id}`, { method: "DELETE", headers });
  const undonePlan = (await request("/app/meal-plans", { headers })).mealPlans.find(item => item.id === planOnlyMeal.id);
  if (!undonePlan || undonePlan.completed_at || undonePlan.status !== "planned" || (await request("/app/meal-history", { headers })).history.some(item => item.planned_meal_id === planOnlyMeal.id)) throw new Error("Undoing a planned meal consumption did not remove history and restore the planned state.");
  const consumedAgain = await request(`/app/meal-plans/${planOnlyMeal.id}/complete`, { method: "PUT", headers });
  if (!consumedAgain.consumedMealId) throw new Error("An undone planned meal could not be marked consumed again.");
  const legacyDuplicatePlan = await fetch(`${baseUrl}/app/meal-plans`, { method: "POST", headers, body: JSON.stringify({ name: "Duplicate breakfast", mealType: "breakfast", planDate: planOnlyMeal.plan_date, ingredients: ["rice"] }) });
  if (legacyDuplicatePlan.status !== 409) throw new Error("The legacy single-meal endpoint allowed another plan in a consumed person/day/slot.");
  const consumedSlotReplacement = await fetch(`${baseUrl}/app/meal-plans/batch`, { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-consumed-slot-protection", durationDays: 1, days: [{ planDate: planOnlyMeal.plan_date, meals: [{ name: "Replacement after consumption", mealType: "breakfast", ingredients: ["rice"] }] }] }) });
  if (consumedSlotReplacement.status !== 409 || !(await request("/app/meal-history", { headers })).history.some(item => item.planned_meal_id === planOnlyMeal.id)) throw new Error("Plan persistence overwrote a consumed slot or removed its consumption history.");
  const relogin = await request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  const reloggedHistory = await request("/app/meal-history", { headers: { "Content-Type": "application/json", Authorization: `Bearer ${relogin.token}` } });
  if (reloggedHistory.history.filter(item => item.planned_meal_id === planOnlyMeal.id).length !== 1) throw new Error("Planned meal consumption did not persist across a fresh login.");
  if ((await request("/app/meal-history", { headers: secondHeaders })).history.some(item => item.planned_meal_id === planOnlyMeal.id)) throw new Error("Another user's account could access this planned-meal consumption record.");
  const crossAccountPlanCompletion = await fetch(`${baseUrl}/app/meal-plans/${planOnlyMeal.id}/complete`, { method: "PUT", headers: secondHeaders });
  if (crossAccountPlanCompletion.status !== 404) throw new Error("Another account was able to complete a private planned meal.");
  const familyMemberId = Number(db.prepare("INSERT INTO family_members (user_id,name,age,dietary_type) VALUES (?,?,?,?)").run(registered.user.id, "Private plan member", 20, "Vegetarian").lastInsertRowid);
  db.prepare("UPDATE family_members SET allergies=?,restrictions=? WHERE id=? AND user_id=?").run(JSON.stringify(["peanut"]), JSON.stringify(["No dairy"]), familyMemberId, registered.user.id);
  const secondFamilyMemberId = Number(db.prepare("INSERT INTO family_members (user_id,name,age,dietary_type) VALUES (?,?,?,?)").run(registered.user.id, "Second plan member", 34, "Vegetarian").lastInsertRowid);
  db.prepare("UPDATE user_profiles SET living_mode='Single mode',living_arrangement='With family' WHERE user_id=?").run(registered.user.id);
  const legacyFamilyMode = await request("/app/recommendations", { method: "POST", headers, body: JSON.stringify({ mealType: "breakfast", budget: 25, includeFamily: true, availableIngredients: [] }) });
  if (![familyMemberId, secondFamilyMemberId].every(id => legacyFamilyMode.familyRecommendations.some(member => Number(member.memberId) === id))) throw new Error("Family member recommendations disappeared when the legacy living_mode and living_arrangement fields disagreed.");
  db.prepare("UPDATE user_profiles SET living_mode='Family mode' WHERE user_id=?").run(registered.user.id);
  const familyPlanRecommendations = await Promise.all(PLANNED_MEAL_TYPES.map(mealType => request("/app/recommendations", { method: "POST", headers, body: JSON.stringify({ mealType, budget: 25, availableIngredients: [], availableIngredientsOnly: false, includeFamily: true, dietaryType: "Vegetarian" }) })));
  const freshFamilyMembers = (await request("/app/family", { headers })).members;
  for (const mealType of PLANNED_MEAL_TYPES) {
    const slotResponse = familyPlanRecommendations[PLANNED_MEAL_TYPES.indexOf(mealType)];
    if (!Array.isArray(slotResponse.familyRecommendations) || !freshFamilyMembers.every(member => slotResponse.familyRecommendations.some(result => Number(result.memberId) === Number(member.id)))) {
      throw new Error(`The ${mealType} recommendation response did not include each currently saved family member.`);
    }
    if (mealType === "breakfast" && !freshFamilyMembers.every(member => slotResponse.familyRecommendations.find(result => Number(result.memberId) === Number(member.id))?.meals?.length)) {
      throw new Error("A currently saved family member did not receive an eligible breakfast recommendation.");
    }
  }
  const generatedFamilyDays = buildFamilyCalendarDays({ durationDays: 2, startDate: "2027-04-01", recommendations: familyPlanRecommendations, budget: 25 });
  if (generatedFamilyDays.length !== 2 || generatedFamilyDays.some(day => day.meals.length !== 8 || day.meals.some(meal => meal.targetScope !== "member"))) throw new Error("Family plan builder did not create four separate member slots for each selected day.");
  const generatedFamilyPlan = await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-generated-family-plan-1", durationDays: 2, days: generatedFamilyDays }) });
  let generatedRows = db.prepare("SELECT * FROM meal_plans WHERE user_id=? AND plan_group_id=? ORDER BY plan_date,meal_type,family_member_id").all(registered.user.id, generatedFamilyPlan.plan.id);
  if (generatedRows.length !== 16 || db.prepare("SELECT count(*) AS n FROM meal_history WHERE user_id=? AND planned_meal_id IN (SELECT id FROM meal_plans WHERE user_id=? AND plan_group_id=?)").get(registered.user.id, registered.user.id, generatedFamilyPlan.plan.id).n !== 0) throw new Error("Family plan generation did not persist separately assigned meals without creating consumption records.");
  const daySlotCounts = db.prepare("SELECT plan_date,family_member_id,count(*) AS n,count(DISTINCT meal_type) AS slots FROM meal_plans WHERE user_id=? AND plan_group_id=? GROUP BY plan_date,family_member_id").all(registered.user.id, generatedFamilyPlan.plan.id);
  if (daySlotCounts.length !== 4 || daySlotCounts.some(row => row.n !== 4 || row.slots !== 4)) throw new Error("Generated family plan did not persist one meal per slot for every member and day.");
  await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-generated-family-plan-2", durationDays: 2, days: generatedFamilyDays }) });
  generatedRows = db.prepare("SELECT p.id FROM meal_plans p WHERE p.user_id=? AND p.plan_date BETWEEN ? AND ? AND p.target_scope='member' AND p.family_member_id IN (?,?)").all(registered.user.id, "2027-04-01", "2027-04-02", familyMemberId, secondFamilyMemberId);
  if (generatedRows.length !== 16) throw new Error("Repeated family generation created duplicate active member/date/slot assignments.");
  const legacyVerifiedZeroId = Number(db.prepare("INSERT INTO meal_plans (user_id,name,meal_type,plan_date,ingredients,ingredient_quantities,nutrition,estimated_cost,status,target_scope) VALUES (?,?,?,?,?,?,?,?,?,?)").run(registered.user.id, "Legacy nutrition recovery fixture", "breakfast", "2027-04-03", JSON.stringify(["oats", "tomato"]), JSON.stringify({ oats: 60, tomato: 80 }), JSON.stringify({ nutrition: { calories: 0, protein: 8, carbs: 0, fats: 2, fibre: null, sugar: 0 }, nutritionStatus: "verified", nutritionMethodVersion: 2, nutritionRecords: [{ grams: 60, nutrition: { calories: 0, protein: 8, carbs: 0, fats: 2, fibre: null, sugar: 0 } }] }), 24, "planned", "owner").lastInsertRowid);
  const legacyNoQuantityZeroId = Number(db.prepare("INSERT INTO meal_plans (user_id,name,meal_type,plan_date,ingredients,ingredient_quantities,nutrition,estimated_cost,status,target_scope) VALUES (?,?,?,?,?,?,?,?,?,?)").run(registered.user.id, "Legacy nutrition without quantities", "lunch", "2027-04-03", JSON.stringify(["unmeasured ingredients"]), "{}", JSON.stringify({ nutrition: { calories: 0, protein: 0, carbs: 0, fats: 0, fibre: 0, sugar: 0 }, nutritionStatus: "verified", nutritionMethodVersion: 2 }), 25, "planned", "owner").lastInsertRowid);
  const recoveredLegacyRows = (await request("/app/meal-plans", { headers })).mealPlans.filter(item => [legacyVerifiedZeroId, legacyNoQuantityZeroId].includes(item.id));
  const recoveredLegacyWithQuantities = recoveredLegacyRows.find(item => item.id === legacyVerifiedZeroId);
  const recoveredLegacyWithoutQuantities = recoveredLegacyRows.find(item => item.id === legacyNoQuantityZeroId);
  if (!recoveredLegacyWithQuantities || recoveredLegacyWithQuantities.nutrition.nutrition.calories !== null || recoveredLegacyWithQuantities.nutrition.nutrition.protein !== 8 || recoveredLegacyWithQuantities.nutrition.nutritionStatus !== "incomplete" || !recoveredLegacyWithoutQuantities || recoveredLegacyWithoutQuantities.nutrition.nutrition.calories !== null || recoveredLegacyWithoutQuantities.nutrition.nutritionStatus !== "unavailable") throw new Error(`Legacy zero nutrition was not safely recalculated or marked unavailable while preserving known non-zero subtotals: ${JSON.stringify({ withQuantities: recoveredLegacyWithQuantities?.nutrition, withoutQuantities: recoveredLegacyWithoutQuantities?.nutrition, rawWithoutQuantities: db.prepare("SELECT status,ingredient_quantities,nutrition FROM meal_plans WHERE id=? AND user_id=?").get(legacyNoQuantityZeroId, registered.user.id) })}`);
  const familyPlannerResult = await request("/app/recommendations", { method: "POST", headers, body: JSON.stringify({ mealType: "snacks", budget: 25, availableIngredients: [], includeFamily: true, dietaryType: "Vegetarian" }) });
  const screenedFamilyMember = familyPlannerResult.familyRecommendations.find(member => member.memberId === familyMemberId);
  const conflictsWithFamilySafety = meal => meal.ingredients.some(ingredient => /peanut|dairy|milk|paneer|yogurt|curd/i.test(ingredient));
  if (!screenedFamilyMember || screenedFamilyMember.meals.some(conflictsWithFamilySafety) || familyPlannerResult.sharedMeals.some(conflictsWithFamilySafety)) throw new Error("Family recommendations or shared meals bypassed a member's saved peanut allergy or dairy restriction.");
  await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-member-calendar-1", durationDays: 1, days: [{ planDate: "2026-12-29", meals: [{ name: "Member meal", mealType: "lunch", ingredients: ["rice"], ingredientQuantities: { rice: 60 }, targetScope: "member", familyMemberId }] }] }) });
  const memberPlans = await request("/app/meal-plans", { headers });
  const memberMealPlan = memberPlans.mealPlans.find(item => item.name === "Member meal" && item.family_member_name === "Private plan member" && item.target_scope === "member");
  if (!memberMealPlan) throw new Error("Family-specific plan ownership was not persisted or displayed.");
  await request(`/app/meal-plans/${memberMealPlan.id}/complete`, { method: "PUT", headers });
  const memberConsumption = (await request("/app/meal-history", { headers })).history.find(item => item.planned_meal_id === memberMealPlan.id);
  if (memberConsumption?.family_member_id !== familyMemberId || memberConsumption?.family_member_name !== "Private plan member" || memberConsumption.ingredientQuantities?.rice !== 60) throw new Error("Family-member meal consumption was not associated with its intended member and portion.");
  const sharedPlan = await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-shared-calendar-1", durationDays: 1, days: [{ planDate: "2026-12-30", meals: [{ name: "Shared family meal", mealType: "dinner", ingredients: ["rice"], targetScope: "shared", assignedFamilyMemberIds: [familyMemberId], servingCount: 2 }] }] }) });
  const sharedMealPlan = (await request("/app/meal-plans", { headers })).mealPlans.find(item => item.plan_group_id === sharedPlan.plan.id);
  await request(`/app/meal-plans/${sharedMealPlan.id}/complete`, { method: "PUT", headers });
  const sharedConsumption = (await request("/app/meal-history", { headers })).history.filter(item => item.planned_meal_id === sharedMealPlan.id);
  if (sharedConsumption.length !== 2 || !sharedConsumption.some(item => item.family_member_id === null) || !sharedConsumption.some(item => item.family_member_id === familyMemberId)) throw new Error("Shared family meal consumption was not tracked separately for the account holder and assigned member.");
  const individuallyTrackedPlan = await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-individual-completion", durationDays: 1, days: [{ planDate: "2026-12-31", meals: [{ name: "Shared individual tracking", mealType: "lunch", ingredients: ["rice"], targetScope: "shared", assignedFamilyMemberIds: [familyMemberId, secondFamilyMemberId] }] }] }) });
  const individuallyTrackedMeal = (await request("/app/meal-plans", { headers })).mealPlans.find(item => item.plan_group_id === individuallyTrackedPlan.plan.id);
  await request(`/app/meal-plans/${individuallyTrackedMeal.id}/family-members/${familyMemberId}/complete`, { method: "PUT", headers });
  let individualRows = (await request("/app/meal-history", { headers })).history.filter(item => item.planned_meal_id === individuallyTrackedMeal.id);
  if (individualRows.length !== 1 || Number(individualRows[0].family_member_id) !== familyMemberId) throw new Error("Completing a family member's shared meal recorded consumption for another person.");
  await request(`/app/meal-plans/${individuallyTrackedMeal.id}/family-members/${secondFamilyMemberId}/complete`, { method: "PUT", headers });
  individualRows = (await request("/app/meal-history", { headers })).history.filter(item => item.planned_meal_id === individuallyTrackedMeal.id);
  if (individualRows.length !== 2 || !individualRows.some(item => Number(item.family_member_id) === secondFamilyMemberId)) throw new Error("Individual completion failed to preserve one consumption record per family member.");
  const sharedReplacementPlan = await request("/app/meal-plans/batch", { method: "POST", headers, body: JSON.stringify({ requestKey: "app-smoke-individual-replacement", durationDays: 1, days: [{ planDate: "2027-01-01", meals: [{ name: "Shared before individual replace", mealType: "breakfast", ingredients: ["rice"], targetScope: "shared", assignedFamilyMemberIds: [familyMemberId, secondFamilyMemberId], servingCount: 3 }] }] }) });
  const sharedReplacementMeal = (await request("/app/meal-plans", { headers })).mealPlans.find(item => item.plan_group_id === sharedReplacementPlan.plan.id);
  const blockedReplacement = await fetch(`${baseUrl}/app/meal-plans/${sharedReplacementMeal.id}/family-members/${familyMemberId}/replace`, { method: "PUT", headers, body: JSON.stringify({ name: "Unsafe milk meal", mealType: "breakfast", ingredients: ["milk"], ingredientQuantities: { milk: 100 }, estimatedCost: 20 }) });
  if (blockedReplacement.status !== 422) throw new Error("Individual family meal replacement bypassed the member's milk allergy.");
  await request(`/app/meal-plans/${sharedReplacementMeal.id}/family-members/${secondFamilyMemberId}`, { method: "DELETE", headers });
  const afterUnassign = (await request("/app/meal-plans", { headers })).mealPlans.find(item => item.id === sharedReplacementMeal.id);
  if (afterUnassign.assignedFamilyMemberIds.includes(secondFamilyMemberId) || !afterUnassign.assignedFamilyMemberIds.includes(familyMemberId)) throw new Error("Removing a family meal changed another member's assignment.");
  await request(`/app/meal-plans/${sharedReplacementMeal.id}/family-members/${familyMemberId}/replace`, { method: "PUT", headers, body: JSON.stringify({ name: "Individual rice replacement", mealType: "breakfast", ingredients: ["rice"], ingredientQuantities: { rice: 75 }, estimatedCost: 24, preparationMode: "stove" }) });
  const afterIndividualReplacement = (await request("/app/meal-plans", { headers })).mealPlans;
  if (!afterIndividualReplacement.some(item => item.name === "Individual rice replacement" && item.target_scope === "member" && Number(item.family_member_id) === familyMemberId) || afterIndividualReplacement.find(item => item.id === sharedReplacementMeal.id).assignedFamilyMemberIds.includes(familyMemberId)) throw new Error("Replacing one member's shared meal did not isolate the replacement from the remaining plan.");
  const protectedPlanDelete = await fetch(`${baseUrl}/app/meal-plans/${memberMealPlan.id}`, { method: "DELETE", headers });
  if (protectedPlanDelete.status !== 409) throw new Error("A consumed family plan was deleted while leaving its history record linked to a missing plan.");
  const foreignMember = await fetch(`${baseUrl}/app/meal-plans/batch`, { method: "POST", headers: secondHeaders, body: JSON.stringify({ requestKey: "app-smoke-member-calendar-foreign", durationDays: 1, days: [{ planDate: "2026-12-29", meals: [{ name: "Foreign member meal", mealType: "lunch", ingredients: [], targetScope: "member", familyMemberId }] }] }) });
  if (foreignMember.status !== 400) throw new Error("A plan accepted a family member owned by another account.");
  const invalidDuration = await fetch(`${baseUrl}/app/meal-plans/batch`, { method: "POST", headers, body: JSON.stringify({ durationDays: 366, days: [] }) });
  if (invalidDuration.status !== 400) throw new Error("An unsupported custom planning duration was accepted.");
  console.log("PASS: Custom multi-day and family-specific plans, completion persistence, consumption separation and user isolation");

  const checkedRoutes = await Promise.all([
    fetch(`${baseUrl}/app/shopping`, { headers }),
    fetch(`${baseUrl}/app/nutrition/analyze-image`, {
      method: "POST",
      headers,
      body: JSON.stringify({ image: "data:image/gif;base64,R0lGODlh" }),
    }),
    fetch(`${baseUrl}/app/ingredients`, { method: "POST", headers }),
    fetch(`${baseUrl}/app/ingredients/1`, { method: "PATCH", headers }),
    fetch(`${baseUrl}/app/ingredients/1`, { method: "DELETE", headers }),
  ]);
  if (checkedRoutes[0].status !== 404 || checkedRoutes[1].status !== 400 || checkedRoutes.slice(2).some(response => response.status !== 404)) {
    throw new Error("Image analysis route validation or removed feature API route checks failed.");
  }
  console.log("PASS: Planner inventory read, meal plan CRUD, image upload validation and removed feature API routes");

  console.log("\nAll application smoke tests passed!");
} catch (error) {
  console.error("\nTEST FAILED:", error.message);
  process.exitCode = 1;
} finally {
  for (const id of userIds) db.prepare("DELETE FROM users WHERE id = ?").run(id);
  db.close();
}
