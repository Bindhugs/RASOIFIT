import "./test-env-guard.js";
import { randomUUID } from "node:crypto";
import db from "../database/db.js";
import "../database/schema.js";
import { normalizeIngredient, recommendMeals, diagnoseMealRecommendations, explainUnavailableMeal, calculateRecipePrice, ingredientPriceCatalog } from "../algorithms/recommendation.js";
import { hashPassword, verifyPassword } from "../services/authService.js";
import {
  createPasswordResetToken,
  resetPassword,
  validatePasswordResetToken,
} from "../services/passwordResetService.js";
import { parseIngredientInput, uniqueIngredients } from "../../src/services/ingredients.js";
import { translate } from "../../src/i18n.js";
import { requestPasswordReset } from "../controllers/authController.js";

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(statusCode) { this.statusCode = statusCode; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function runTests() {
  let userId;
  try {
    const email = `reset-test-${randomUUID()}@example.com`;
    const originalHash = await hashPassword("OriginalPass123");
    const result = db.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(email, originalHash);
    userId = Number(result.lastInsertRowid);

    const token = createPasswordResetToken(userId);
    const storedToken = db.prepare("SELECT token_hash, expires_at, used_at FROM password_reset_tokens WHERE user_id = ?").get(userId);
    if (
      !storedToken ||
      storedToken.token_hash === token ||
      storedToken.token_hash.length !== 64 ||
      storedToken.expires_at <= Date.now() ||
      storedToken.used_at !== null
    ) {
      throw new Error("Reset token was not stored as a valid hash with an expiry.");
    }
    if (!validatePasswordResetToken(token)) throw new Error("New reset token was rejected.");
    if (!(await resetPassword(token, "NewPassword123"))) throw new Error("Password reset failed.");
    if (validatePasswordResetToken(token)) throw new Error("Reset token remained valid after use.");
    if (await resetPassword(token, "AnotherPassword123")) throw new Error("Reset token was reusable.");

    const updatedUser = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(userId);
    if (!(await verifyPassword("NewPassword123", updatedUser.password_hash))) {
      throw new Error("Reset password was not hashed with the existing authentication method.");
    }
    if (await verifyPassword("OriginalPass123", updatedUser.password_hash)) {
      throw new Error("Old password remained valid after password reset.");
    }
    console.log("PASS: Hashed, expiring, single-use password reset tokens");

    const emailKeys = ["SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASS", "MAIL_FROM", "APP_BASE_URL"];
    const previousEmailConfiguration = Object.fromEntries(emailKeys.map(key => [key, process.env[key]]));
    emailKeys.forEach(key => delete process.env[key]);
    const registeredRequest = createResponse();
    const unknownRequest = createResponse();
    await requestPasswordReset({ body: { email } }, registeredRequest);
    await requestPasswordReset({ body: { email: `unknown-${randomUUID()}@example.com` } }, unknownRequest);
    emailKeys.forEach(key => {
      if (previousEmailConfiguration[key] === undefined) delete process.env[key];
      else process.env[key] = previousEmailConfiguration[key];
    });
    if (
      registeredRequest.statusCode !== unknownRequest.statusCode ||
      registeredRequest.body.message !== unknownRequest.body.message ||
      registeredRequest.statusCode !== 503
    ) {
      throw new Error("Unconfigured password reset flow disclosed account existence.");
    }
    console.log("PASS: Password reset reports missing SMTP configuration without account enumeration");

    db.prepare("DELETE FROM password_reset_tokens WHERE user_id = ?").run(userId);
    const expiredToken = createPasswordResetToken(userId);
    db.prepare("UPDATE password_reset_tokens SET expires_at = ? WHERE user_id = ?").run(Date.now() - 1, userId);
    if (validatePasswordResetToken(expiredToken)) throw new Error("Expired reset token was accepted.");
    console.log("PASS: Expired password reset tokens are rejected");

    const input = parseIngredientInput("  TOMATOES, rice , ,  spinach  ");
    const unique = uniqueIngredients([...input, "rice"]);
    if (JSON.stringify(unique) !== JSON.stringify(["TOMATOES", "rice", "spinach"])) {
      throw new Error("Ingredient entry did not trim, split, or deduplicate values.");
    }
    if (JSON.stringify(uniqueIngredients(["Tomatoes", " tomato "])) !== JSON.stringify(["Tomatoes"])) {
      throw new Error("Plural and singular ingredient names were treated as duplicates.");
    }
    if (
      normalizeIngredient(" Tomatoes ") !== "tomato" ||
      normalizeIngredient("  EGGS ") !== "egg" ||
      normalizeIngredient("Rice") !== "rice"
    ) {
      throw new Error("Ingredient singular/plural or case normalization failed.");
    }

    const meals = recommendMeals({
      mealType: "breakfast",
      budget: 100,
      availableIngredients: ["  TOMATOES ", "Rice"],
    });
    const eggRice = meals.find(meal => meal.name === "Egg Rice");
    if (!eggRice || eggRice.missingIngredients.join(",") !== "egg") {
      throw new Error("Available ingredients were incorrectly reported as missing.");
    }
    if (!eggRice.score || eggRice.availableIngredients.join(",") !== "rice,tomato" || eggRice.optionalSubstitutions.length) {
      throw new Error("Recommendation ranking did not use normalized available ingredients.");
    }
    console.log("PASS: Ingredient entry and case/plural-insensitive meal matching");

    const tomatoGreens = recommendMeals({
      mealType: "breakfast",
      availableIngredients: [" TOMATOES ", "spinach"],
      dietaryType: "Vegetarian",
    }).find(meal => meal.name === "Masala Oats");
    const oatsOnly = recommendMeals({
      mealType: "breakfast",
      availableIngredients: ["oats"],
      dietaryType: "Vegetarian",
    }).find(meal => meal.name === "Masala Oats");
    if (
      !tomatoGreens ||
      tomatoGreens.availableIngredients.join(",") !== "tomato,spinach" ||
      tomatoGreens.missingIngredients.join(",") !== "oats" ||
      !oatsOnly ||
      oatsOnly.availableIngredients.join(",") !== "oats" ||
      oatsOnly.missingIngredients.join(",") !== "tomato,spinach"
    ) {
      throw new Error("Changing the available ingredients did not update recipe matches and missing ingredients.");
    }

    const bananaOnly = recommendMeals({
      mealType: "breakfast",
      availableIngredients: ["banana"],
      dietaryType: "Vegetarian",
    });
    const bananaOat = bananaOnly.find(meal => meal.name === "Banana Oat Porridge");
    if (
      !bananaOat ||
      bananaOat.missingIngredients.join(",") !== "oats,milk" ||
      bananaOnly[0]?.name !== "Yoghurt and Banana"
    ) {
      throw new Error("Inventory did not prioritize the best partial match or report accurate missing ingredients.");
    }
    const prioritizationOptions = { mealType: "breakfast", budget: 100, dietaryType: "Vegetarian" };
    const withInventory = recommendMeals({ ...prioritizationOptions, availableIngredients: ["oats", "tomato", "spinach"] });
    const withoutInventory = recommendMeals({ ...prioritizationOptions, availableIngredients: [] });
    if (!withInventory.length || withInventory[0].name !== "Masala Oats" || withInventory[0].score <= withoutInventory.find(meal => meal.name === "Masala Oats").score) {
      throw new Error("Available ingredients were not prioritized while keeping other suitable recipes eligible.");
    }
    if (recommendMeals({ ...prioritizationOptions, availableIngredients: ["oats"], availableIngredientsOnly: true }).some(meal => meal.name === "Masala Oats")) {
      throw new Error("Strict use-only-available mode included a recipe with missing ingredients.");
    }
    if (!recommendMeals({ ...prioritizationOptions, availableIngredients: ["oats", "tomato", "spinach"], availableIngredientsOnly: true }).some(meal => meal.name === "Masala Oats")) {
      throw new Error("Strict use-only-available mode excluded a fully stocked recipe.");
    }
    const budgetDiagnostics = diagnoseMealRecommendations({ mealType: "dinner", budget: 1, dietaryType: "Vegetarian" });
    const facilityDiagnostics = diagnoseMealRecommendations({ mealType: "breakfast", budget: 100, dietaryType: "Vegetarian" }, () => false);
    if (budgetDiagnostics.initial < 1 || budgetDiagnostics.afterBudget !== 0 || budgetDiagnostics.rejected.budget !== budgetDiagnostics.initial || !/budget/i.test(explainUnavailableMeal(budgetDiagnostics))) {
      throw new Error("Recommendation diagnostics did not identify budget rejections and report the real constraint.");
    }
    if (facilityDiagnostics.afterInventory < 1 || facilityDiagnostics.afterFacilities !== 0 || facilityDiagnostics.rejected.cookingFacilities !== facilityDiagnostics.afterInventory) {
      throw new Error("Recommendation diagnostics did not isolate cooking facility rejections.");
    }

    const fullBreakfastCatalogue = recommendMeals({ mealType: "breakfast", availableIngredients: [], dietaryType: "No specific preference", budget: 1000 });
    const breakfastNames = new Set(fullBreakfastCatalogue.map(meal => meal.name));
    for (const name of ["Steamed Idli with Sambar", "Rava Idli", "Rava Dosa", "Plain Dosa", "Masala Dosa", "Ragi Dosa", "Pesarattu", "Ven Pongal", "Vegetable Uttapam", "Puttu with Banana", "Appam with Coconut Milk", "Vegetable Upma", "Vegetable Sandwich", "Paneer Sandwich", "Ragi Porridge", "Vegetable Omelette"]) {
      if (!breakfastNames.has(name)) throw new Error(`Expanded planner catalogue is missing ${name}.`);
    }
    if (fullBreakfastCatalogue.length < 15) throw new Error("Breakfast catalogue does not provide enough rotation variety.");
    const lunchNames = new Set(recommendMeals({ mealType: "lunch", availableIngredients: [], dietaryType: "No specific preference", budget: 1000 }).map(meal => meal.name));
    const snackNames = new Set(recommendMeals({ mealType: "snacks", availableIngredients: [], dietaryType: "No specific preference", budget: 1000 }).map(meal => meal.name));
    const dinnerNames = new Set(recommendMeals({ mealType: "dinner", availableIngredients: [], dietaryType: "No specific preference", budget: 1000 }).map(meal => meal.name));
    for (const name of ["Rice and Sambar", "Curd Rice", "Lemon Rice", "Vegetable Pulao", "Rajma Rice", "Chapati with Vegetable Curry", "Paneer Rice Bowl", "Chicken Rice Bowl"]) {
      if (!lunchNames.has(name)) throw new Error(`Expanded lunch catalogue is missing ${name}.`);
    }
    for (const name of ["Roasted Channa", "Sprouts Chaat", "Chickpea Sundal", "Corn Chaat", "Peanut Chaat", "Fruit Bowl", "Boiled Eggs", "Yoghurt and Banana"]) {
      if (!snackNames.has(name)) throw new Error(`Expanded snack catalogue is missing ${name}.`);
    }
    for (const name of ["Chapati and Paneer Curry", "Chapati and Dal", "Millet Roti with Vegetable Curry", "Egg Curry with Rice", "Fish Curry with Rice", "Vegetable Khichdi", "Chole Rice", "Ready-to-eat Chickpea Salad", "Paneer Cucumber Bowl"]) {
      if (!dinnerNames.has(name)) throw new Error(`Expanded dinner catalogue is missing ${name}.`);
    }
    const vegetarianCatalogue = recommendMeals({ mealType: "dinner", availableIngredients: [], dietaryType: "Vegetarian", budget: 1000 });
    if (vegetarianCatalogue.some(meal => meal.ingredients.some(ingredient => ["chicken", "fish", "egg"].includes(ingredient)))) {
      throw new Error("A vegetarian recommendation included an animal ingredient.");
    }
    const peanutSafeSnacks = recommendMeals({ mealType: "snacks", availableIngredients: [], dietaryType: "No specific preference", allergies: ["peanut"], budget: 1000 });
    if (peanutSafeSnacks.some(meal => meal.ingredients.includes("peanut"))) throw new Error("A peanut allergy was not strictly excluded from planner recommendations.");
    const glutenSafeBreakfast = recommendMeals({ mealType: "breakfast", availableIngredients: [], dietaryType: "No specific preference", allergies: ["gluten"], budget: 1000 });
    if (glutenSafeBreakfast.some(meal => meal.ingredients.some(ingredient => ["wheat flour", "rava", "bread"].includes(ingredient)))) {
      throw new Error("A gluten allergy was not strictly excluded from wheat-based or unverifiable compound recipes.");
    }
    const price = calculateRecipePrice({ ingredientQuantities: { rice: 100, oil: 10 }, servings: 2 });
    if (price !== 4.3 || !Number.isFinite(ingredientPriceCatalog.rice)) throw new Error("Per-serving meal pricing did not use ingredient gram weights and the price catalogue.");

    const recipeCases = [
      { mealType: "breakfast", availableIngredients: ["potatoes", "onions"], recipeName: "Aloo Pyaaz Paratha" },
      { mealType: "breakfast", availableIngredients: ["gram flour", "onions"], recipeName: "Besan Onion Chilla" },
      { mealType: "snacks", availableIngredients: ["potato", "besan flour"], recipeName: "Aloo Besan Tikki" },
      { mealType: "lunch", availableIngredients: ["rice", "dal"], recipeName: "Dal Khichdi" },
      { mealType: "snacks", availableIngredients: ["tomato", "onion"], recipeName: "Tomato Onion Poha" },
      { mealType: "dinner", availableIngredients: ["tomato", "onion"], recipeName: "Tomato Onion Rice" },
      { mealType: "dinner", availableIngredients: ["oats", "palak"], recipeName: "Savory Spinach Oats" },
    ];
    for (const recipeCase of recipeCases) {
      const recipe = recommendMeals({
        ...recipeCase,
        dietaryType: "Vegetarian",
        budget: 100,
      }).find(item => item.name === recipeCase.recipeName);
      if (!recipe) {
        throw new Error(`${recipeCase.recipeName} was not recommended for ${recipeCase.availableIngredients.join(" and ")}.`);
      }
      if (
        !recipe.instructions.length ||
        recipe.ingredients.some(ingredient => !Number.isFinite(recipe.ingredientQuantities[ingredient]) || recipe.ingredientQuantities[ingredient] <= 0) ||
        !Number.isFinite(recipe.prepTime) ||
        !Number.isFinite(recipe.estimatedCost) ||
        !Number.isFinite(recipe.nutrition.calories)
      ) {
        throw new Error(`${recipe.name} is missing recipe, quantity, preparation, cost or nutrition data.`);
      }
      if (recipe.availableIngredients.length !== recipeCase.availableIngredients.length || !recipe.missingIngredients.length) {
        throw new Error(`${recipe.name} did not match the entered ingredients or accurately report remaining requirements.`);
      }
    }

    if (
      normalizeIngredient("Aloo") !== "potato" ||
      normalizeIngredient("potatoes") !== "potato" ||
      normalizeIngredient("Pyaaz") !== "onion" ||
      normalizeIngredient("chickpea flour") !== "besan flour" ||
      normalizeIngredient("besan") !== "besan flour" ||
      normalizeIngredient("rolled oats") !== "oats" ||
      normalizeIngredient("green chillies") !== "green chili"
    ) {
      throw new Error("Common Indian ingredient aliases or spelling variants were not normalized.");
    }

    const affordableParatha = recommendMeals({
      mealType: "breakfast",
      budget: 100,
      availableIngredients: ["potato", "onion"],
      dietaryType: "Vegetarian",
    }).find(meal => meal.name === "Aloo Pyaaz Paratha");
    const overBudgetParatha = recommendMeals({
      mealType: "breakfast",
      budget: 10,
      availableIngredients: ["potato", "onion"],
      dietaryType: "Vegetarian",
    }).find(meal => meal.name === "Aloo Pyaaz Paratha");
    const vegetarianEggRice = recommendMeals({
      mealType: "breakfast",
      availableIngredients: ["egg", "rice", "tomato"],
      dietaryType: "Vegetarian",
    }).find(meal => meal.name === "Egg Rice");
    const allergicPoha = recommendMeals({
      mealType: "snacks",
      availableIngredients: ["poha", "tomato", "onion"],
      allergies: ["peanut"],
      dietaryType: "Vegetarian",
    }).find(meal => meal.name === "Tomato Onion Poha");
    const glutenAllergicParatha = recommendMeals({
      mealType: "breakfast",
      availableIngredients: ["potato", "onion", "atta"],
      allergies: ["gluten"],
      dietaryType: "Vegetarian",
    }).find(meal => meal.name === "Aloo Pyaaz Paratha");
    const veganKadhi = recommendMeals({
      mealType: "dinner",
      availableIngredients: ["besan flour", "yogurt", "rice", "onion"],
      dietaryType: "Vegan",
    }).find(meal => meal.name === "Besan Kadhi with Rice");
    const nonVegetarianChicken = recommendMeals({
      mealType: "dinner",
      availableIngredients: ["chicken", "rice", "spinach"],
      dietaryType: "Non-vegetarian",
    }).find(meal => meal.name === "Chicken Rice Bowl");
    if (!affordableParatha || overBudgetParatha || vegetarianEggRice || allergicPoha || glutenAllergicParatha || veganKadhi || !nonVegetarianChicken) {
      throw new Error("Expanded recipes did not respect budget, dietary type or allergy filters.");
    }
    console.log("PASS: Indian recipe coverage across all meal categories, aliases, quantities, instructions, missing items, budget and dietary/allergy filters");

    const dairyRestricted = recommendMeals({
      mealType: "breakfast",
      availableIngredients: ["oats", "banana", "milk"],
      dietaryType: "Vegetarian",
      restrictions: ["Dairy-free"],
    });
    if (dairyRestricted.some(meal => meal.name === "Banana Oat Porridge")) {
      throw new Error("A dairy restriction was not applied to recommendations.");
    }

    const ordinaryGoal = recommendMeals({
      mealType: "breakfast",
      availableIngredients: ["oats"],
      dietaryType: "Vegetarian",
    }).find(meal => meal.name === "Masala Oats");
    const muscleGoal = recommendMeals({
      mealType: "breakfast",
      availableIngredients: ["oats"],
      dietaryType: "Vegetarian",
      healthGoal: "Muscle building",
    }).find(meal => meal.name === "Masala Oats");
    if (!ordinaryGoal || !muscleGoal || muscleGoal.score <= ordinaryGoal.score) {
      throw new Error("The health goal was not considered when ranking suitable meals.");
    }
    console.log("PASS: Current-ingredient recommendation changes, accurate missing items, restrictions and health-goal ranking");
    if (
      translate("Food planner", "kn") === "Food planner" ||
      translate("Family details", "hi") === "Family details" ||
      translate("Save settings", "ta") === "Save settings" ||
      translate("Aloo Pyaaz Paratha", "kn") === "Aloo Pyaaz Paratha" ||
      translate("Food image analysis", "hi") === "Food image analysis" ||
      translate("Nutrition summary", "ta") === "Nutrition summary"
      || translate("Food planner", "te") === "Food planner"
      || translate("Nutrition analysis", "te") === "Nutrition analysis"
      || translate("Change nickname", "te") === "Change nickname"
      || translate("Nutrition unavailable", "kn") === "Nutrition unavailable"
      || translate("Partial estimate", "ta") === "Partial estimate"
      || translate("earlier consumption records", "hi") === "earlier consumption records"
      || ["kn", "hi", "ta", "te"].some(language => [
        "How long would you like your meal plan?",
        "How long would you like your family meal plan?",
        "Generate family meal plans",
        "Add family profiles before generating individual meal plans.",
        "Personalize Assistant",
        "Customize Appearance",
        "Choose an avatar",
        "Save appearance",
        "Retry photo analysis",
        "Daily food diary",
      ].some(key => translate(key, language) === key))
    ) {
      throw new Error("A regional language is missing translations for key application UI.");
    }
    console.log("PASS: English, Kannada, Hindi, Tamil and Telugu application translations");

    const requiredComboChecks = [
      { mealType: "breakfast", availableIngredients: ["potato", "onion"], expect: "Aloo Pyaaz Paratha" },
      { mealType: "breakfast", availableIngredients: ["besan flour", "onion"], expect: "Besan Onion Chilla" },
      { mealType: "snacks", availableIngredients: ["potato", "besan flour"], expect: "Aloo Besan Tikki" },
      { mealType: "lunch", availableIngredients: ["rice", "dal"], expect: "Dal Rice Bowl" },
      { mealType: "dinner", availableIngredients: ["tomato", "onion"], expect: "Tomato Onion Rice" },
      { mealType: "breakfast", availableIngredients: ["oats", "spinach"], expect: "Masala Oats" },
      { mealType: "breakfast", availableIngredients: ["oats", "banana"], expect: "Banana Oat Porridge" },
      { mealType: "lunch", availableIngredients: ["spinach", "potato"], expect: "Spinach Potato Curry" },
    ];
    for (const check of requiredComboChecks) {
      const found = recommendMeals({ ...check, dietaryType: "Vegetarian", budget: 100 });
      if (!found.some(item => item.name === check.expect)) {
        throw new Error(`Expected ${check.expect} for ${check.availableIngredients.join(" + ")} (${check.mealType}).`);
      }
    }
    if (JSON.stringify(uniqueIngredients(["aloo", "potato", "onion"])) !== JSON.stringify(["aloo", "onion"])) {
      throw new Error("Frontend alias deduplication did not collapse aloo and potato.");
    }
    console.log("PASS: All 8 required ingredient combinations and alias deduplication");
  } finally {
    if (userId) db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    db.close();
  }
}

runTests().catch(error => {
  console.error("TEST FAILED:", error.message);
  process.exitCode = 1;
});
