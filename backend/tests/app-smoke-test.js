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

  const nutrition = await request("/app/nutrition/analyze", {
    method: "POST",
    headers,
    body: JSON.stringify({ foodName: "oats", portionGrams: 50 }),
  });
  if (!Number.isFinite(nutrition.nutrition.calories)) throw new Error("Nutrition calculation failed.");
  const namedImageFood = await request("/app/nutrition/analyze", {
    method: "POST",
    headers,
    body: JSON.stringify({ foodName: "banana", portionGrams: 100 }),
  });
  if (namedImageFood.foodName !== "banana" || !Number.isFinite(namedImageFood.nutrition.protein)) {
    throw new Error("Local nutrition lookup by the user-entered food name failed.");
  }
  const unknownFood = await fetch(`${baseUrl}/app/nutrition/analyze`, {
    method: "POST",
    headers,
    body: JSON.stringify({ foodName: "unknown dish", portionGrams: 100 }),
  });
  if (unknownFood.status !== 404) throw new Error("Unknown food names did not return a clear not-found response.");
  console.log("PASS: Local nutrition calculation and user-entered food-name lookup");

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
    body: JSON.stringify({ theme: "light", language: "ta", notifications: false }),
  });
  const settings = await request("/app/settings", { headers });
  if (settings.settings.language !== "ta" || settings.settings.notifications !== 0) {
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
  if (loginSettings.settings.language !== "ta") throw new Error("Language preference did not survive a subsequent login.");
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
  console.log("PASS: Regional language settings persistence and validation");

  const secondEmail = `app-test-${randomUUID()}@example.com`;
  const secondUser = await request("/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: secondEmail, password }),
  });
  userIds.push(secondUser.user.id);
  const secondHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${secondUser.token}` };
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

  if (!Array.isArray(nutrition.alternatives) || nutrition.alternatives.some(item => item.name === "egg" || item.name === "chicken")) {
    throw new Error("Nutrition alternatives did not respect user dietary/allergy profile.");
  }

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
  console.log("PASS: Planner inventory read, meal plan CRUD, nutrition alternatives, image upload validation and removed feature API routes");

  console.log("\nAll application smoke tests passed!");
} catch (error) {
  console.error("\nTEST FAILED:", error.message);
  process.exitCode = 1;
} finally {
  for (const id of userIds) db.prepare("DELETE FROM users WHERE id = ?").run(id);
  db.close();
}
