import "./test-env-guard.js";
import { randomUUID } from "node:crypto";
import db from "../database/db.js";

const email = `app-test-${randomUUID()}@example.com`;
const password = "TestPass@12345";
const baseUrl = process.env.RASOIFIT_TEST_API_BASE_URL;
const userIds = [];

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || `${path} failed`);
  return data;
}

try {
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

  const initialAssistantProfile = await request("/app/assistant-profile", { headers });
  if (initialAssistantProfile.assistant.nickname || initialAssistantProfile.assistant.skipped) {
    throw new Error("A new account should receive the optional assistant nickname prompt.");
  }
  await request("/app/assistant-profile", {
    method: "PUT", headers, body: JSON.stringify({ nickname: "Raso", skipped: false }),
  });
  const savedAssistantProfile = await request("/app/assistant-profile", { headers });
  if (savedAssistantProfile.assistant.nickname !== "Raso") throw new Error("Assistant nickname did not persist for this account.");
  const assistantReply = await request("/app/assistant", { method: "POST", headers, body: JSON.stringify({ message: "What about allergies?" }) });
  if (!assistantReply.reply.includes("egg") || !assistantReply.reply.includes("cannot guarantee")) {
    throw new Error("Assistant did not use the saved allergy or clearly explain its limits.");
  }
  const invalidAssistantProfile = await fetch(`${baseUrl}/app/assistant-profile`, {
    method: "PUT", headers, body: JSON.stringify({ nickname: "x".repeat(41), skipped: false }),
  });
  if (invalidAssistantProfile.status !== 400) throw new Error("Invalid assistant nickname was accepted.");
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
  if (noMatches.meals.length) throw new Error("The API returned unrelated recipes without ingredient matches.");
  console.log("PASS: Allergy/restriction-safe recommendations update with ingredients and accurate missing items");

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
