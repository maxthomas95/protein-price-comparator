import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareRows, derive, gramsIn, validateItem } from '../public/js/calc.js';
import { SAMPLES } from '../public/js/samples.js';

const close = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('unit conversion', () => {
  close(gramsIn(1, 'lb'), 453.59237);
  close(gramsIn(16, 'oz'), 453.59237);
  assert.equal(gramsIn(2, 'kg'), 2000);
  assert.equal(gramsIn(0, 'g'), 0);
  assert.equal(gramsIn(5, 'stone'), 0);
});

test('chicken: $2.49/lb at 31 g per 100 g', () => {
  const d = derive(SAMPLES[0], 30);
  assert.ok(d.valid);
  close(d.costPerGram, 2.49 / 453.59237 / 0.31);
  close(d.costPerTarget, 0.5312, 1e-3);
});

test('whey: $39.99 for 5 lb, 25 g per 32 g scoop', () => {
  const d = derive(SAMPLES[1], 30);
  close(d.costPerTarget, 39.99 / (5 * 453.59237) / (25 / 32) * 30);
  close(d.packageProtein, 5 * 453.59237 * 25 / 32, 1e-6);
});

test('target grams scale linearly', () => {
  close(derive(SAMPLES[2], 60).costPerTarget, derive(SAMPLES[2], 30).costPerTarget * 2);
});

test('rejects impossible protein amounts', () => {
  assert.equal(validateItem({ ...SAMPLES[0], proteinPer100g: 101 }).valid, false);
  assert.equal(validateItem({ ...SAMPLES[1], proteinPerServing: 40 }).valid, false);
  assert.equal(validateItem({ ...SAMPLES[1], proteinPerServing: 32 }).valid, true);
});

test('missing fields give a reason, not NaN', () => {
  const d = derive({ name: 'x', priceMode: 'totalPrice', priceTotal: 5, proteinBasis: 'per100g', proteinPer100g: 10 });
  assert.equal(d.valid, false);
  assert.match(d.reason, /package size/);
});

test('no winner or comparison bar for a single calculable match', () => {
  const row = { d: derive(SAMPLES[0]) };
  const missing = { d: derive({ name: 'Missing price' }) };
  assert.deepEqual(compareRows([]), { best: null, max: 0, count: 0 });
  assert.deepEqual(compareRows([row]), { best: null, max: 0, count: 1 });
  assert.deepEqual(compareRows([row, missing]), { best: null, max: 0, count: 1 });
});

test('compares valid matches by target cost regardless of sort order', () => {
  const a = { d: derive(SAMPLES[0], 45) };
  const b = { d: derive(SAMPLES[1], 45) };
  const result = compareRows([b, { d: { valid: false } }, a]);
  assert.equal(result.best, a);
  assert.equal(result.max, b.d.costPerTarget);
  assert.equal(result.count, 2);
});
