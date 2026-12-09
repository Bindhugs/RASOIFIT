import { randomUUID } from "node:crypto";
import db from "../database/db.js";

const email = `app-test-${randomUUID()}@example.com`;
const password = "TestPass@12345";
const baseUrl = "http://localhost:3000/api";
let userId;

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
  userId = registered.user.id;
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${registered.token}` };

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
      preferences: [],
    }),
  });

  const recommendations = await request("/app/recommendations", {
    method: "POST",
    headers,
    body: JSON.stringify({ mealType: "breakfast", budget: 100, availableIngredients: ["oats", "banana"] }),
  });
  if (recommendations.meals.some(meal => meal.ingredients.includes("egg"))) {
    throw new Error("Allergy exclusion test failed.");
  }
  console.log("PASS: Allergy-safe meal recommendations");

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
  console.log("PASS: Ingredient persistence");

  console.log("\nAll application smoke tests passed!");
} catch (error) {
  console.error("\nTEST FAILED:", error.message);
  process.exitCode = 1;
} finally {
  if (userId) db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  db.close();
}
