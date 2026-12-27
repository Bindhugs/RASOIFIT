export const SUMMARY_NUTRIENTS = ["calories", "protein", "carbs", "fats", "fibre", "sugar"];

function numeric(value) {
  if (value === null || value === undefined || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

/** Sum recorded values without treating missing nutrients as zero. */
export function summarizeNutritionRecords(records, keys = SUMMARY_NUTRIENTS) {
  const rows = Array.isArray(records) ? records : [];
  const values = {};
  const coverage = {};
  for (const key of keys) {
    const known = rows.map(row => numeric(row?.[key])).filter(value => value !== null);
    values[key] = known.length ? Math.round(known.reduce((sum, value) => sum + value, 0) * 10) / 10 : null;
    const statusMarksSubtotal = rows.some(row => ["incomplete", "unknown"].includes(row?.nutritionStatus) && numeric(row?.[key]) !== null);
    coverage[key] = { known: known.length, total: rows.length, partial: known.length > 0 && (known.length < rows.length || statusMarksSubtotal) };
  }
  return { values, coverage, recordCount: rows.length };
}

export function summarizePlannedMeals(meals) {
  const rows = Array.isArray(meals) ? meals : [];
  return summarizeNutritionRecords(rows.map(meal => meal?.nutrition || {}), SUMMARY_NUTRIENTS);
}
