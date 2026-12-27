import assert from "node:assert/strict";
import { foodSwaps } from "../../src/services/foodSwaps.js";
import { isFoodSwapEligible } from "../../src/services/healthySwapEligibility.js";

const requiredCategories = ["Potato chips or crisps", "French fries", "Fried vegetable samosa", "Ice cream"];
for (const original of requiredCategories) {
  assert.ok(foodSwaps.some(swap => swap.original === original), `Expected a comparable recommendation for ${original}.`);
}

const vegetarian = foodSwaps.filter(swap => isFoodSwapEligible(swap, { dietary_type: "Vegetarian", allergies: [] }));
const vegan = foodSwaps.filter(swap => isFoodSwapEligible(swap, { dietary_type: "Vegan", allergies: [] }));
assert.ok(vegetarian.length > 0);
assert.ok(vegan.length > 0);
assert.equal(vegan.some(swap => swap.id === "mayo-dressing" || swap.id === "sweet-tea"), false);

const milkAllergy = foodSwaps.filter(swap => isFoodSwapEligible(swap, { dietary_type: "Vegetarian", allergies: ["milk"] }));
assert.equal(milkAllergy.some(swap => swap.id === "mayo-dressing" || swap.id === "sweet-tea"), false);
assert.equal(isFoodSwapEligible({ alternative: "Milk smoothie", ingredients: ["milk"], allergens: [], diets: ["Vegan"] }, { dietary_type: "Vegan", allergies: ["milk"] }), false);

const eggAllergy = foodSwaps.filter(swap => isFoodSwapEligible(swap, { dietary_type: "Vegan", allergies: ["egg"] }));
assert.ok(eggAllergy.every(swap => !/egg/i.test(`${swap.alternative} ${(swap.ingredients || []).join(" ")}`)));
const onionDislike = { ...foodSwaps[0], alternative: "Roasted onion crackers", ingredients: ["onion"] };
assert.equal(isFoodSwapEligible(onionDislike, { dietary_type: "Vegetarian", allergies: [], preferences: ["No onion"] }), false);

console.log("PASS: Food swaps include comparable snack alternatives and respect dietary, allergy and disliked ingredient rules");
