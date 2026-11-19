// Display formatting.

export function money(value, symbol = '$', decimals = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${symbol}${value.toFixed(decimals)}`;
}

/** Cost per gram: small numbers, so 3 decimals ($0.018). */
export const perGram = (value, symbol) => money(value, symbol, 3);

export function num(value, max = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return Number(value.toFixed(max)).toString();
}

export function priceSummary(item, symbol = '$') {
  if (item.priceMode === 'unitPrice' && item.unitPrice) {
    return `${money(item.unitPrice, symbol)} / ${item.unitPriceUnit}`;
  }
  if (item.priceMode === 'totalPrice' && item.priceTotal && item.packageAmount) {
    return `${money(item.priceTotal, symbol)} for ${num(item.packageAmount)} ${item.packageUnit}`;
  }
  return '—';
}

export function proteinSummary(item) {
  if (item.proteinBasis === 'per100g' && item.proteinPer100g) {
    return `${num(item.proteinPer100g, 1)} g / 100 g`;
  }
  if (item.proteinBasis === 'perServing' && item.proteinPerServing && item.servingSizeAmount) {
    return `${num(item.proteinPerServing, 1)} g / ${num(item.servingSizeAmount)} ${item.servingSizeUnit} serving`;
  }
  return '—';
}

/** "1.8×" relative to the cheapest item. */
export function ratio(value) {
  if (!Number.isFinite(value)) return '';
  return `${value < 10 ? value.toFixed(1) : Math.round(value)}×`;
}
