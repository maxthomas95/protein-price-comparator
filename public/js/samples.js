// Example items, offered from the empty state and Settings. Never added automatically.

export const SAMPLES = [
  {
    name: 'Chicken breast', brand: 'Kirkland', store: 'Costco', quality: 8,
    notes: 'Lean, versatile',
    priceMode: 'unitPrice', unitPrice: 2.49, unitPriceUnit: 'lb',
    proteinBasis: 'per100g', proteinPer100g: 31,
  },
  {
    name: 'Whey isolate', brand: 'ON', store: 'Amazon', quality: 9,
    notes: 'Post-workout',
    priceMode: 'totalPrice', priceTotal: 39.99, packageAmount: 5, packageUnit: 'lb',
    proteinBasis: 'perServing', servingSizeAmount: 32, servingSizeUnit: 'g', proteinPerServing: 25,
  },
  {
    name: 'Greek yogurt (2%)', brand: 'Fage', store: 'Kroger', quality: 7,
    notes: 'Snacks',
    priceMode: 'totalPrice', priceTotal: 5.49, packageAmount: 32, packageUnit: 'oz',
    proteinBasis: 'per100g', proteinPer100g: 10,
  },
  {
    name: 'Eggs, large (dozen)', brand: '', store: 'Aldi', quality: 8,
    notes: '',
    priceMode: 'totalPrice', priceTotal: 3.29, packageAmount: 24, packageUnit: 'oz',
    proteinBasis: 'per100g', proteinPer100g: 12.6,
  },
];

// The old version seeded these three rows; skip them on import unless they were edited.
const OLD_DEMO = [
  'Chicken breast|Kirkland|2.49|31',
  'Whey isolate|ON|39.99|25',
  'Greek yogurt (2%)|Fage|5.49|10',
];

export function isUntouchedSample(item) {
  const price = item.priceMode === 'unitPrice' ? item.unitPrice : item.priceTotal;
  const protein = item.proteinBasis === 'per100g' ? item.proteinPer100g : item.proteinPerServing;
  return OLD_DEMO.includes(`${item.name}|${item.brand}|${price}|${protein}`);
}
