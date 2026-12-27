import test from "node:test";
import assert from "node:assert/strict";
import { findPhotoNutritionConcerns, findUnambiguousFoodRecord, getPhotoFoodSwaps } from "../../src/services/photoNutrition.js";
import { isFoodSwapEligible } from "../../src/services/healthySwapEligibility.js";
import { foodSwaps } from "../../src/services/foodSwaps.js";
import { readFile } from "node:fs/promises";

test("photo nutrient concerns use available selected USDA values and documented review thresholds", () => {
  assert.deepEqual(findPhotoNutritionConcerns({ sodium: 460, saturatedFat: 4, addedSugar: 10 }), [
    { key: "sodium", label: "Sodium", amount: 460, unit: "mg", threshold: 460 },
    { key: "saturatedFat", label: "Saturated fat", amount: 4, unit: "g", threshold: 4 },
    { key: "addedSugar", label: "Added sugar", amount: 10, unit: "g", threshold: 10 },
  ]);
  assert.deepEqual(findPhotoNutritionConcerns({ sodium: null, saturatedFat: 3.9, addedSugar: undefined }), []);
});

test("only exact or uniquely preparation-qualified USDA records are selected automatically", () => {
  const idli = { fdcId: 101, description: "Idli, steamed" };
  assert.equal(findUnambiguousFoodRecord("idli", [idli]), idli);
  assert.equal(findUnambiguousFoodRecord("masala dosa", [{ fdcId: 102, description: "Dosa, masala" }]).fdcId, 102);
  assert.equal(findUnambiguousFoodRecord("sambar", [{ fdcId: 105, description: "Sambar, vegetable stew" }]).fdcId, 105);
  assert.equal(findUnambiguousFoodRecord("idli", [idli, { fdcId: 103, description: "Idli" }]), null);
  assert.equal(findUnambiguousFoodRecord("idli", [{ fdcId: 104, description: "Idli with coconut chutney" }]), null);
});

test("photo swaps reuse the library and filter alternatives using saved profile restrictions", () => {
  assert.deepEqual(getPhotoFoodSwaps("potato chips", "sodium").map(swap => swap.id), ["salty-chips"]);
  assert.deepEqual(getPhotoFoodSwaps("instant noodles", "sodium").map(swap => swap.id), ["instant-noodles"]);
  const veganProfile = { dietary_type: "Vegan", allergies: ["dairy"], preferences: ["Diabetes", "High blood pressure"] };
  const teaSwap = getPhotoFoodSwaps("sweet tea", "addedSugar", veganProfile);
  assert.equal(teaSwap.some(swap => swap.id === "sweet-tea"), false);
  assert.equal(foodSwaps.every(swap => typeof isFoodSwapEligible(swap, veganProfile) === "boolean"), true);
  assert.equal(isFoodSwapEligible(foodSwaps.find(swap => swap.id === "mayo-dressing"), veganProfile), false);
});

test("photo workspace displays per-food results and omits food swaps from Nutrition", async () => {
  const photo = await readFile(new URL("../../src/components/PhotoNutritionResults.jsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../../src/App.css", import.meta.url), "utf8");
  assert.match(photo, /\/app\/nutrition\/search/);
  assert.match(photo, /\/app\/nutrition\/food\//);
  assert.match(photo, /scaleNutritionForGrams/);
  assert.match(photo, /Confirm|Combined nutrition/);
  assert.doesNotMatch(photo, /photo-swaps|Healthy food swaps|nutrition notes and alternatives/i);
  assert.match(app, /<PhotoNutritionResults foodNames=\{confirmedFoodNames\}/);
  assert.match(app, /<NutritionAnalysisWorkspace onMealSaved=\{refreshHistory\} onAnalysisChange=\{setCalculatedMeal\} \/>/);
  assert.match(app, /<div key=\{token\} hidden=\{route !== "nutrition"\}>[\s\S]*?<NutritionPage appErrors=\{appErrors\} active=\{route === "nutrition"\} \/>/);
  assert.match(app, /if \(!active\) return undefined;/);
  assert.doesNotMatch(app, /catch\(error\)\s*\{\s*if \(active\) setHistory\(\[\]\)/);
  assert.match(app, /route === "swaps" && <HealthySwapsPage \/>/);
  assert.match(css, /grid-template-columns:\s*minmax\(0, 0\.95fr\) minmax\(0, 1\.05fr\)/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*?\.image-analysis-layout\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/);
  assert.match(css, /\.photo-food-portion-controls\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/);
});
