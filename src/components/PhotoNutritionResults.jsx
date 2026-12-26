import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import { useTranslation } from "../i18n";
import ProgressBar from "./ProgressBar";
import useProgress from "../hooks/useProgress";
import { lookupConfirmedFoods } from "../services/manualFoodEntries";
import { scaleNutritionForGrams } from "../services/nutritionMath";
import { findPhotoNutritionConcerns, findUnambiguousFoodRecord, getPhotoFoodSwaps } from "../services/photoNutrition";
import { getLocalizedFoodSwap } from "../services/foodSwaps";

const DISPLAY_NUTRIENTS = [
  ["calories", "kcal"], ["protein", "g"], ["carbs", "g"],
  ["fats", "g"], ["fibre", "g"], ["sugar", "g"],
];
const TOTAL_NUTRIENTS = [...DISPLAY_NUTRIENTS.map(([key]) => key), "sodium", "saturatedFat", "addedSugar"];

function normalize(value) {
  return String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function nutrientTotal(items, key) {
  const values = items.map(item => item.nutrition?.[key]);
  if (!values.length || values.some(value => value === null || value === undefined || !Number.isFinite(Number(value)))) return null;
  return Math.round(values.reduce((sum, value) => sum + Number(value), 0) * 10) / 10;
}

function formatNutrient(value, unit, translate) {
  return value === null || value === undefined ? translate("Unavailable") : `${value} ${translate(unit)}`;
}

function PhotoFoodCard({ match, rowId, onItemChange }) {
  const { t } = useTranslation();
  const automaticRecord = findUnambiguousFoodRecord(match.name, match.foods);
  const automaticFoodId = automaticRecord ? String(automaticRecord.fdcId) : "";
  const [selectedId, setSelectedId] = useState(automaticFoodId);
  const [food, setFood] = useState(null);
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("g");
  const [loading, setLoading] = useState(Boolean(automaticFoodId));
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!selectedId) {
      onItemChange(rowId, null);
      return () => { active = false; controller.abort(); };
    }
    api(`/app/nutrition/food/${selectedId}`, { signal: controller.signal })
      .then(data => {
        if (!active) return;
        setFood(data.food);
        const firstPortion = data.food.portions?.[0];
        if (firstPortion) {
          setQuantity("1");
          setUnit(`p-${firstPortion.index}`);
        }
      })
      .catch(requestError => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; controller.abort(); };
  }, [onItemChange, rowId, selectedId]);

  const portion = food && unit !== "g"
    ? food.portions.find(candidate => candidate.index === Number(unit.slice(2)))
    : null;
  const numericQuantity = Number(quantity);
  const grams = Number.isFinite(numericQuantity) && numericQuantity > 0
    ? unit === "g" ? numericQuantity : portion ? numericQuantity * portion.grams : null
    : null;
  const nutrition = useMemo(() => grams ? scaleNutritionForGrams(food?.nutritionPer100g, grams) : null, [food, grams]);
  useEffect(() => {
    const item = nutrition && food ? {
      fdcId: food.fdcId,
      foodName: food.description,
      quantity: numericQuantity,
      unit,
      portionIndex: unit === "g" ? null : portion?.index,
      grams: Math.round(grams * 10) / 10,
      portionDescription: unit === "g" ? `${Math.round(grams * 10) / 10} g` : `${numericQuantity} × ${portion.description}`,
      nutrition,
      source: food.source,
      sourceUrl: food.sourceUrl,
      dataType: food.dataType,
      referenceGrams: food.referenceGrams,
    } : null;
    onItemChange(rowId, item);
  }, [food, grams, nutrition, numericQuantity, onItemChange, portion, rowId, unit]);

  return (
    <article className="photo-food-card">
      <div className="photo-food-card__heading">
        <div><span className="eyebrow">{t("Confirmed food")}</span><h4>{match.name}</h4></div>
        {automaticFoodId && <span className="photo-match-status">{t("Unambiguous USDA match")}</span>}
      </div>
      {match.loading ? <p className="dataset-note" role="status">{t("Searching USDA FoodData Central…")}</p> : match.foods.length ? <>
        <label className="photo-food-select">
          <span>{t("USDA FoodData Central record")}</span>
          <select value={selectedId} onChange={event => { setSelectedId(event.target.value); setFood(null); setQuantity(""); setUnit("g"); setError(""); setLoading(Boolean(event.target.value)); }}>
            <option value="">{t("Choose the matching food record")}</option>
            {match.foods.map(candidate => <option key={candidate.fdcId} value={candidate.fdcId}>{candidate.description} · {candidate.dataType}</option>)}
          </select>
        </label>
        {!selectedId && <p className="dataset-note">{t("Choose a matching record to view nutrition. No record is selected automatically because the USDA description is not an exact match.")}</p>}
      </> : <p className="photo-food-unavailable">{t(match.error || "No suitable USDA record was found. Edit this food name and confirm it again to search another name.")}</p>}

      {loading && <p className="dataset-note" role="status">{t("Loading USDA nutrient values and verified portions…")}</p>}
      {error && <p className="field-error" role="alert">{t(error)}</p>}
      {food && !loading && <>
        <p className="photo-food-source">{food.source} · {food.dataType} · {t("source nutrients per 100 g")}</p>
        <div className="photo-food-portion-controls">
          <label>
            {t("Serving or amount")}
            {food.portions.length ? <select value={unit} onChange={event => { setUnit(event.target.value); setQuantity(event.target.value === "g" ? "" : "1"); }}>
              <option value="g">{t("Enter grams")}</option>
              {food.portions.map(candidate => <option key={candidate.index} value={`p-${candidate.index}`}>{candidate.description} ({candidate.grams} g)</option>)}
            </select> : <span className="dataset-note">{t("No verified source portion is available. Enter grams.")}</span>}
          </label>
          <label>
            {unit === "g" ? t("Grams") : t("Number of portions")}
            <input type="number" min="0.1" max={unit === "g" ? "10000" : "100"} step="any" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder={unit === "g" ? t("Enter grams") : "1"} />
          </label>
        </div>
        {nutrition ? <>
          <div className="photo-food-calories"><span>{t("Calories")}</span><strong>{formatNutrient(nutrition.calories, "kcal", t)}</strong><small>{unit === "g" ? `${Math.round(grams * 10) / 10} g` : `${numericQuantity} × ${portion.description}`}</small></div>
          <div className="photo-food-nutrients">
            {DISPLAY_NUTRIENTS.slice(1).map(([key, nutrientUnit]) => <div key={key}><span>{t(key)}</span><strong>{formatNutrient(nutrition[key], nutrientUnit, t)}</strong></div>)}
          </div>
        </> : <p className="dataset-note">{t("Enter a source portion or gram amount to calculate values from this USDA record.")}</p>}
      </>}
    </article>
  );
}

export default function PhotoNutritionResults({ foodNames = [], onMealSaved, onAnalysisChange }) {
  const { language, t } = useTranslation();
  const { operation: progressOperation, begin: beginProgress, complete: completeProgress, fail: failProgress } = useProgress();
  const [resolved, setResolved] = useState({ key: "", matches: [] });
  const [computed, setComputed] = useState({});
  const [profile, setProfile] = useState(null);
  const [profileLoadState, setProfileLoadState] = useState("loading");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const names = useMemo(() => [...new Set(foodNames.map(name => name.trim()).filter(Boolean))].slice(0, 12), [foodNames]);
  const key = JSON.stringify(names);
  const hasNames = names.length > 0;

  useEffect(() => {
    let active = true;
    if (!hasNames) return () => { active = false; };
    const controller = new AbortController();
    const progressId = beginProgress(t("Looking up confirmed foods…"));
    let finished = false;
    lookupConfirmedFoods(names, name => api("/app/nutrition/search", { method: "POST", body: JSON.stringify({ query: name }), signal: controller.signal }))
      .then(matches => {
        if (!active) return;
        finished = true;
        setComputed({});
        setResolved({ key, matches: matches.map((match, index) => ({ ...match, rowId: `${key}-${index}-${normalize(match.name)}`, loading: false })) });
        completeProgress(progressId);
      });
    return () => { active = false; controller.abort(); if (!finished) failProgress(progressId); };
  }, [beginProgress, completeProgress, failProgress, hasNames, key, names, t]);

  useEffect(() => {
    let active = true;
    if (!hasNames) return () => { active = false; };
    const controller = new AbortController();
    api("/profile", { signal: controller.signal }).then(data => { if (active) { setProfile(data.profile || null); setProfileLoadState("loaded"); } }).catch(error => {
      if (!active) return;
      setProfile(null);
      setProfileLoadState(error.status === 404 ? "loaded" : "unavailable");
    });
    return () => { active = false; controller.abort(); };
  }, [hasNames, key]);

  const matches = resolved.key === key ? resolved.matches : names.map((name, index) => ({ name, rowId: `${key}-${index}-${normalize(name)}`, foods: [], loading: true, error: "" }));
  const items = useMemo(() => matches.map(match => computed[match.rowId]).filter(Boolean), [matches, computed]);
  const analysis = useMemo(() => items.length ? {
    items,
    nutrition: Object.fromEntries(TOTAL_NUTRIENTS.map(nutrient => [nutrient, nutrientTotal(items, nutrient)])),
    source: "USDA FoodData Central; values scaled from selected records and user-selected source portions or grams.",
  } : null, [items]);

  const handleItemChange = useCallback((rowId, item) => {
    setComputed(current => {
      if (!item && !current[rowId]) return current;
      if (item && current[rowId]?.fdcId === item.fdcId && current[rowId]?.grams === item.grams &&
        Object.keys(item.nutrition).every(keyName => current[rowId].nutrition?.[keyName] === item.nutrition[keyName])) return current;
      const next = { ...current };
      if (item) next[rowId] = item;
      else delete next[rowId];
      return next;
    });
  }, []);

  useEffect(() => { onAnalysisChange?.(analysis); }, [analysis, onAnalysisChange]);

  const readyItems = items;
  const missingNames = matches.filter(match => !match.loading && !match.foods.length).map(match => match.name);
  const unresolvedNames = matches.filter(match => !computed[match.rowId]).map(match => match.name);
  const concerns = readyItems.flatMap(item => findPhotoNutritionConcerns(item.nutrition).map(concern => ({ item, concern, swaps: profileLoadState === "loaded" ? getPhotoFoodSwaps(item.foodName, concern.key, profile) : [] })));

  async function saveMeal() {
    if (!readyItems.length || saving) return;
    setSaving(true);
    setNotice(null);
    const progressId = beginProgress(t("Saving your meal…"));
    try {
      const payload = await api("/app/nutrition/analyze-meal", {
        method: "POST",
        body: JSON.stringify({ items: readyItems.map(item => item.unit === "g"
          ? { fdcId: item.fdcId, grams: item.grams }
          : { fdcId: item.fdcId, quantity: item.quantity, portionIndex: item.portionIndex }) }),
      });
      onAnalysisChange?.(payload);
      const mealName = payload.items.map(item => item.foodName).join(" + ");
      await api("/app/meal-history", { method: "POST", body: JSON.stringify({ mealName, mealType: "", portion: payload.items.map(item => item.portionDescription).join(" + "), ...payload.nutrition, nutritionDetails: payload.items }) });
      await onMealSaved?.();
      completeProgress(progressId);
      setNotice({ type: "success", text: "Added to meal history." });
    } catch (error) {
      failProgress(progressId);
      setNotice({ type: "error", text: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="photo-nutrition-results" aria-live="polite">
      <ProgressBar operation={progressOperation} />
      <div className="photo-results-heading"><div><p className="eyebrow">{t("USDA FoodData Central")}</p><h3>{t("Nutrition results")}</h3></div>
        {readyItems.length > 0 && <button className="secondary" type="button" onClick={saveMeal} disabled={saving}>{saving ? t("Saving…") : t("Save meal")}</button>}
      </div>
      {!names.length ? <div className="photo-results-empty"><p>{t("Upload a photo and confirm the food names to view USDA nutrition results here.")}</p><small>{t("Food weight is not estimated from an image. Select a verified USDA portion or enter grams.")}</small></div> : <>
        <p className="photo-results-note">{t("Each confirmed food is searched independently. One unambiguous USDA record is selected automatically; multiple plausible records need your choice. Nutrition updates from the source portion or grams you select.")}</p>
        {matches.map(match => {
          const automaticRecordId = findUnambiguousFoodRecord(match.name, match.foods)?.fdcId || "manual-choice";
          return <PhotoFoodCard key={`${key}-${match.rowId}-${automaticRecordId}`} match={match} rowId={match.rowId} onItemChange={handleItemChange} />;
        })}
        {missingNames.length > 0 && <p className="photo-food-unavailable" role="status">{t("No suitable USDA record was found for")}: {missingNames.join(", ")}. {t("Edit the names on the left and confirm again. Other matched foods can still be analyzed.")}</p>}
        {analysis && <section className="photo-total-card" aria-label={t("Combined nutrition") }>
          <div className="photo-results-heading"><div><p className="eyebrow">{t("Selected USDA records")}</p><h4>{t("Combined nutrition")}</h4></div><span>{readyItems.length} {t("foods")}</span></div>
          <div className="photo-total-calories"><span>{t("Calories")}</span><strong>{formatNutrient(analysis.nutrition.calories, "kcal", t)}</strong></div>
          <div className="photo-food-nutrients photo-food-nutrients--total">{DISPLAY_NUTRIENTS.slice(1).map(([nutrient, unit]) => <div key={nutrient}><span>{t(nutrient)}</span><strong>{formatNutrient(analysis.nutrition[nutrient], unit, t)}</strong></div>)}</div>
          {unresolvedNames.length > 0 && <p className="dataset-note">{t("Totals include only foods with a selected USDA record and a valid portion. Not yet included")}: {unresolvedNames.join(", ")}.</p>}
        </section>}
        <section className="photo-swaps" aria-labelledby="photo-swaps-title">
          <div className="photo-results-heading"><div><p className="eyebrow">{t("Healthy food swaps")}</p><h4 id="photo-swaps-title">{t("Nutrition notes and alternatives")}</h4></div></div>
          {concerns.length ? concerns.map(({ item, concern, swaps }) => <article className="photo-concern-card" key={`${item.fdcId}-${concern.key}`}>
            <p><strong>{t(concern.label)}</strong> · {t("selected portion")}: {concern.amount} {t(concern.unit)}. {t("This reaches the app's review threshold for this nutrient; it is not an overall health rating.")}</p>
            {profileLoadState !== "loaded" ? <p className="dataset-note">{t("Saved dietary preferences and restrictions could not be checked, so no alternative is suggested.")}</p> : swaps.length ? swaps.map(swap => { const localized = getLocalizedFoodSwap(swap, language); return <div className="photo-concern-swap" key={swap.id}><span>{t("Try")}</span><strong>{localized.alternative}</strong><small>{localized.benefit} {localized.nutritionNote}</small></div>; }) : <p className="dataset-note">{t("The existing swap library has no clearly matching alternative for this food. Consider a lower amount or preparation and compare source records; no unrelated swap was suggested.")}</p>}
          </article>) : readyItems.length ? <p className="photo-positive-note">{t("No available selected nutrient crossed the sodium, saturated fat or added sugar review thresholds. Missing USDA values remain unavailable; this is not an overall health rating.")}</p> : <p className="photo-positive-note">{t("Select a USDA record and portion to see nutrition notes. No concern is inferred from the food name alone.")}</p>}
          <p className="dataset-note">{t("Swap suggestions use saved dietary preferences, allergies and health restrictions when available. Check ingredients and labels directly.")}</p>
        </section>
      </>}
      {notice && <div className={`notice ${notice.type}`} role={notice.type === "error" ? "alert" : "status"}>{t(notice.text)}</div>}
    </div>
  );
}
