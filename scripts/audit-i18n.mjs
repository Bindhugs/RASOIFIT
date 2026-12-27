import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { translate, supportedLanguages } from "../src/i18n.js";

const require = createRequire(import.meta.url);
const { parse } = require("@babel/parser");
const projectRoot = path.resolve(import.meta.dirname, "..");
const sourceRoot = path.join(projectRoot, "src");
const intentional = new Set(["RASOIFIT", "USDA", "Gemini", "AI", "JPEG", "PNG", "WebP", "BMI", "g", "kcal", "Calories", "Protein", "Fat", "Fibre", "Sugar", "PG"]);
// Finite runtime values passed through t(value) in navigation, profile, theme,
// nutrition, meal-status, and assistant-avatar controls. These are checked in
// addition to literal t("...") calls so data-driven UI labels cannot fall back.
const dynamicRuntimeKeys = [
  "Dashboard", "Food planner", "Nutrition", "Healthy food swaps", "Meal history", "Family", "Family meals", "Food assistant", "My profile", "Settings",
  "Vegetarian", "Non-vegetarian", "Vegan", "Eggetarian", "No specific preference", "Jain", "Custom", "Weight loss", "Weight gain", "Maintain weight", "Muscle building", "Healthy lifestyle", "Manage dietary requirements", "PG", "Hostel", "Home", "Living alone",
  "Dark mode", "Light mode", "Close menu", "Open menu", "Family nutrition", "Your nutrition", "Calories", "Protein", "Carbohydrates", "Fat", "Fibre", "Sugar", "Partial", "Unavailable", "g", "kcal",
  "Needs replacement", "Partially completed", "Consumption recorded", "Completed", "Planned", "Breakfast", "Lunch", "Snacks", "Dinner", "Snack",
  "Leaf", "Meal bowl", "Spark", "Lion", "Panda", "Bear", "Elephant", "Tiger", "Penguin", "Girl", "Boy", "Web hero", "Masked hero", "Green strong hero", "Flying hero",
  "Enter your name.", "Enter an age from 1 to 120.", "Choose a dietary type.", "Choose a living arrangement.", "Choose a living mode.", "Enter a monthly food budget of zero or more.", "Choose a health goal.", "Enter your custom health goal.",
  "Health conditions are only screened for explicit ingredient-avoidance terms such as gluten sensitivity and lactose intolerance. Other conditions are not medically assessed.",
  "Review each food and quantity. Household measures are not converted unless verified food information provides a matching portion.", "Enter one or more foods and quantities to continue.", "Review each food and enter a quantity greater than zero before continuing.", "Enter at least one food name to continue.",
  "What are good protein options?", "Suggest recipes from ingredients", "How are allergies handled?", "How does meal budget work?",
  "The server returned an invalid login response.", "Unable to reach the RASOIFIT API. Confirm the backend is running and try again.", "The server returned an unreadable response.", "Request failed.",
  "One-week plan.", "Monthly plan.", "Choose your preferred number of days.", "No suitable recommendation passed the saved profile checks for this meal.",
  "Nutrition information could not be completed. Please try again.", "Nutrition information is busy right now. Please wait a moment and try again.", "The nutrition request took too long. Please try again.", "No matching nutrition information was found. Try another food name.", "Nutrition information is temporarily unavailable. Please try again.", "This image format cannot be analyzed. Choose a JPEG, PNG or WebP image.",
];
const files = [];

function visit(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) visit(fullPath);
    else if (entry.isFile() && /\.jsx?$/.test(entry.name)) files.push(fullPath);
  }
}

visit(sourceRoot);
const translatedKeys = new Map();
const hardcoded = new Map();
const dynamicCalls = new Map();

function add(map, value, file, line) {
  const clean = String(value).replace(/\s+/g, " ").trim();
  if (!clean || intentional.has(clean) || /^[\d\W_]+$/.test(clean)) return;
  const locations = map.get(clean) || [];
  locations.push(`${path.relative(projectRoot, file).replaceAll("\\", "/")}:${line}`);
  map.set(clean, locations);
}

function walk(node, file) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) { node.forEach(child => walk(child, file)); return; }
  if (node.type === "CallExpression" && node.callee?.name === "t") {
    const arg = node.arguments[0];
    if (arg?.type === "StringLiteral") add(translatedKeys, arg.value, file, node.loc.start.line);
    else if (arg?.type === "TemplateLiteral" && arg.expressions.length === 0) add(translatedKeys, arg.quasis[0]?.value.cooked || "", file, node.loc.start.line);
    else {
      const location = `${path.relative(projectRoot, file).replaceAll("\\", "/")}:${node.loc.start.line}`;
      const source = readFileSync(file, "utf8");
      dynamicCalls.set(location, source.slice(arg?.start ?? node.start, arg?.end ?? node.end).replace(/\s+/g, " "));
    }
  }
  if (node.type === "ObjectProperty" && node.key?.name === "text" && node.value?.type === "StringLiteral") add(translatedKeys, node.value.value, file, node.loc.start.line);
  if (node.type === "JSXText") add(hardcoded, node.value, file, node.loc.start.line);
  if (node.type === "JSXAttribute" && node.value?.type === "StringLiteral") {
    const name = node.name?.name;
    if (["placeholder", "aria-label", "alt"].includes(name)) add(hardcoded, node.value.value, file, node.loc.start.line);
    if (["label", "title", "eyebrow", "heading", "description"].includes(name)) add(translatedKeys, node.value.value, file, node.loc.start.line);
  }
  for (const [key, value] of Object.entries(node)) {
    if (["loc", "start", "end", "comments", "tokens"].includes(key)) continue;
    if (value && typeof value === "object") walk(value, file);
  }
}

for (const file of files) {
  const ast = parse(readFileSync(file, "utf8"), { sourceType: "unambiguous", plugins: ["jsx"] });
  walk(ast, file);
}

const hardcodedKeys = [...hardcoded.keys()];
for (const language of supportedLanguages.filter(code => code !== "en")) {
  const missing = [...new Set([...translatedKeys.keys(), ...dynamicRuntimeKeys])].filter(key => translate(key, language) === key && !intentional.has(key));
  console.log(`## ${language}: ${missing.length} untranslated dictionary keys`);
  for (const key of missing) console.log(`- ${key} (${translatedKeys.get(key)?.join(", ") || "dynamic runtime value"})`);
  console.log("");
}
console.log(`## Hardcoded English JSX/attribute strings: ${hardcodedKeys.length}`);
for (const key of hardcodedKeys) console.log(`- ${key} (${hardcoded.get(key).join(", ")})`);
console.log("");
console.log(`## Dynamic translation call sites inventoried: ${dynamicCalls.size}`);
for (const [location, expression] of dynamicCalls) console.log(`- ${location}: ${expression}`);
console.log("");
console.log(`Finite runtime values checked for translation: ${dynamicRuntimeKeys.length}`);
console.log(`Intentional English terms retained: ${[...intentional].join(", ")}`);
