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
  "potato": { calories: 77, protein: 2, carbs: 17.5, fats: 0.1, fibre: 2.2, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 4 },
  "onion": { calories: 40, protein: 1.1, carbs: 9.3, fats: 0.1, fibre: 1.7, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 4 },
  "besan flour": { calories: 387, protein: 22.4, carbs: 57.8, fats: 6.7, fibre: 10.8, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 12 },
  "wheat flour": { calories: 340, protein: 13.2, carbs: 72, fats: 2.5, fibre: 10.7, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 8 },
  "oil": { calories: 884, protein: 0, carbs: 0, fats: 100, fibre: 0, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 1 },
  "salt": { calories: 0, protein: 0, carbs: 0, fats: 0, fibre: 0, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 0.1 },
  "water": { calories: 0, protein: 0, carbs: 0, fats: 0, fibre: 0, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 0 },
  "cumin": { calories: 375, protein: 17.8, carbs: 44.2, fats: 22.3, fibre: 10.5, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 1 },
  "turmeric": { calories: 312, protein: 9.7, carbs: 67.1, fats: 3.3, fibre: 22.7, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 1 },
  "chili powder": { calories: 282, protein: 13.5, carbs: 49.7, fats: 14.3, fibre: 34.8, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 1 },
  "green chili": { calories: 40, protein: 2, carbs: 9, fats: 0.2, fibre: 1.5, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 2 },
  "coriander leaves": { calories: 23, protein: 2.1, carbs: 3.7, fats: 0.5, fibre: 2.8, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 2 },
  "yogurt": { calories: 61, protein: 3.5, carbs: 4.7, fats: 3.3, fibre: 0, diet: ["Vegetarian", "Eggetarian"], cost: 5 },
  "poha": { calories: 350, protein: 6.7, carbs: 78, fats: 1, fibre: 1.5, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 6 },
  "peanut": { calories: 567, protein: 25.8, carbs: 16.1, fats: 49.2, fibre: 8.5, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 10 },
  "mustard seeds": { calories: 508, protein: 26, carbs: 28, fats: 36, fibre: 12, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 4 },
  "curry leaves": { calories: 108, protein: 6.1, carbs: 18.7, fats: 1, fibre: 6.4, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 2 },
  "lemon": { calories: 29, protein: 1.1, carbs: 9.3, fats: 0.3, fibre: 2.8, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 2 },
  "garlic": { calories: 149, protein: 6.4, carbs: 33, fats: 0.5, fibre: 2.1, diet: ["Vegan", "Vegetarian", "Eggetarian", "Non-vegetarian"], cost: 2 },
};

const ingredientAliases = new Map([
  ["aloo", "potato"],
  ["besan", "besan flour"],
  ["gram flour", "besan flour"],
  ["chickpea flour", "besan flour"],
  ["atta", "wheat flour"],
  ["whole wheat flour", "wheat flour"],
  ["pyaaz", "onion"],
  ["pyaz", "onion"],
  ["tamatar", "tomato"],
  ["palak", "spinach"],
  ["chawal", "rice"],
  ["oat", "oats"],
  ["rolled oats", "oats"],
  ["lentil", "dal"],
  ["red lentil", "dal"],
  ["toor dal", "dal"],
  ["masoor dal", "dal"],
  ["dahi", "yogurt"],
  ["curd", "yogurt"],
  ["cooking oil", "oil"],
  ["cumin seeds", "cumin"],
  ["jeera", "cumin"],
  ["haldi", "turmeric"],
  ["chili powder", "chili powder"],
  ["chilli powder", "chili powder"],
  ["red chili powder", "chili powder"],
  ["red chilli powder", "chili powder"],
  ["green chilli", "green chili"],
  ["green chilies", "green chili"],
  ["green chillies", "green chili"],
  ["cilantro", "coriander leaves"],
  ["coriander", "coriander leaves"],
  ["mustard seed", "mustard seeds"],
  ["flattened rice", "poha"],
  ["groundnut", "peanut"],
  ["groundnuts", "peanut"],
  ["nimbu", "lemon"],
]);

function createRecipe(name, type, ingredientQuantities, prepTime, cost, instructions) {
  return {
    name,
    type,
    ingredients: Object.keys(ingredientQuantities),
    ingredientQuantities,
    servings: 2,
    prepTime,
    cost,
    instructions,
  };
}

const recipeCatalog = [
  createRecipe("Masala Oats", ["breakfast", "lunch", "snacks"], { oats: 60, tomato: 80, spinach: 40 }, 15, 19, [
    "Toast the oats in a dry pan for 2 minutes.",
    "Cook the tomato and spinach with a splash of water until softened.",
    "Stir in the oats and simmer until creamy.",
  ]),
  createRecipe("Dal Rice Bowl", ["lunch", "dinner"], { dal: 80, rice: 100, tomato: 60, spinach: 40 }, 30, 25, [
    "Rinse the dal and rice, then cook until tender.",
    "Simmer the tomato and spinach with the cooked dal.",
    "Serve the dal over the rice.",
  ]),
  createRecipe("Paneer Spinach Bowl", ["lunch", "dinner"], { paneer: 100, spinach: 75, tomato: 75 }, 25, 29, [
    "Cook the tomato until soft.",
    "Add spinach and cook until wilted, then fold in paneer.",
    "Simmer until hot and serve.",
  ]),
  createRecipe("Egg Rice", ["breakfast", "lunch", "dinner"], { egg: 100, rice: 120, tomato: 60 }, 20, 19, [
    "Cook the rice until tender.",
    "Scramble the egg in a pan and add the tomato.",
    "Fold in the rice and cook until hot.",
  ]),
  createRecipe("Chicken Rice Bowl", ["lunch", "dinner"], { chicken: 150, rice: 120, spinach: 50 }, 35, 37, [
    "Cook the rice until tender.",
    "Cook the chicken thoroughly in a pan.",
    "Add spinach and serve with the rice.",
  ]),
  createRecipe("Banana Oat Porridge", ["breakfast", "snacks"], { oats: 50, milk: 200, banana: 100 }, 10, 23, [
    "Simmer the oats in milk until soft.",
    "Slice the banana and stir half into the porridge.",
    "Top with the remaining banana and serve warm.",
  ]),
  createRecipe("Aloo Pyaaz Paratha", ["breakfast", "lunch"], {
    potato: 180, onion: 60, "wheat flour": 160, cumin: 2, "chili powder": 1, salt: 3, oil: 12, water: 70,
  }, 30, 28, [
    "Boil and mash the potato, then mix with onion, cumin, chili powder and salt.",
    "Knead the wheat flour with water and divide into portions.",
    "Fill each portion with the potato mixture, roll gently and cook on a hot pan with oil.",
  ]),
  createRecipe("Besan Onion Chilla", ["breakfast", "snacks"], {
    "besan flour": 100, onion: 60, "green chili": 5, "coriander leaves": 8, cumin: 2, turmeric: 1, salt: 3, oil: 10, water: 120,
  }, 20, 20, [
    "Whisk the besan flour with water, cumin, turmeric and salt into a smooth batter.",
    "Stir in the onion, green chili and coriander leaves.",
    "Spread a ladle of batter on a lightly oiled pan and cook both sides until golden.",
  ]),
  createRecipe("Aloo Besan Tikki", ["snacks"], {
    potato: 250, "besan flour": 45, onion: 40, cumin: 2, "chili powder": 1, turmeric: 1, salt: 3, oil: 15,
  }, 25, 22, [
    "Boil, peel and mash the potato.",
    "Mix with besan flour, onion, cumin, chili powder, turmeric and salt.",
    "Shape into small patties and pan-cook with oil until crisp on both sides.",
  ]),
  createRecipe("Potato Onion Curry", ["lunch", "dinner"], {
    potato: 300, onion: 100, tomato: 100, cumin: 2, turmeric: 1, "chili powder": 1, salt: 3, oil: 10, water: 100,
  }, 30, 28, [
    "Heat the oil and toast the cumin briefly.",
    "Cook the onion and tomato with turmeric and chili powder until soft.",
    "Add diced potato, salt and water; cover and simmer until the potato is tender.",
  ]),
  createRecipe("Besan Kadhi with Rice", ["lunch", "dinner"], {
    "besan flour": 45, yogurt: 150, rice: 120, onion: 40, cumin: 2, turmeric: 1, salt: 3, oil: 8, water: 250,
  }, 35, 35, [
    "Rinse and cook the rice until tender.",
    "Whisk the besan flour, yogurt, turmeric and water until smooth.",
    "Cook the onion and cumin in oil, add the besan mixture and simmer while stirring until thick; season and serve with rice.",
  ]),
  createRecipe("Dal Khichdi", ["lunch", "dinner"], {
    rice: 90, dal: 90, potato: 80, tomato: 60, onion: 40, turmeric: 1, cumin: 2, salt: 3, oil: 8, water: 400,
  }, 35, 32, [
    "Rinse the rice and dal and dice the potato, tomato and onion.",
    "Cook everything with turmeric, cumin, salt, oil and water until soft and porridge-like.",
    "Rest for 5 minutes, stir and serve warm.",
  ]),
  createRecipe("Tomato Onion Poha", ["breakfast", "snacks"], {
    poha: 120, onion: 50, tomato: 75, peanut: 15, "mustard seeds": 2, "curry leaves": 2, turmeric: 1, salt: 3, oil: 8, lemon: 8,
  }, 20, 30, [
    "Rinse the poha briefly and drain it.",
    "Toast the mustard seeds and curry leaves in oil, then cook the onion and tomato with turmeric and salt.",
    "Fold in the poha and peanuts, warm through and finish with lemon.",
  ]),
  createRecipe("Spinach Potato Curry", ["lunch", "dinner"], {
    spinach: 120, potato: 220, onion: 60, tomato: 80, cumin: 2, turmeric: 1, "chili powder": 1, salt: 3, oil: 8,
  }, 30, 30, [
    "Cook the cumin and onion in oil until fragrant.",
    "Add tomato, turmeric and chili powder and cook until soft.",
    "Add diced potato and a little water; simmer until tender, then fold in spinach until wilted.",
  ]),
  createRecipe("Aloo Chaat", ["snacks"], {
    potato: 250, onion: 40, tomato: 60, "coriander leaves": 15, lemon: 12, "green chili": 4, cumin: 2, "chili powder": 1, salt: 3,
  }, 20, 22, [
    "Boil the potato until tender, cool slightly and cut into cubes.",
    "Toss with onion, tomato, coriander leaves and green chili.",
    "Season with lemon, cumin, chili powder and salt; serve immediately.",
  ]),
  createRecipe("Tomato Onion Rice", ["lunch", "dinner"], {
    rice: 160, tomato: 100, onion: 80, garlic: 6, cumin: 2, salt: 3, oil: 8, water: 300,
  }, 25, 28, [
    "Rinse and cook the rice until tender.",
    "Cook cumin, garlic and onion in oil, then add tomato and salt.",
    "Fold in the rice and cook together for 2 minutes.",
  ]),
  createRecipe("Savory Spinach Oats", ["breakfast", "dinner", "snacks"], {
    oats: 60, spinach: 70, onion: 35, tomato: 50, cumin: 2, "green chili": 3, salt: 2, oil: 5, water: 180,
  }, 18, 19, [
    "Cook the cumin and onion in oil until softened.",
    "Add tomato, green chili and spinach and cook until the spinach wilts.",
    "Stir in the oats, salt and water and simmer until thick.",
  ]),
];

export function normalizeIngredient(value) {
  const raw = String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
  if (!raw) return "";
  if (ingredientAliases.has(raw)) return ingredientAliases.get(raw);

  const words = raw.split(" ");
  const last = words[words.length - 1];
  if (last.length > 3) {
    if (/ies$/.test(last)) words[words.length - 1] = `${last.slice(0, -3)}y`;
    else if (/(ches|shes|xes|zes|sses|oes)$/.test(last)) words[words.length - 1] = last.slice(0, -2);
    else if (/s$/.test(last) && !/ss$/.test(last)) words[words.length - 1] = last.slice(0, -1);
  }
  const normalized = words.join(" ");
  return ingredientAliases.get(normalized) || normalized;
}

function normalize(value) {
  return normalizeIngredient(value);
}

const ingredientGroups = [
  ["dairy", "milk", "paneer", "cheese", "yogurt", "butter", "cream"],
  ["egg", "eggs"],
  ["peanut", "peanuts"],
  ["tree nut", "almond", "cashew", "walnut", "pistachio", "hazelnut"],
  ["gluten", "wheat", "barley", "rye"],
];

function ingredientsOverlap(left, right) {
  const first = normalize(left);
  const second = normalize(right);
  if (!first || !second) return false;
  if (first === second) return true;
  const firstTokens = first.split(" ");
  const secondTokens = second.split(" ");
  if (firstTokens.some(token => secondTokens.includes(token))) return true;
  return ingredientGroups.some(group => {
    const matchesGroup = value => group.some(item => {
      const normalizedItem = normalize(item);
      return value === normalizedItem || value.split(" ").includes(normalizedItem);
    });
    return matchesGroup(first) && matchesGroup(second);
  });
}

export function excludeAllergens(recipe, allergies = []) {
  return !recipe.ingredients.some(item => allergies.some(allergy => ingredientsOverlap(item, allergy)));
}

export function isDietCompatible(recipe, dietaryType) {
  const diet = normalize(dietaryType);
  if (!diet) return true;
  if (diet === "vegan") return recipe.ingredients.every(item => nutritionDataset[item]?.diet.includes("Vegan"));
  if (diet === "vegetarian") return recipe.ingredients.every(item => ["Vegetarian", "Vegan"].some(v => nutritionDataset[item]?.diet.includes(v)));
  if (diet === "eggetarian") return recipe.ingredients.every(item => ["Vegan", "Vegetarian", "Eggetarian"].some(v => nutritionDataset[item]?.diet.includes(v)));
  if (diet === "non-vegetarian") return recipe.ingredients.every(item => Boolean(nutritionDataset[item]));
  if (diet === "jain") return recipe.ingredients.every(item => !/\b(onion|garlic|potato|carrot|beet(?:root)?|radish|turnip|yam|sweet potato)\b/i.test(item));
  if (diet === "no specific preference") return true;
  return false;
}

export function findFoodWarnings(ingredients, { dietaryType = "", allergies = [], restrictions = [] } = {}) {
  const warnings = [];
  for (const ingredient of ingredients) {
    const allergy = allergies.find(item => ingredientsOverlap(ingredient, item));
    const restriction = restrictions.find(item => restrictionBlocksIngredient(ingredient, item));
    if (allergy) warnings.push(`${ingredient} may conflict with your ${allergy} allergy.`);
    if (restriction) warnings.push(`${ingredient} may conflict with your ${restriction} restriction.`);
    const key = normalizeIngredient(ingredient);
    const known = nutritionDataset[key];
    const animal = /\b(gelatin|ghee|lard|fish|seafood|beef|pork|mutton|meat|shrimp|prawn|chicken)\b/i.test(ingredient);
    const honey = /\bhoney\b/i.test(ingredient);
    const egg = /\beggs?\b/i.test(ingredient);
    const dairy = /\b(butter|cream|cheese|ghee|milk|paneer|yogurt|curd)\b/i.test(ingredient);
    const diet = normalize(dietaryType);
    if ((diet === "vegan" && (animal || honey || dairy || egg || (known && !known.diet.includes("Vegan")))) ||
        (diet === "vegetarian" && (animal || egg)) ||
        (diet === "eggetarian" && animal) ||
        (diet === "jain" && /\b(onion|garlic|potato|carrot|beet(?:root)?|radish|turnip|yam|sweet potato)\b/i.test(ingredient))) {
      warnings.push(`${ingredient} may not fit your ${dietaryType} preference.`);
    }
  }
  return [...new Set(warnings)];
}

function restrictionBlocksIngredient(ingredient, restriction) {
  const value = normalize(restriction);
  if (!value) return false;
  const direct = value
    .replace(/^(no|avoid|exclude|without)\s+/, "")
    .replace(/[- ]free(?:\s+diet)?$/, "");
  return ingredientsOverlap(ingredient, direct);
}

function healthGoalBonus(goal, nutrition) {
  const value = normalize(goal);
  if (value.includes("weight loss")) return nutrition.fibre * 0.3 - nutrition.calories * 0.01;
  if (value.includes("weight gain")) return nutrition.calories * 0.02;
  if (value.includes("muscle building") || value.includes("strength")) return nutrition.protein * 0.8;
  return 0;
}

function livingArrangementBonus(livingArrangement, prepTime) {
  const arrangement = normalize(livingArrangement);
  if ((arrangement === "hostel" || arrangement === "pg") && Number(prepTime) <= 20) {
    return 3;
  }
  return 0;
}

export function recommendMeals({
  mealType = "breakfast",
  budget = 100,
  availableIngredients = [],
  allergies = [],
  restrictions = [],
  dietaryType = "",
  healthGoal = "",
  livingArrangement = "",
}) {
  const available = new Set(availableIngredients.map(normalize).filter(Boolean));
  return recipeCatalog
    .filter(recipe => recipe.type.some(type => normalize(type) === normalize(mealType)))
    .filter(recipe => recipe.cost <= Number(budget))
    .filter(recipe => excludeAllergens(recipe, allergies))
    .filter(recipe => isDietCompatible(recipe, dietaryType))
    .filter(recipe => !recipe.ingredients.some(item => restrictions.some(restriction => restrictionBlocksIngredient(item, restriction))))
    .map(recipe => {
      const availableForRecipe = recipe.ingredients.filter(item => available.has(normalize(item)));
      const missingIngredients = recipe.ingredients.filter(item => !available.has(normalize(item)));
      const matchRate = recipe.ingredients.length ? availableForRecipe.length / recipe.ingredients.length : 0;
      const budgetFit = 1 - Math.min(recipe.cost / Math.max(Number(budget), 1), 1);
      const nutrition = recipe.ingredients.reduce((total, item) => {
        const n = nutritionDataset[item];
        if (!n) return total;
        const quantity = recipe.ingredientQuantities[item] || 0;
        const servingCount = Math.max(recipe.servings || 1, 1);
        Object.keys(total).forEach(key => { total[key] += n[key] * quantity / 100 / servingCount; });
        return total;
      }, { calories: 0, protein: 0, carbs: 0, fats: 0, fibre: 0 });
      return {
        ...recipe,
        mealType: recipe.type,
        estimatedCost: recipe.cost,
        availableIngredients: availableForRecipe,
        missingIngredients,
        optionalSubstitutions: recipe.optionalSubstitutions || [],
        nutrition: Object.fromEntries(Object.entries(nutrition).map(([k, v]) => [k, Math.round(v * 10) / 10])),
        score: Math.round((matchRate * 60 + budgetFit * 25 + (recipe.ingredients.length >= 3 ? 10 : 5) + healthGoalBonus(healthGoal, nutrition) + livingArrangementBonus(livingArrangement, recipe.prepTime)) * 10) / 10,
      };
    })
    .filter(recipe => {
      const staples = new Set(["water", "salt", "oil", "cumin", "turmeric", "chili powder", "green chili", "coriander leaves", "curry leaves"]);
      const core = recipe.ingredients.filter(item => !staples.has(item));
      return core.length && core.filter(item => available.has(normalize(item))).length >= Math.ceil(core.length / 3);
    })
    .sort((a, b) => b.score - a.score);
}

const ANALYZABLE_FOODS = [
  "oats", "milk", "egg", "chicken", "rice", "dal", "paneer",
  "tomato", "spinach", "banana", "potato", "onion", "besan flour",
  "wheat flour", "yogurt", "poha", "peanut",
];

function isFoodDietCompatible(foodKey, dietaryType) {
  const entry = nutritionDataset[foodKey];
  if (!entry) return false;
  const diet = normalize(dietaryType);
  if (!diet) return true;
  if (diet === "vegan") return entry.diet.includes("Vegan");
  if (diet === "vegetarian") return entry.diet.includes("Vegetarian") || entry.diet.includes("Vegan");
  if (diet === "eggetarian") return entry.diet.includes("Vegan") || entry.diet.includes("Vegetarian") || entry.diet.includes("Eggetarian");
  return true;
}

export function getAnalyzableFoods() {
  return [...ANALYZABLE_FOODS];
}

export function suggestAlternatives(foodName, { dietaryType = "", allergies = [], restrictions = [] } = {}) {
  const current = normalizeIngredient(foodName);
  const currentData = nutritionDataset[current];
  if (!currentData) return [];

  return ANALYZABLE_FOODS
    .filter(item => item !== current)
    .filter(item => isFoodDietCompatible(item, dietaryType))
    .filter(item => !allergies.some(allergy => ingredientsOverlap(item, allergy)))
    .filter(item => !restrictions.some(restriction => restrictionBlocksIngredient(item, restriction)))
    .map(item => {
      const data = nutritionDataset[item];
      let reason = "Balanced everyday option";
      if (data.protein > currentData.protein + 3) reason = "Higher protein per 100 g";
      else if (data.fibre > currentData.fibre + 1.5) reason = "Higher fibre per 100 g";
      else if (data.calories < currentData.calories - 30) reason = "Lower calorie per 100 g";
      return {
        name: item,
        calories: data.calories,
        protein: data.protein,
        reason,
      };
    })
    .sort((a, b) => b.protein - a.protein)
    .slice(0, 3);
}

export function analyzeNutrition(foodName, portionGrams = 100) {
  const item = normalizeIngredient(foodName);
  const data = nutritionDataset[item];
  const grams = Number(portionGrams);
  if (!data || !Number.isFinite(grams) || grams <= 0 || grams > 10000) return null;
  const multiplier = grams / 100;
  const nutrition = {
    calories: data.calories * multiplier,
    protein: data.protein * multiplier,
    carbs: data.carbs * multiplier,
    fats: data.fats * multiplier,
    fibre: data.fibre * multiplier,
  };
  return Object.fromEntries(Object.entries(nutrition).map(([k, v]) => [k, Math.round(v * 10) / 10]));
}
