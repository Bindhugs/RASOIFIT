import test from "node:test";
import assert from "node:assert/strict";
import { buildDashboardNutrition } from "../../src/services/dashboardNutrition.js";

test("dashboard daily and weekly totals include consumed rows and preserve incomplete nutrients", () => {
  const now = new Date(2026, 11, 27, 12);
  const localNoon = date => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).toISOString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const weekOld = new Date(now);
  weekOld.setDate(weekOld.getDate() - 7);
  const history = [
    { id: 1, eaten_at: localNoon(now), family_member_id: null, calories: 320, protein: 16, carbs: 42, fats: 9, fibre: null, sugar: 6, nutritionStatus: "incomplete" },
    { id: 2, eaten_at: localNoon(yesterday), family_member_id: null, calories: 180, protein: null, carbs: 28, fats: 4, fibre: 3, sugar: 8, nutritionStatus: "verified" },
    { id: 3, eaten_at: localNoon(now), family_member_id: 44, calories: 700, protein: 40, carbs: 60, fats: 30, fibre: 8, sugar: 11, nutritionStatus: "verified" },
    { id: 4, eaten_at: localNoon(weekOld), family_member_id: null, calories: 999, protein: 40, carbs: 50, fats: 20, fibre: 9, nutritionStatus: "verified" },
  ];

  const summary = buildDashboardNutrition(history, now);
  assert.equal(summary.mealsToday.length, 1);
  assert.equal(summary.todayTotals.values.calories, 320);
  assert.equal(summary.todayTotals.values.protein, 16);
  assert.equal(summary.todayTotals.values.carbs, 42);
  assert.equal(summary.todayTotals.values.fats, 9);
  assert.equal(summary.todayTotals.values.sugar, 6);
  assert.equal(summary.todayTotals.coverage.fibre.partial, false);
  assert.equal(summary.weeklyHistory.length, 2);
  assert.equal(summary.weeklyTotals.values.calories, 500);
  assert.equal(summary.weeklyTotals.coverage.protein.partial, true);
  assert.equal(summary.familyToday.length, 2);
  assert.equal(summary.familyTodayTotals.values.calories, 1020);
  assert.equal(summary.familyTodayTotals.values.sugar, 17);
  assert.equal(summary.weekDays.length, 7);
});

test("dashboard recalculates after undo and does not infer consumption from planned meals", () => {
  const now = new Date(2026, 11, 27, 12);
  const eatenAt = new Date(2026, 11, 27, 11).toISOString();
  const consumed = { id: 1, eaten_at: eatenAt, family_member_id: null, calories: 240, protein: 12, carbs: 31, fats: 7, fibre: null, nutritionStatus: "incomplete" };
  const withConsumption = buildDashboardNutrition([consumed], now);
  assert.equal(withConsumption.todayTotals.values.calories, 240);
  const afterUndo = buildDashboardNutrition([], now);
  assert.equal(afterUndo.mealsToday.length, 0);
  assert.equal(afterUndo.todayTotals.values.calories, null);
  assert.equal(afterUndo.weeklyTotals.values.calories, null);
});

test("dashboard keeps calorie and fibre summaries from distinct consumed records", () => {
  const now = new Date(2026, 11, 27, 12);
  const row = { id: 9, eaten_at: now.toISOString(), family_member_id: 7, calories: 225, fibre: 4.5, protein: 18 };
  const summary = buildDashboardNutrition([row, { ...row }], now);
  assert.equal(summary.familyToday.length, 1);
  assert.equal(summary.familyTodayTotals.values.calories, 225);
  assert.equal(summary.familyTodayTotals.values.fibre, 4.5);
});

