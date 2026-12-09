export const nutritionDataset = {
  "oats": { calories: 389, protein: 16.9, carbs: 66.3, fats: 6.9, fibre: 10.6, diet: ["Vegan", "Vegetarian", "Eggetarian"], cost: 12 },
  "milk": { calories: 61, protein: 3.2, carbs: 4.8, fats: 3.3, fibre: 0, diet: ["Vegetarian", "Eggetarian"], cost: 5 },
  "egg": { calories: 155, protein: 13, carbs: 1.1, fats: 11, fibre: 0, diet: ["Eggetarian", "Non-vegetarian"], cost: 8 },
  "chicken": { calories: 165, protein: 31, carbs: 0, fats: 3.6, fibre: 0, diet: ["Non-vegetarian"], cost: 25 },
  "rice": { calories: 130, protein: 2.7, carbs: 28.2, fats: 0.3, fibre: 0.4, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 8 },
  "dal": { calories: 116, protein: 9, carbs: 20.4, fats: 0.4, fibre: 7.9, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 10 },
  "paneer": { calories: 265, protein: 18.3, carbs: 1.2, fats: 20.8, fibre: 0, diet: ["Vegetarian", "Eggetarian"], cost: 22 },
  "tomato": { calories: 18, protein: 0.9, carbs: 3.9, fats: 0.2, fibre: 1.2, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 3 },
  "spinach": { calories: 23, protein: 2.9, carbs: 3.6, fats: 0.4, fibre: 2.2, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 4 },
  "banana": { calories: 89, protein: 1.1, carbs: 22.8, fats: 0.3, fibre: 2.6, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 6 },
};

const recipeCatalog = [
  { name: "Masala Oats", type: ["breakfast", "lunch", "snacks"], ingredients: ["oats", "tomato", "spinach"], prepTime: 15, cost: 19 },
  { name: "Dal Rice Bowl", type: ["lunch", "dinner"], ingredients: ["dal", "rice", "tomato", "spinach"], prepTime: 30, cost: 25 },
  { name: "Paneer Spinach Bowl", type: ["lunch", "dinner"], ingredients: ["paneer", "spinach", "tomato"], prepTime: 25, cost: 29 },
  { name: "Egg Rice", type: ["breakfast", "lunch", "dinner"], ingredients: ["egg", "rice", "tomato"], prepTime: 20, cost: 19 },
  { name: "Chicken Rice Bowl", type: ["lunch", "dinner"], ingredients: ["chicken", "rice", "spinach"], prepTime: 35, cost: 37 },
  { name: "Banana Oat Porridge", type: ["breakfast", "snacks"], ingredients: ["oats", "milk", "banana"], prepTime: 10, cost: 23 },
];

function normalize(value) {
  return String(value || "").toLowerCase().trim();
}

export function excludeAllergens(recipe, allergies = []) {
  const blocked = allergies.map(normalize).filter(Boolean);
  return !recipe.ingredients.some(item => blocked.some(allergy => item.includes(allergy) || allergy.includes(item)));
}

export function isDietCompatible(recipe, dietaryType) {
  const diet = normalize(dietaryType);
  if (!diet) return true;
  if (diet === "vegan") return recipe.ingredients.every(item => nutritionDataset[item]?.diet.includes("Vegan"));
  if (diet === "vegetarian") return recipe.ingredients.every(item => ["Vegetarian", "Vegan"].some(v => nutritionDataset[item]?.diet.includes(v)));
  if (diet === "eggetarian") return recipe.ingredients.every(item => ["Vegan", "Vegetarian", "Eggetarian"].some(v => nutritionDataset[item]?.diet.includes(v)));
  return true;
}

export function recommendMeals({ mealType = "breakfast", budget = 100, availableIngredients = [], allergies = [], dietaryType = "" }) {
  const available = availableIngredients.map(normalize);
  return recipeCatalog
    .filter(recipe => recipe.type.includes(normalize(mealType)))
    .filter(recipe => recipe.cost <= Number(budget))
    .filter(recipe => excludeAllergens(recipe, allergies))
    .filter(recipe => isDietCompatible(recipe, dietaryType))
    .map(recipe => {
      const matched = recipe.ingredients.filter(item => available.includes(item)).length;
      const matchRate = recipe.ingredients.length ? matched / recipe.ingredients.length : 0;
      const budgetFit = 1 - Math.min(recipe.cost / Math.max(Number(budget), 1), 1);
      const nutrition = recipe.ingredients.reduce((total, item) => {
        const n = nutritionDataset[item];
        if (!n) return total;
        Object.keys(n).filter(k => ["calories", "protein", "carbs", "fats", "fibre"].includes(k)).forEach(k => { total[k] += n[k] * 0.5; });
        return total;
      }, { calories: 0, protein: 0, carbs: 0, fats: 0, fibre: 0 });
      return {
        ...recipe,
        estimatedCost: recipe.cost,
        nutrition: Object.fromEntries(Object.entries(nutrition).map(([k, v]) => [k, Math.round(v * 10) / 10])),
        score: Math.round((matchRate * 60 + budgetFit * 25 + (recipe.ingredients.length >= 3 ? 10 : 5)) * 10) / 10,
        substitutions: recipe.ingredients.filter(item => !available.includes(item)).slice(0, 2),
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function analyzeNutrition(foodName, portionGrams = 100) {
  const item = String(foodName || "").toLowerCase().trim();
  const data = nutritionDataset[item];
  if (!data) return null;
  const multiplier = Number(portionGrams) / 100;
  const nutrition = {
    calories: data.calories * multiplier,
    protein: data.protein * multiplier,
    carbs: data.carbs * multiplier,
    fats: data.fats * multiplier,
    fibre: data.fibre * multiplier,
  };
  return Object.fromEntries(Object.entries(nutrition).map(([k, v]) => [k, Math.round(v * 10) / 10]));
}
