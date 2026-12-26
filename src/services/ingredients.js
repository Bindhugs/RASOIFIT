const INGREDIENT_ALIASES = new Map([
  ["aloo", "potato"],
  ["besan", "besan flour"],
  ["gram flour", "besan flour"],
  ["chickpea flour", "besan flour"],
  ["atta", "wheat flour"],
  ["whole wheat flour", "wheat flour"],
  ["pyaaz", "onion"],
  ["pyaz", "onion"],
  ["tamatar", "tomato"],
  ["palak", "spinach"],
  ["chawal", "rice"],
  ["oat", "oats"],
  ["rolled oats", "oats"],
  ["lentil", "dal"],
  ["red lentil", "dal"],
  ["toor dal", "dal"],
  ["masoor dal", "dal"],
  ["dahi", "yogurt"],
  ["curd", "yogurt"],
  ["flattened rice", "poha"],
  ["groundnut", "peanut"],
  ["groundnuts", "peanut"],
]);

export function parseIngredientInput(value) {
  return String(value || "")
    .split(",")
    .map(item => item.trim())
    .filter(Boolean);
}

export function replaceIngredient(ingredients, index, value) {
  return uniqueIngredients([
    ...ingredients.slice(0, index),
    ...parseIngredientInput(value),
    ...ingredients.slice(index + 1),
  ]);
}

export function uniqueIngredients(ingredients) {
  const seen = new Set();
  return ingredients.filter(ingredient => {
    const raw = ingredient.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    if (!raw) return false;
    let key = INGREDIENT_ALIASES.get(raw);
    if (!key) {
      const words = raw.split(" ");
      const last = words[words.length - 1];
      if (last?.length > 3) {
        if (/ies$/.test(last)) words[words.length - 1] = `${last.slice(0, -3)}y`;
        else if (/(ches|shes|xes|zes|sses|oes)$/.test(last)) words[words.length - 1] = last.slice(0, -2);
        else if (/s$/.test(last) && !/ss$/.test(last)) words[words.length - 1] = last.slice(0, -1);
      }
      const singular = words.join(" ");
      key = INGREDIENT_ALIASES.get(singular) || singular;
    }
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
