import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  addBlankMealEntry,
  isMealEntryReady,
  parseMealText,
  removeMealEntry,
  updateMealEntry,
} from "../../src/services/mealTextParser.js";
import { lookupConfirmedFoods } from "../../src/services/manualFoodEntries.js";

test("meal text parser extracts multiple Indian foods, numeric and word quantities", () => {
  const entries = parseMealText("2 idlis, 1 bowl sambar, 1 cup curd");
  assert.deepEqual(entries.map(({ foodName, quantity, unit }) => ({ foodName, quantity, unit })), [
    { foodName: "idli", quantity: "2", unit: "item" },
    { foodName: "sambar", quantity: "1", unit: "bowl" },
    { foodName: "curd", quantity: "1", unit: "cup" },
  ]);
  const natural = parseMealText("I had two dosas, one bowl of sambar and a glass of milk.");
  assert.deepEqual(natural.map(entry => [entry.foodName, entry.quantity, entry.unit]), [
    ["dosa", "2", "item"], ["sambar", "1", "bowl"], ["milk", "1", "glass"],
  ]);
  assert.deepEqual(parseMealText("50 g rice").map(entry => [entry.foodName, entry.quantity, entry.unit]), [["rice", "50", "g"]]);
});

test("ambiguous quantities remain empty and need user review", () => {
  const [entry] = parseMealText("some rice");
  assert.equal(entry.foodName, "rice");
  assert.equal(entry.quantity, "");
  assert.equal(entry.needsReview, true);
  assert.equal(isMealEntryReady(entry), false);
});

test("meal entries can be edited, removed and extended", () => {
  let entries = parseMealText("2 idlis");
  entries = updateMealEntry(entries, 0, { foodName: "idli", quantity: "3", unit: "piece" });
  entries = addBlankMealEntry(entries);
  assert.equal(isMealEntryReady(entries[0]), true);
  assert.equal(entries.length, 2);
  assert.deepEqual(removeMealEntry(entries, 1), [entries[0]]);
});

test("photo-confirmed and text-confirmed names use the same independent USDA lookup path", async () => {
  const searched = [];
  const search = async query => {
    searched.push(query);
    return { foods: [{ fdcId: query.toLowerCase() === "idli" ? 101 : 202, description: query, dataType: "Survey (FNDDS)" }] };
  };
  const photoMatches = await lookupConfirmedFoods(["Idli", "Sambar"], search);
  const textEntries = parseMealText("2 idlis, 1 bowl sambar");
  const textMatches = await lookupConfirmedFoods(textEntries.map(entry => entry.foodName), search);
  assert.deepEqual(searched, ["Idli", "Sambar", "idli", "sambar"]);
  assert.deepEqual(photoMatches.map(match => match.foods[0].fdcId), [101, 202]);
  assert.deepEqual(textMatches.map(match => match.foods[0].fdcId), [101, 202]);
});

test("nutrition page places photo analysis, text meal analysis, then summary", async () => {
  const source = await readFile(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../../src/App.css", import.meta.url), "utf8");
  const nutritionPage = source.slice(source.indexOf("function NutritionPage"), source.indexOf("function formatUtcTimestamp"));
  const workspace = await readFile(new URL("../../src/components/NutritionAnalysisWorkspace.jsx", import.meta.url), "utf8");
  const photo = nutritionPage.indexOf("id=\"food-image-title\"");
  const meal = nutritionPage.indexOf("<NutritionAnalysisWorkspace");
  const summary = nutritionPage.indexOf("id=\"nutrition-summary-title\"");
  assert(photo >= 0 && meal > photo && summary > meal);
  assert.match(workspace, /\[\.\.\.initialFoodNames, \.\.\.textConfirmedEntries\.map/);
  assert.match(workspace, /lookupConfirmedFoods\(JSON\.parse\(detectedKey\)/);
  assert.match(styles, /@media \(max-width: 640px\)[\s\S]*?\.text-meal-row/);
});
