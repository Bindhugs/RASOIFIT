import { useEffect, useRef, useState } from "react";
import { api } from "../services/api";
import { useTranslation } from "../i18n";
import ProgressBar from "./ProgressBar";
import useProgress from "../hooks/useProgress";
import { lookupConfirmedFoods } from "../services/manualFoodEntries";
import { addBlankMealEntry, isMealEntryReady, MAX_MEAL_ENTRIES, parseMealText, removeMealEntry, updateMealEntry } from "../services/mealTextParser";
import { scaleNutritionForGrams } from "../services/nutritionMath";
import { friendlyNutritionMessage } from "../services/nutritionMessages";

const RESULT_NUTRIENTS = [
  ["calories", "kcal"],
  ["protein", "g"],
  ["carbs", "g"],
  ["fats", "g"],
  ["fibre", "g"],
  ["sugar", "g"],
];
const EMPTY_FOOD_NAMES = [];

function formatAmount(value, translate) {
  return value === null || value === undefined ? translate("Unavailable") : value;
}

function NutritionValues({ nutrition, translate }) {
  return <div className="nutrition-grid">{RESULT_NUTRIENTS.map(([key, unitName]) => <div key={key}><strong>{formatAmount(nutrition?.[key], translate)}{nutrition?.[key] === null || nutrition?.[key] === undefined ? "" : ` ${translate(unitName)}`}</strong><span>{translate(key)}</span></div>)}</div>;
}

export default function NutritionAnalysisWorkspace({ onMealSaved, onAnalysisChange, initialFoodNames = EMPTY_FOOD_NAMES }) {
  const { t } = useTranslation();
  const { operation: progressOperation, begin: beginProgress, complete: completeProgress, fail: failProgress } = useProgress();
  const [mealText, setMealText] = useState("");
  const [mealEntries, setMealEntries] = useState([]);
  const [textConfirmedEntries, setTextConfirmedEntries] = useState([]);
  const [entryNotice, setEntryNotice] = useState("");
  const [selectedFood, setSelectedFood] = useState(null);
  const [searchError, setSearchError] = useState("");
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [quantity, setQuantity] = useState("100");
  const [unit, setUnit] = useState("g");
  const [items, setItems] = useState([]);
  const [nextItemId, setNextItemId] = useState(1);
  const [analysis, setAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const savingRef = useRef(false);
  const [resolvedDetectedMatches, setResolvedDetectedMatches] = useState({ key: "", matches: [] });
  const lookupFoodNames = [...new Set([...initialFoodNames, ...textConfirmedEntries.map(entry => entry.foodName)])];
  const detectedKey = JSON.stringify(lookupFoodNames);
  const detectedMatches = resolvedDetectedMatches.key === detectedKey
    ? resolvedDetectedMatches.matches
    : lookupFoodNames.map(name => ({ name, foods: [], loading: true, error: "" }));

  useEffect(() => {
    let active = true;
    if (detectedKey === "[]") return () => { active = false; };
    const progressId = beginProgress(t("Looking up confirmed foods…"));
    let finished = false;
    lookupConfirmedFoods(JSON.parse(detectedKey), name => api("/app/nutrition/search", {
      method: "POST",
      body: JSON.stringify({ query: name }),
    })).then(matches => {
      if (!active) return;
      finished = true;
      setResolvedDetectedMatches({ key: detectedKey, matches: matches.map(match => ({ ...match, loading: false })) });
      completeProgress(progressId);
    });
    return () => { active = false; if (!finished) failProgress(progressId); };
  }, [detectedKey, beginProgress, completeProgress, failProgress, t]);

  function extractMeal() {
    const entries = parseMealText(mealText);
    setMealEntries(entries);
    setTextConfirmedEntries([]);
    setEntryNotice(entries.length ? "Review each food and quantity. Household measures are not converted unless verified food information provides a matching portion." : "Enter one or more foods and quantities to continue.");
    setResolvedDetectedMatches({ key: "", matches: [] });
  }

  function confirmMealEntries() {
    if (mealEntries.length > MAX_MEAL_ENTRIES) {
      setEntryNotice(`Analyze up to ${MAX_MEAL_ENTRIES} foods at a time.`);
      return;
    }
    if (!mealEntries.length || mealEntries.some(entry => !isMealEntryReady(entry))) {
      setEntryNotice("Review each food and enter a quantity greater than zero before continuing.");
      return;
    }
    setTextConfirmedEntries(mealEntries.map(entry => ({ ...entry, foodName: entry.foodName.trim() })));
    setEntryNotice("");
  }

  async function selectFood(food, matchedName = "") {
    setDetailsLoading(true);
    setSearchError("");
    setSelectedFood(null);
    setUnit("g");
    setQuantity("100");
    const progressId = beginProgress(t("Loading selected food portions…"));
    try {
      const data = await api(`/app/nutrition/food/${food.fdcId}`);
      setSelectedFood(data.food);
      const textEntry = textConfirmedEntries.find(entry => entry.foodName.toLocaleLowerCase() === matchedName.toLocaleLowerCase());
      const portion = textEntry && data.food.portions.find(candidate => {
        const descriptor = candidate.description.toLocaleLowerCase();
        if (textEntry.unit === "item") return descriptor.includes(textEntry.foodName.toLocaleLowerCase());
        return descriptor.includes(textEntry.unit.toLocaleLowerCase());
      });
      if (textEntry?.unit === "g") {
        setQuantity(textEntry.quantity);
        setUnit("g");
      } else if (textEntry && portion) {
        setQuantity(textEntry.quantity);
        setUnit(`p-${portion.index}`);
      } else if (textEntry && textEntry.unit !== "g") {
        setQuantity("");
        setUnit("g");
        setMessage({ type: "error", text: "This food match has no verified household portion for that unit. Enter grams or choose one of its listed portions." });
      } else if (data.food.portions.length) {
        setQuantity("1");
        setUnit(`p-${data.food.portions[0].index}`);
      } else {
        setQuantity("");
        setUnit("g");
      }
      completeProgress(progressId);
    } catch (error) {
      failProgress(progressId);
      setSearchError(friendlyNutritionMessage(error));
    } finally {
      setDetailsLoading(false);
    }
  }

  function addFood() {
    if (!selectedFood) return;
    const amount = Number(quantity);
    const maxAmount = unit === "g" ? 10000 : 100;
    if (!Number.isFinite(amount) || amount <= 0 || amount > maxAmount) {
      setMessage({ type: "error", text: unit === "g" ? "Enter a gram amount greater than 0 and no more than 10000." : "Enter a quantity greater than 0 and no more than 100." });
      return;
    }
    const portionIndex = unit === "g" ? null : Number(unit.slice(2));
    const portion = selectedFood.portions.find(item => item.index === portionIndex);
    if (unit !== "g" && !portion) return;
    const grams = unit === "g" ? amount : amount * portion.grams;
    if (grams > 10000) {
      setMessage({ type: "error", text: "The portion must be 10000 grams or smaller." });
      return;
    }
    setItems(current => [...current, {
      rowId: nextItemId,
      fdcId: selectedFood.fdcId,
      foodName: selectedFood.description,
      quantity: amount,
      unit,
      portions: selectedFood.portions,
      dataType: selectedFood.dataType,
    }]);
    setNextItemId(value => value + 1);
    setAnalysis(null);
    onAnalysisChange?.(null);
    setMessage(null);
  }

  const selectedPortion = selectedFood && unit !== "g"
    ? selectedFood.portions.find(portion => portion.index === Number(unit.slice(2)))
    : null;
  const selectedGrams = selectedFood && Number(quantity) > 0
    ? unit === "g" ? Number(quantity) : selectedPortion ? Number(quantity) * selectedPortion.grams : null
    : null;
  const selectedNutrition = selectedGrams ? scaleNutritionForGrams(selectedFood.nutritionPer100g, selectedGrams) : null;

  function updateItem(rowId, update) {
    setItems(current => current.map(item => item.rowId === rowId ? { ...item, ...update } : item));
    setAnalysis(null);
    onAnalysisChange?.(null);
  }

  function removeItem(rowId) {
    setItems(current => current.filter(item => item.rowId !== rowId));
    setAnalysis(null);
    onAnalysisChange?.(null);
  }

  async function analyzeMeal() {
    setAnalyzing(true);
    setMessage(null);
    const progressId = beginProgress(t("Calculating nutrition…"));
    try {
      const requestItems = items.map(item => item.unit === "g"
        ? { fdcId: item.fdcId, grams: Number(item.quantity) }
        : { fdcId: item.fdcId, quantity: Number(item.quantity), portionIndex: Number(item.unit.slice(2)) });
      const data = await api("/app/nutrition/analyze-meal", {
        method: "POST",
        body: JSON.stringify({ items: requestItems }),
      });
      setAnalysis(data);
      onAnalysisChange?.(data);
      completeProgress(progressId);
    } catch (error) {
      failProgress(progressId);
      setAnalysis(null);
      setMessage({ type: "error", text: friendlyNutritionMessage(error) });
    } finally {
      setAnalyzing(false);
    }
  }

  async function saveMeal() {
    if (!analysis || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setMessage(null);
    const progressId = beginProgress(t("Saving your meal…"));
    try {
      const mealName = analysis.items.map(item => item.foodName).join(" + ");
      const portion = analysis.items.map(item => item.portionDescription).join(" + ");
      await api("/app/meal-history", {
        method: "POST",
        body: JSON.stringify({ mealName, mealType: "", portion, ...analysis.nutrition, nutritionDetails: analysis.items }),
      });
      await onMealSaved?.();
      completeProgress(progressId);
      setMessage({ text: "Added to meal history." });
    } catch (error) {
      failProgress(progressId);
      setMessage({ type: "error", text: friendlyNutritionMessage(error) });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <section className="nutrition-analysis-workspace" aria-labelledby="nutrition-builder-title">
      <ProgressBar operation={progressOperation} />
      <div className="section-row">
        <div>
          <h2 id="nutrition-builder-title">{t("Meal Analysis")}</h2>
          <p>{t("Enter the foods and quantities in your meal to calculate their nutritional values.")}</p>
        </div>
      </div>
      <div className="text-meal-entry">
        <label htmlFor="meal-text-input">{t("Foods and quantities")}</label>
        <textarea id="meal-text-input" rows="4" value={mealText} onChange={event => setMealText(event.target.value)} maxLength={2000} placeholder={t("2 idlis\n1 bowl sambar\n1 cup coconut chutney")} />
        <small>{t("You can enter a list or describe your meal in a sentence. Review extracted amounts before lookup.")}</small>
        <button type="button" className="primary" onClick={extractMeal} disabled={!mealText.trim()}>{t("Analyse My Meal")}</button>
      </div>
      {mealEntries.length > 0 && <div className="text-meal-review">
        <h3>{t("Review extracted foods and quantities")}</h3>
        {mealEntries.map((entry, index) => <div className="text-meal-row" key={entry.id}>
          <label>{t("Food name")}<input value={entry.foodName} onChange={event => setMealEntries(current => updateMealEntry(current, index, { foodName: event.target.value, needsReview: false }))} /></label>
          <label>{t("Quantity")}<input type="number" min="0.1" max="100" step="any" value={entry.quantity} onChange={event => setMealEntries(current => updateMealEntry(current, index, { quantity: event.target.value, needsReview: false }))} /></label>
          <label>{t("Entered unit")}<select value={entry.unit} onChange={event => setMealEntries(current => updateMealEntry(current, index, { unit: event.target.value }))}><option value="g">g</option><option value="item">{t("item")}</option><option value="piece">{t("piece")}</option><option value="bowl">{t("bowl")}</option><option value="cup">{t("cup")}</option><option value="glass">{t("glass")}</option><option value="serving">{t("serving")}</option></select></label>
          <button type="button" className="icon-button" aria-label={`${t("Remove")} ${entry.foodName}`} onClick={() => setMealEntries(current => removeMealEntry(current, index))}>×</button>
        </div>)}
        <div className="manual-food-actions">
          <button type="button" className="secondary" disabled={mealEntries.length >= MAX_MEAL_ENTRIES} onClick={() => setMealEntries(current => addBlankMealEntry(current))}>{t("Add a food manually")}</button>
          <button type="button" className="primary" onClick={confirmMealEntries}>{t("Confirm foods and find nutrition")}</button>
        </div>
        {entryNotice && <p className="dataset-note" role="status">{t(entryNotice)}</p>}
        {textConfirmedEntries.length > 0 && <p className="dataset-note">{t("Choose verified food information and a portion for each food. If a household measure is unavailable, enter grams or choose a listed portion.")}</p>}
      </div>}
      {detectedMatches.length > 0 && <section className="detected-food-matches" aria-label={t("Nutrition matches for confirmed foods")}>
        <h3>{t("Confirmed foods: nutrition matches")}</h3>
        <p className="dataset-note">{t("Review the verified food information and choose the closest match for each food. Foods without a match do not block the available items.")}</p>
        {detectedMatches.map(match => <div className="detected-food-group" key={match.name}>
          <strong>{match.name}</strong>
          {match.loading ? <span>{t("Looking up nutrition information…")}</span> : match.foods.length ? <div className="nutrition-food-results">
            {match.foods.map(food => <button key={food.fdcId} type="button" className="nutrition-food-option" onClick={() => selectFood(food, match.name)} disabled={detailsLoading}><strong>{food.description}</strong></button>)}
          </div> : <span>{t(friendlyNutritionMessage(match.error || "No matching nutrition information was found."))}</span>}
        </div>)}
      </section>}
      {searchError && <div className="notice error" role="alert">{searchError}</div>}
      {detailsLoading && <p className="dataset-note" role="status">{t("Loading food portions…")}</p>}
      {selectedFood && <div className="nutrition-add-food card">
        <div><strong>{selectedFood.description}</strong><small>{t("Verified values per 100 g")}</small></div>
        <label>
          {t("Quantity")}
          <input type="number" min="0.1" max={unit === "g" ? "10000" : "100"} step="any" value={quantity} onChange={event => setQuantity(event.target.value)} />
        </label>
        <label>
          {t("Serving unit")}
          <select value={unit} onChange={event => setUnit(event.target.value)}>
            <option value="g">g</option>
            {selectedFood.portions.map(portion => <option key={portion.index} value={`p-${portion.index}`}>{portion.description} ({portion.grams} {t("g")})</option>)}
          </select>
        </label>
        <button type="button" className="secondary" onClick={addFood}>{t("Add food item")}</button>
        {!selectedFood.portions.length && <small>{t("This record has no verified household measure. Enter the amount in grams.")}</small>}
        {selectedNutrition && <div className="selected-food-nutrition"><strong>{t("Nutrition for selected quantity")} · {selectedGrams} {t("g")}</strong><NutritionValues nutrition={selectedNutrition} translate={t} /></div>}
        {!selectedNutrition && <small>{t("Enter a quantity to preview the nutrition values for this food.")}</small>}
      </div>}
      {message && <div className={`notice ${message.type || "success"}`} role={message.type === "error" ? "alert" : "status"}>{t(message.text)}</div>}

      {items.length > 0 && <div className="nutrition-meal-items">
        <h3>{t("Meal items")}</h3>
        {items.map(item => <div className="nutrition-meal-item" key={item.rowId}>
          <strong>{item.foodName}</strong>
          <label className="sr-only" htmlFor={`nutrition-quantity-${item.rowId}`}>{t("Quantity")}</label>
          <input id={`nutrition-quantity-${item.rowId}`} type="number" min="0.1" max="100" step="any" value={item.quantity} onChange={event => updateItem(item.rowId, { quantity: event.target.value })} />
          <label className="sr-only" htmlFor={`nutrition-unit-${item.rowId}`}>{t("Serving unit")}</label>
          <select id={`nutrition-unit-${item.rowId}`} value={item.unit} onChange={event => updateItem(item.rowId, { unit: event.target.value })}>
            <option value="g">g</option>
            {item.portions.map(portion => <option key={portion.index} value={`p-${portion.index}`}>{portion.description} ({portion.grams} {t("g")})</option>)}
          </select>
          <button type="button" className="icon-button" aria-label={`${t("Remove")} ${item.foodName}`} onClick={() => removeItem(item.rowId)}>×</button>
        </div>)}
        <button type="button" className="primary" onClick={analyzeMeal} disabled={analyzing}>{analyzing ? t("Analyzing…") : t("Calculate meal nutrition")}</button>
      </div>}

      {analysis && <div className="nutrition-analysis-result card" aria-live="polite">
        <div className="section-row">
          <div><h3>{t("Meal nutrition estimate")}</h3><p>{t("Each food uses the verified match and portion you selected.")}</p></div>
          <button type="button" className="secondary" onClick={saveMeal} disabled={saving}>{saving ? t("Saving…") : t("Save meal")}</button>
        </div>
        <div className="nutrition-analysis-breakdown">
          {analysis.items.map((item, index) => <article className="nutrition-analysis-item-result" key={`${item.fdcId}-${index}`}>
            <div><strong>{item.foodName}</strong><span>{item.portionDescription} · {item.grams} g</span></div>
            <NutritionValues nutrition={item.nutrition} translate={t} />
          </article>)}
        </div>
        <div className="nutrition-analysis-total">
          <h3>{t("Total meal nutrition")}</h3>
          <NutritionValues nutrition={analysis.nutrition} translate={t} />
        </div>
        <p className="dataset-note">{t("Values use the portions or gram amounts you selected. Any missing information stays unavailable.")}</p>
        {analysis.warnings?.length > 0 && <div className="notice error"><strong>{t("Dietary warnings")}</strong><ul>{analysis.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul><p>{t("Check ingredients directly; this warning is not a medical safety assessment.")}</p></div>}
      </div>}
    </section>
  );
}
