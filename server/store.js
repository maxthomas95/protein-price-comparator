// State store: one JSON file, written atomically, one writer at a time.
//
// Sync model (several devices, one dataset): every item carries `updatedAt` (client clock, ms).
// A write is applied only if it is newer than what the server holds, so a stale edit replayed
// from an offline phone cannot overwrite a newer edit made on the desktop. Deletes leave a
// tombstone with the same rule, so a replayed edit cannot resurrect a deleted item unless it
// was made after the delete (that is how Undo works).

import { promises as fs } from 'node:fs';
import path from 'node:path';

export const UNITS = ['g', 'kg', 'oz', 'lb'];
const PRICE_MODES = ['unitPrice', 'totalPrice'];
const PROTEIN_BASES = ['per100g', 'perServing'];
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_ITEMS = 2000;
const TOMBSTONE_TTL_MS = 90 * 24 * 3600 * 1000;
const FUTURE_SKEW_MS = 5 * 60 * 1000;

export const DEFAULT_SETTINGS = { currencySymbol: '$', targetGrams: 30, updatedAt: 0 };

export class ValidationError extends Error {}

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v, max = 1e7) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null);
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

function stamp(v, now) {
  const t = num(v, Number.MAX_SAFE_INTEGER);
  if (t === null) return now;
  return Math.min(t, now + FUTURE_SKEW_MS); // a phone with a wrong clock can't win forever
}

/** Keep known fields only, with types and ranges enforced. Throws ValidationError. */
export function sanitizeItem(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') throw new ValidationError('item must be an object');
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) throw new ValidationError('invalid id');
  const name = str(raw.name, 120);
  if (!name) throw new ValidationError('name is required');
  const quality = Number.isInteger(raw.quality) && raw.quality >= 0 && raw.quality <= 10 ? raw.quality : null;
  const updatedAt = stamp(raw.updatedAt, now);
  return {
    id: raw.id,
    name,
    brand: str(raw.brand, 80),
    store: str(raw.store, 80),
    notes: str(raw.notes, 1000),
    favorite: raw.favorite === true,
    quality,
    priceMode: pick(raw.priceMode, PRICE_MODES, 'unitPrice'),
    unitPrice: num(raw.unitPrice),
    unitPriceUnit: pick(raw.unitPriceUnit, UNITS, 'lb'),
    priceTotal: num(raw.priceTotal),
    packageAmount: num(raw.packageAmount),
    packageUnit: pick(raw.packageUnit, UNITS, 'lb'),
    proteinBasis: pick(raw.proteinBasis, PROTEIN_BASES, 'per100g'),
    proteinPer100g: num(raw.proteinPer100g, 100),
    servingSizeAmount: num(raw.servingSizeAmount),
    servingSizeUnit: pick(raw.servingSizeUnit, UNITS, 'g'),
    proteinPerServing: num(raw.proteinPerServing),
    createdAt: Math.min(stamp(raw.createdAt, now), updatedAt),
    updatedAt,
  };
}

export function sanitizeSettings(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') throw new ValidationError('settings must be an object');
  const targetGrams = Number.isInteger(raw.targetGrams) && raw.targetGrams >= 1 && raw.targetGrams <= 1000
    ? raw.targetGrams : DEFAULT_SETTINGS.targetGrams;
  return {
    currencySymbol: str(raw.currencySymbol, 4) || DEFAULT_SETTINGS.currencySymbol,
    targetGrams,
    updatedAt: stamp(raw.updatedAt, now),
  };
}

function emptyState() {
  return { schema: 2, rev: 0, items: {}, tombstones: {}, settings: { ...DEFAULT_SETTINGS } };
}

/** Accept the v0.1 API format ({items: [...], settings}) as well as schema 2. */
function upgrade(data, now) {
  if (data && data.schema === 2) return data;
  const state = emptyState();
  if (data && Array.isArray(data.items)) {
    for (const raw of data.items) {
      try {
        const item = sanitizeItem({ ...raw, createdAt: raw.createdAt ?? 0, updatedAt: raw.updatedAt ?? 0 }, now);
        state.items[item.id] = item;
      } catch { /* skip unusable legacy rows */ }
    }
  }
  if (data && data.settings) state.settings = sanitizeSettings({ ...data.settings, updatedAt: 0 }, now);
  return state;
}

export async function openStore(dataDir) {
  const file = path.join(dataDir, 'state.json');
  const tmp = path.join(dataDir, 'state.json.tmp');
  await fs.mkdir(dataDir, { recursive: true });

  let state;
  try {
    state = upgrade(JSON.parse(await fs.readFile(file, 'utf8')), Date.now());
  } catch (err) {
    if (err.code !== 'ENOENT') {
      // Never start over a file we can't read: an empty start would overwrite it on the next save.
      throw new Error(`cannot read ${file} (${err.message}); fix or move it aside, then restart`);
    }
    state = emptyState();
  }

  let queue = Promise.resolve();
  function persist() {
    const json = JSON.stringify(state, null, 1);
    const write = queue.then(async () => {
      const fh = await fs.open(tmp, 'w');
      try { await fh.writeFile(json, 'utf8'); await fh.sync(); } finally { await fh.close(); }
      await fs.rename(tmp, file);
    });
    queue = write.catch(() => {}); // keep the chain alive; the caller sees the error
    return write;
  }

  function prune(now) {
    // By server time: a client clock can be wrong, and pruning early would let an old edit resurrect.
    for (const [id, t] of Object.entries(state.tombstones)) {
      if (now - t.seen > TOMBSTONE_TTL_MS) delete state.tombstones[id];
    }
  }

  // Mutations update memory synchronously (so concurrent requests see each other), then persist.
  async function commit() { state.rev += 1; await persist(); return state.rev; }

  return {
    snapshot() {
      const items = Object.values(state.items).sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
      return { rev: state.rev, items, settings: state.settings };
    },

    async putItem(raw) {
      const now = Date.now();
      const item = sanitizeItem(raw, now);
      const current = state.items[item.id];
      if (current && current.updatedAt > item.updatedAt) return { status: 'stale', item: current, rev: state.rev };
      const tomb = state.tombstones[item.id];
      if (!current && tomb && tomb.at >= item.updatedAt) return { status: 'deleted', rev: state.rev };
      if (!current && Object.keys(state.items).length >= MAX_ITEMS) throw new ValidationError('too many items');
      if (current) item.createdAt = current.createdAt;
      state.items[item.id] = item;
      delete state.tombstones[item.id];
      return { status: 'ok', item, rev: await commit() };
    },

    async deleteItem(id, deletedAt) {
      if (typeof id !== 'string' || !ID_RE.test(id)) throw new ValidationError('invalid id');
      const now = Date.now();
      const at = stamp(deletedAt, now);
      const current = state.items[id];
      if (current && current.updatedAt > at) return { status: 'stale', item: current, rev: state.rev };
      if (!current && state.tombstones[id]) return { status: 'ok', rev: state.rev };
      delete state.items[id];
      state.tombstones[id] = { at, seen: now };
      prune(now);
      return { status: 'ok', rev: await commit() };
    },

    async putSettings(raw) {
      const settings = sanitizeSettings(raw);
      if (state.settings.updatedAt > settings.updatedAt) return { status: 'stale', settings: state.settings, rev: state.rev };
      state.settings = settings;
      return { status: 'ok', settings, rev: await commit() };
    },

    /** Add items as new copies (fresh ids when taken). Used for the old-browser import and JSON import. */
    async importItems(list, makeId) {
      if (!Array.isArray(list)) throw new ValidationError('items must be an array');
      const now = Date.now();
      let added = 0;
      for (const raw of list.slice(0, MAX_ITEMS)) {
        if (Object.keys(state.items).length >= MAX_ITEMS) break;
        let item;
        try {
          const id = typeof raw?.id === 'string' && ID_RE.test(raw.id) && !state.items[raw.id] && !state.tombstones[raw.id]
            ? raw.id : makeId();
          item = sanitizeItem({ ...raw, id, createdAt: now + added, updatedAt: now }, now);
        } catch { continue; }
        state.items[item.id] = item;
        added += 1;
      }
      return { added, rev: added ? await commit() : state.rev };
    },

    async flush() { await queue; },
  };
}
