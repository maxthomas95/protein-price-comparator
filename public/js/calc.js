// Pure calculations: unit conversion, validation, cost per gram of protein.
// Shared by the browser and the Node tests.

export const GRAMS_PER = { g: 1, kg: 1000, oz: 28.349523125, lb: 453.59237 };

export function gramsIn(amount, unit) {
  const factor = GRAMS_PER[unit];
  return isPositive(amount) && factor ? amount * factor : 0;
}

export function isPositive(n) {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

/** @returns {{valid: true} | {valid: false, reason: string}} */
export function validateItem(item) {
  if (!item.name || !item.name.trim()) return { valid: false, reason: 'Name is required' };

  if (item.priceMode === 'unitPrice') {
    if (!isPositive(item.unitPrice)) return { valid: false, reason: 'Enter the price per unit' };
    if (!GRAMS_PER[item.unitPriceUnit]) return { valid: false, reason: 'Choose a unit for the price' };
  } else if (item.priceMode === 'totalPrice') {
    if (!isPositive(item.priceTotal)) return { valid: false, reason: 'Enter the package price' };
    if (!isPositive(item.packageAmount)) return { valid: false, reason: 'Enter the package size' };
    if (!GRAMS_PER[item.packageUnit]) return { valid: false, reason: 'Choose a unit for the package' };
  } else {
    return { valid: false, reason: 'Choose how the price is given' };
  }

  if (item.proteinBasis === 'per100g') {
    if (!isPositive(item.proteinPer100g)) return { valid: false, reason: 'Enter protein per 100 g' };
    if (item.proteinPer100g > 100) return { valid: false, reason: 'Protein per 100 g can’t be more than 100 g' };
  } else if (item.proteinBasis === 'perServing') {
    if (!isPositive(item.servingSizeAmount)) return { valid: false, reason: 'Enter the serving size' };
    if (!GRAMS_PER[item.servingSizeUnit]) return { valid: false, reason: 'Choose a unit for the serving' };
    if (!isPositive(item.proteinPerServing)) return { valid: false, reason: 'Enter protein per serving' };
    if (item.proteinPerServing > gramsIn(item.servingSizeAmount, item.servingSizeUnit)) {
      return { valid: false, reason: 'Protein per serving can’t weigh more than the serving' };
    }
  } else {
    return { valid: false, reason: 'Choose how protein is given' };
  }
  return { valid: true };
}

/** Grams of protein per gram of product. Assumes a valid item. */
export function proteinDensity(item) {
  return item.proteinBasis === 'per100g'
    ? item.proteinPer100g / 100
    : item.proteinPerServing / gramsIn(item.servingSizeAmount, item.servingSizeUnit);
}

/** Price per gram of product. Assumes a valid item. */
export function pricePerGramProduct(item) {
  return item.priceMode === 'unitPrice'
    ? item.unitPrice / gramsIn(1, item.unitPriceUnit)
    : item.priceTotal / gramsIn(item.packageAmount, item.packageUnit);
}

/**
 * Derived values for display and sorting.
 * @returns {{valid: boolean, reason?: string, costPerGram?: number, costPerTarget?: number,
 *   pricePerGramProduct?: number, packageProtein?: number, servings?: number}}
 */
export function derive(item, targetGrams = 30) {
  const check = validateItem(item);
  if (!check.valid) return check;

  const density = proteinDensity(item);
  const perGramProduct = pricePerGramProduct(item);
  const costPerGram = perGramProduct / density;
  const result = {
    valid: true,
    costPerGram,
    costPerTarget: costPerGram * targetGrams,
    pricePerGramProduct: perGramProduct,
  };
  if (item.priceMode === 'totalPrice') {
    const grams = gramsIn(item.packageAmount, item.packageUnit);
    result.packageProtein = grams * density;
    result.servings = result.packageProtein / targetGrams;
  }
  return result;
}

/** Only compare items with usable prices in the current search or favorites view. */
export function compareRows(rows) {
  const valid = rows.filter((r) => r.d.valid);
  if (valid.length < 2) return { best: null, max: 0, count: valid.length };
  const best = valid.reduce((a, b) => b.d.costPerTarget < a.d.costPerTarget ? b : a);
  const max = valid.reduce((m, r) => Math.max(m, r.d.costPerTarget), 0);
  return { best, max, count: valid.length };
}
