import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../../src/App.jsx", import.meta.url), "utf8");
const css = await readFile(new URL("../../src/App.css", import.meta.url), "utf8");
const dashboard = app.slice(app.indexOf("function DashboardPage("), app.indexOf("function ProfilePage("));
const profile = app.slice(app.indexOf("function ProfilePage("), app.indexOf("function PlannerPage("));
const familyMeals = app.slice(app.indexOf("function FamilyMealsPage("), app.indexOf("const ASSISTANT_PROMPTS"));

test("dashboard has separate owner and member daily/weekly rows for all six nutrients", () => {
  assert.match(dashboard, /familyMode\s*=\s*livingMode\s*===\s*"Family mode"/);
  assert.match(dashboard, /profile\?\.display_name/);
  assert.match(dashboard, /familyMembers\.map\(member/);
  assert.match(dashboard, /periodSummary\("Daily"/);
  assert.match(dashboard, /periodSummary\("Weekly"/);
  for (const label of ["Calories", "Protein", "Carbohydrates", "Fat", "Fibre", "Sugar"]) assert.ok(dashboard.includes(`"${label}"`), `${label} is missing from dashboard nutrient rows`);
  assert.match(css, /dashboard-period-values\s*\{[^}]*grid-template-columns:\s*repeat\(6,/s);
  assert.match(css, /dashboard-period-values\s*\{[^}]*overflow-x:\s*auto/s);
});

test("Profile edits only account-holder data and directs household changes to Family", () => {
  assert.match(profile, /api\("\/profile"\)/);
  assert.doesNotMatch(profile, /api\("\/app\/family"\)/);
  assert.doesNotMatch(profile, /familyMembers|familyCount|family-member-fields|Add family member/);
  assert.match(profile, /Manage your household members and their individual dietary preferences in the Family section\./);
  assert.match(profile, /healthConditions/);
  assert.match(profile, /allergies/);
});

test("Family Meals generates durable per-member plans with duration controls and no consumption tracking", () => {
  for (const endpoint of ["/app/family", "/app/meal-plans", "/app/recommendations", "/app/meal-plans/batch"]) assert.ok(familyMeals.includes(endpoint));
  assert.match(familyMeals, /const assigned = \(plan, member\)/);
  assert.match(familyMeals, /\["breakfast", "lunch", "snacks", "dinner"\]/);
  assert.match(familyMeals, /No meals have been assigned to/);
  assert.match(familyMeals, /loadError \? <div className="card empty-state" role="alert">/);
  assert.match(familyMeals, /Generate family meal plans/);
  assert.match(familyMeals, /durationChoice === "custom"/);
  assert.match(familyMeals, /buildFamilyCalendarDays/);
  assert.match(familyMeals, /if \(!memberResult\) throw new Error/);
  assert.match(familyMeals, /if \(!Array\.isArray\(memberResult\.meals\) \|\| memberResult\.meals\.length === 0\)/);
  assert.match(familyMeals, /No eligible \$\{mealType\} was found for \$\{member\.name\}/);
  assert.match(familyMeals, /days\.length !== durationDays/);
  assert.doesNotMatch(familyMeals, /\/app\/meal-history/);
  assert.doesNotMatch(familyMeals, /Mark complete|Mark as consumed|Undo consumption/);
  assert.match(familyMeals, /family-members\/\$\{member\.id\}\/replace/);
  assert.match(familyMeals, /family-members\/\$\{member\.id\}`/);
  assert.match(familyMeals, /\{t\("Planned"\)\}/);
  assert.match(app, /Meal History is available in Single Mode/);
  assert.match(app, /if \(\["planner", "history"\]\.includes\(key\)\) return householdModeReady && !familyMode/);
  assert.match(app, /if \(\["family", "family-meals"\]\.includes\(key\)\) return familyMode/);
});
