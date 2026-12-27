import { summarizeNutritionRecords } from "./nutritionSummary.js";

const DASHBOARD_NUTRIENTS = ["calories", "protein", "carbs", "fats", "fibre", "sugar"];

function parseUtcTimestamp(value) {
  if (typeof value !== "string" || !value) return null;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const timestamp = new Date(normalized);
  return Number.isNaN(timestamp.getTime()) ? null : timestamp;
}

function sameLocalDay(value, date) {
  const timestamp = parseUtcTimestamp(value);
  return Boolean(timestamp && timestamp.getFullYear() === date.getFullYear()
    && timestamp.getMonth() === date.getMonth() && timestamp.getDate() === date.getDate());
}

/** Build dashboard totals exclusively from recorded consumption rows. */
export function buildDashboardNutrition(history = [], now = new Date()) {
  const seenIds = new Set();
  const rows = (Array.isArray(history) ? history : []).filter(row => {
    if (row?.id === undefined || row?.id === null) return true;
    const id = String(row.id);
    if (seenIds.has(id)) return false;
    seenIds.add(id);
    return true;
  });
  const ownerHistory = rows.filter(row => row?.family_member_id === null || row?.family_member_id === undefined);
  const mealsToday = ownerHistory.filter(row => sameLocalDay(row.eaten_at, now));
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - 6);
  const inLastSevenDays = row => {
    const timestamp = parseUtcTimestamp(row?.eaten_at);
    return Boolean(timestamp && timestamp >= weekStart && timestamp <= now);
  };
  const weeklyHistory = ownerHistory.filter(inLastSevenDays);
  const familyToday = rows.filter(row => sameLocalDay(row?.eaten_at, now));
  const familyWeekly = rows.filter(inLastSevenDays);
  const summarize = records => summarizeNutritionRecords(records, DASHBOARD_NUTRIENTS);
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStart);
    date.setDate(weekStart.getDate() + index);
    const meals = weeklyHistory.filter(row => sameLocalDay(row.eaten_at, date));
    const summary = summarize(meals);
    return { date, meals, calories: summary.values.calories, caloriesPartial: summary.coverage.calories.partial };
  });
  return {
    ownerHistory,
    mealsToday,
    weeklyHistory,
    todayTotals: summarize(mealsToday),
    weeklyTotals: summarize(weeklyHistory),
    familyToday,
    familyWeekly,
    familyTodayTotals: summarize(familyToday),
    familyWeeklyTotals: summarize(familyWeekly),
    weekDays,
  };
}
