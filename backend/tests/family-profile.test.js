import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

test("family details survive saving, loading and editing", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "rasoifit-family-"));
  process.env.RASOIFIT_TEST_MODE = "1";
  process.env.RASOIFIT_TEST_DB_ROOT = root;
  process.env.RASOIFIT_TEST_DB_PATH = path.join(root, "test.db");
  const { default: db } = await import("../database/db.js");
  try {
    await import("../database/schema.js");
    const { saveProfile, getProfile } = await import("../controllers/profileController.js");
    const { listFamily, saveFamily, getRecommendations, getPlannerPreferences } = await import("../controllers/appController.js");
    const id = Number(db.prepare("INSERT INTO users (email,password_hash) VALUES (?,?)").run("family@example.com", "fixture").lastInsertRowid);
    const response = () => ({
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    });
    const body = {
      displayName: "Test", age: 30, dietaryType: "Vegetarian",
      livingArrangement: "Home", livingMode: "Family mode", monthlyBudget: 3000,
      healthGoal: "Maintain weight", healthConditions: ["Celiac disease"], allergies: [], preferences: [],
      cookingFacilities: ["Stove"],
      familyMembers: [
        { name: "Vegan member", age: 24, dietaryType: "Vegan", allergies: ["peanut"], restrictions: ["dairy-free"], healthGoal: "Muscle building", healthConditions: [] },
        { name: "Non-vegetarian member", age: 27, dietaryType: "Non-vegetarian", allergies: ["egg"], restrictions: ["No onion"], healthGoal: "Weight loss", healthConditions: ["Lactose intolerance"] },
      ],
    };
    const req = { user: { id }, body };
    const saved = response();
    saveProfile(req, saved);
    assert.equal(saved.body.success, true);
    for (const member of body.familyMembers) {
      const memberSaved = response();
      saveFamily({ user: req.user, body: member }, memberSaved);
      assert.equal(memberSaved.statusCode, 201);
    }
    const loaded = response();
    listFamily(req, loaded);
    assert.deepEqual(loaded.body.members[0].allergies, ["peanut"]);
    assert.deepEqual(loaded.body.members[0].restrictions, ["dairy-free"]);
    assert.equal(loaded.body.members[0].health_goal, "Muscle building");
    assert.deepEqual(loaded.body.members[0].health_conditions, []);
    assert.deepEqual(loaded.body.members[1].allergies, ["egg"]);
    assert.deepEqual(loaded.body.members[1].restrictions, ["No onion"]);
    assert.equal(loaded.body.members[1].health_goal, "Weight loss");
    assert.deepEqual(loaded.body.members[1].health_conditions, ["Lactose intolerance"]);
    const profileResponse = response();
    getProfile(req, profileResponse);
    assert.deepEqual(profileResponse.body.profile.cooking_facilities, ["Stove"]);
    assert.deepEqual(profileResponse.body.profile.health_conditions, ["Celiac disease"]);
    const plannerPreferencesResponse = response();
    getPlannerPreferences(req, plannerPreferencesResponse);
    assert.equal(plannerPreferencesResponse.body.preferences.budget, 25, "the monthly profile budget seeds an editable per-meal planning budget");
    const recommendationResponse = response();
    getRecommendations({ ...req, body: { mealType: "lunch", budget: 300, availableIngredients: ["oats", "tomato", "spinach", "milk", "banana", "egg", "paneer", "chicken", "rice", "dal", "potato", "onion", "besan flour", "wheat flour", "oil", "salt", "water", "cumin", "turmeric", "chili powder", "green chili", "coriander leaves", "yogurt", "poha", "peanut", "mustard seeds", "curry leaves", "lemon", "garlic"], includeFamily: true } }, recommendationResponse);
    assert.equal(recommendationResponse.body.familyRecommendations.length, 2);
    assert.equal(recommendationResponse.body.familyRecommendations[0].memberName, "Vegan member");
    assert.equal(recommendationResponse.body.familyRecommendations[1].memberName, "Non-vegetarian member");
    assert.ok(recommendationResponse.body.familyRecommendations[0].meals.every(meal => !meal.ingredients.some(item => /milk|egg|paneer|peanut|chicken/i.test(item))));
    assert.ok(recommendationResponse.body.familyRecommendations[1].meals.every(meal => !meal.ingredients.some(item => /egg|onion/i.test(item))));
    assert.ok(recommendationResponse.body.familyRecommendations[1].meals.some(meal => meal.ingredients.includes("chicken")));
    assert.ok(recommendationResponse.body.familyRecommendations[1].meals.every(meal => !meal.ingredients.some(item => /milk|yogurt/i.test(item))));
    assert.ok(recommendationResponse.body.sharedMeals.length > 0);
    assert.ok(recommendationResponse.body.sharedMeals.every(meal => !meal.ingredients.some(item => /milk|egg|paneer|peanut|chicken|onion/i.test(item))));
    assert.ok(recommendationResponse.body.meals.length > 0);
    assert.ok(recommendationResponse.body.meals.every(meal => !meal.ingredients.some(item => /wheat flour/i.test(item))));
    assert.equal(recommendationResponse.body.meals[0].nutrition.calories, null);
    db.prepare("UPDATE user_profiles SET cooking_facilities=? WHERE user_id=?").run(JSON.stringify(["Microwave only"]), id);
    const limitedKitchenResponse = response();
    getRecommendations({ ...req, body: { mealType: "lunch", budget: 300, availableIngredients: ["oats", "tomato", "spinach", "milk", "banana", "egg", "paneer", "chicken", "rice", "dal", "potato", "onion", "besan flour", "wheat flour", "oil", "salt", "water", "cumin", "turmeric", "chili powder", "green chili", "coriander leaves", "yogurt", "poha", "peanut", "mustard seeds", "curry leaves", "lemon", "garlic"] } }, limitedKitchenResponse);
    assert.ok(limitedKitchenResponse.body.meals.length > 0);
    assert.ok(limitedKitchenResponse.body.meals.every(meal => ["no-cook", "microwave", "kettle"].includes(meal.preparationMode)));
    assert.equal(limitedKitchenResponse.body.diagnostics.rejected.cookingFacilities, limitedKitchenResponse.body.diagnostics.afterInventory - limitedKitchenResponse.body.diagnostics.afterFacilities);
    db.prepare("UPDATE user_profiles SET cooking_facilities=? WHERE user_id=?").run(JSON.stringify(["Stove"]), id);
    body.familyMembers[0].id = loaded.body.members[0].id;
    body.familyMembers[0].name = "Updated";
    body.familyMembers[0].healthGoal = "Maintain energy";
    body.familyMembers[0].healthConditions = ["Celiac disease"];
    body.familyMembers[1].id = loaded.body.members[1].id;
    const updated = response();
    saveFamily({ user: req.user, body: body.familyMembers[0] }, updated);
    assert.equal(updated.body.success, true);
    const reloaded = response();
    listFamily(req, reloaded);
    assert.equal(reloaded.body.members.length, 2);
    assert.equal(reloaded.body.members[0].name, "Updated");
    assert.equal(reloaded.body.members[0].dietary_type, "Vegan");
    assert.equal(reloaded.body.members[0].health_goal, "Maintain energy");
    assert.deepEqual(reloaded.body.members[0].health_conditions, ["Celiac disease"]);
    const switchedSingle = response();
    saveProfile({ user: req.user, body: { ...body, livingMode: "Single mode" } }, switchedSingle);
    const afterModeChange = response();
    listFamily(req, afterModeChange);
    assert.equal(afterModeChange.body.members.length, 2, "Profile mode changes must not remove records managed in Family");
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
