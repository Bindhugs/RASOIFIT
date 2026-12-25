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
  console.log("PASS: Local nutrition calculation");

  await request("/app/ingredients", {
    method: "POST",
    headers,
    body: JSON.stringify({ name: "tomato", quantity: "4" }),
  });
  const ingredients = await request("/app/ingredients", { headers });
  if (!ingredients.ingredients.some(item => item.name === "tomato")) throw new Error("Ingredient persistence failed.");
  const duplicateIngredient = await fetch(`${baseUrl}/app/ingredients`, {
    method: "POST",
    headers,
    body: JSON.stringify({ name: " TOMATO ", quantity: "1" }),
  });
  if (duplicateIngredient.status !== 409) throw new Error("Duplicate ingredient names were accepted.");
  const initialPlannerPreferences = await request("/app/planner-preferences", { headers });
  if (initialPlannerPreferences.preferences.availableIngredients.join(",") !== "tomato") {
    throw new Error("The planner did not initialize with the authenticated user's saved inventory.");
  }
  await request("/app/planner-preferences", {
    method: "PUT",
    headers,
    body: JSON.stringify({ mealType: "dinner", budget: 45, availableIngredients: ["rice", " Rice ", "tomatoes"] }),
  });
  const savedPlannerPreferences = await request("/app/planner-preferences", { headers });
  if (
    savedPlannerPreferences.preferences.mealType !== "dinner" ||
    savedPlannerPreferences.preferences.budget !== 45 ||
    savedPlannerPreferences.preferences.availableIngredients.join(",") !== "rice,tomatoes"
  ) {
    throw new Error("Planner preferences were not saved or normalized.");
  }
  console.log("PASS: User-scoped inventory, deduplication and planner preference persistence");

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
  await request("/app/ingredients", {
    method: "POST",
    headers: secondHeaders,
    body: JSON.stringify({ name: "banana" }),
  });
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

  const tomatoRecord = firstInventory.ingredients[0];
  await request(`/app/ingredients/${tomatoRecord.id}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ name: "tomato", quantity: "6 pcs" }),
  });
  const updatedInventory = await request("/app/ingredients", { headers });
  if (updatedInventory.ingredients[0].quantity !== "6 pcs") {
    throw new Error("Ingredient editing did not update quantity.");
  }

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

  const badImage = await fetch(`${baseUrl}/app/nutrition/analyze-image`, {
    method: "POST",
    headers,
    body: JSON.stringify({ fileName: "doc.pdf", mimeType: "application/pdf", fileSize: 1024 }),
  });
  if (badImage.status !== 400) throw new Error("Invalid image upload type was accepted.");

  const validImage = await fetch(`${baseUrl}/app/nutrition/analyze-image`, {
    method: "POST",
    headers,
    body: JSON.stringify({ fileName: "meal.jpg", mimeType: "image/jpeg", fileSize: 2048 }),
  });
  const validImageBody = await validImage.json();
  if (validImage.status !== 501 || validImageBody.configured !== false) {
    throw new Error("Unconfigured food image recognition did not return an honest 501 limitation response.");
  }
  console.log("PASS: Ingredient edit, meal plan CRUD, nutrition alternatives and honest image upload validation");

  console.log("\nAll application smoke tests passed!");
} catch (error) {
  console.error("\nTEST FAILED:", error.message);
  process.exitCode = 1;
} finally {
  for (const id of userIds) db.prepare("DELETE FROM users WHERE id = ?").run(id);
  db.close();
}
