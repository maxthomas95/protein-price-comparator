// Protein Price Comparator: rendering and interaction.

import { derive, compareRows } from './calc.js';
import * as fmt from './format.js';
import { qs, qsa, h, icon, on, parseNum } from './dom.js';
import { createSync, newId, legacyItems, markLegacyHandled, DEFAULT_SETTINGS } from './sync.js';
import { SAMPLES } from './samples.js';

const UI_KEY = 'ppc:ui';
const THEME_KEY = 'ppc:theme';
const DEFAULT_DIR = { costPerTarget: 'asc', quality: 'desc', name: 'asc', store: 'asc', updatedAt: 'desc' };

let data = { items: [], settings: { ...DEFAULT_SETTINGS }, loaded: false };
let ui = { search: '', filter: 'all', sortKey: 'costPerTarget', sortDir: 'asc' };
let editing = null; // { item, isNew }
let formDirty = false;
let qualitySet = false;
let legacy = [];

try { Object.assign(ui, JSON.parse(localStorage.getItem(UI_KEY) || '{}'), { search: '' }); } catch { /* defaults */ }
if (!(ui.sortKey in DEFAULT_DIR)) ui.sortKey = 'costPerTarget';

const el = {
  list: qs('#list'),
  empty: qs('#empty'),
  best: qs('#best'),
  search: qs('#search'),
  sortKey: qs('#sort-key'),
  sortDir: qs('#sort-dir'),
  sync: qs('#sync-status'),
  toasts: qs('#toasts'),
  itemDialog: qs('#item-dialog'),
  itemForm: qs('#item-form'),
  settingsDialog: qs('#settings-dialog'),
  settingsForm: qs('#settings-form'),
  legacyBanner: qs('#legacy-banner'),
};

const sync = createSync({
  onChange(view) {
    data = view;
    if (data.loaded && !legacy.length) legacy = legacyItems();
    render();
  },
  onStatus: renderStatus,
  onNotice: (msg) => toast(msg),
});

// ---------- derived data ----------

function target() { return data.settings.targetGrams || 30; }
function symbol() { return data.settings.currencySymbol || '$'; }

function visibleRows() {
  const q = ui.search.trim().toLowerCase();
  let rows = data.items.map((item) => ({ item, d: derive(item, target()) }));
  if (ui.filter === 'favorites') rows = rows.filter((r) => r.item.favorite);
  if (q) {
    rows = rows.filter(({ item }) =>
      [item.name, item.brand, item.store, item.notes].some((s) => s && s.toLowerCase().includes(q)));
  }
  const dir = ui.sortDir === 'asc' ? 1 : -1;
  const text = (s) => (s || '').toLocaleLowerCase();
  rows.sort((a, b) => {
    // Rows that can't be calculated, and unrated rows when sorting by quality, always go last.
    if (a.d.valid !== b.d.valid) return a.d.valid ? -1 : 1;
    switch (ui.sortKey) {
      case 'quality': {
        const qa = a.item.quality ?? null, qb = b.item.quality ?? null;
        if ((qa === null) !== (qb === null)) return qa === null ? 1 : -1;
        if (qa !== qb) return (qa - qb) * dir;
        break;
      }
      case 'name': return text(a.item.name).localeCompare(text(b.item.name)) * dir;
      case 'store': return (text(a.item.store).localeCompare(text(b.item.store)) * dir)
        || text(a.item.name).localeCompare(text(b.item.name));
      case 'updatedAt': return ((a.item.updatedAt || 0) - (b.item.updatedAt || 0)) * dir;
      default: break;
    }
    if (a.d.valid && b.d.valid) return (a.d.costPerTarget - b.d.costPerTarget) * (ui.sortKey === 'costPerTarget' ? dir : 1);
    return 0;
  });
  return rows;
}

// ---------- rendering ----------

function render() {
  const rows = visibleRows();
  const { best, max, count } = compareRows(rows);

  renderBest(best, count);
  el.list.dataset.sort = ui.sortKey;
  el.list.replaceChildren(...rows.map((r) => renderRow(r, best, max)));
  renderEmpty(rows.length);
  renderControls();
  renderLegacy();
}

function renderBest(best, count) {
  el.best.classList.toggle('hidden', !best);
  if (!best) return;
  const group = ui.search.trim() ? 'matches' : ui.filter === 'favorites' ? 'favorites' : 'items';
  qs('#best-label').textContent = `Best value · ${count} ${group}`;
  qs('#best-name').textContent = best.item.name;
  qs('#best-meta').textContent = [best.item.brand, best.item.store].filter(Boolean).join(' · ') || fmt.priceSummary(best.item, symbol());
  const price = fmt.money(best.d.costPerTarget, symbol());
  qs('#best-price').textContent = price;
  el.best.classList.toggle('long-price', price.length > 6);
  qs('#best-unit').textContent = `per ${target()} g protein`;
}

function renderRow({ item, d }, best, max) {
  const isBest = best && best.item.id === item.id && d.valid;
  const meta = [item.brand, item.store].filter(Boolean).join(' · ');

  const price = fmt.money(d.costPerTarget, symbol());
  const value = d.valid
    ? h('div', { class: 'item-value', role: 'group', 'aria-label': `Cost per ${target()} g of protein` },
      h('span', { class: price.length > 9 ? 'value-price wide' : 'value-price' }, price),
      best
        ? h('span', { class: 'value-rel', title: isBest ? 'Lowest cost' : 'Times the lowest cost' },
          isBest ? 'Best' : fmt.ratio(d.costPerTarget / best.d.costPerTarget))
        : h('span', { class: 'value-rel solo' }, `per ${target()} g`),
      best ? barEl(d.costPerTarget / max) : null)
    : h('div', { class: 'item-value' }, h('span', { class: 'value-invalid', title: d.reason }, 'Incomplete'));

  const fav = h('button', {
    class: 'fav', type: 'button', 'aria-pressed': String(Boolean(item.favorite)),
    'aria-label': item.favorite ? `Remove ${item.name} from favorites` : `Add ${item.name} to favorites`,
    dataset: { action: 'favorite' },
  }, icon('star'));

  return h('li', { class: `item${isBest ? ' is-best' : ''}${d.valid ? '' : ' is-invalid'}`, dataset: { id: item.id } },
    fav,
    h('button', { class: 'item-main', type: 'button', dataset: { action: 'edit' }, title: 'Edit item' },
      h('span', { class: 'visually-hidden' }, 'Edit '),
      h('span', { class: 'item-name' }, item.name),
      meta ? h('span', { class: 'item-meta' }, meta) : null),
    h('div', { class: 'item-facts' },
      h('span', { class: 'fact fact-price' }, fmt.priceSummary(item, symbol())),
      h('span', { class: 'fact fact-protein' }, fmt.proteinSummary(item)),
      h('span', { class: 'fact fact-gram' }, d.valid ? `${fmt.perGram(d.costPerGram, symbol())}` : '—'),
      h('span', { class: 'fact fact-quality' },
        item.quality == null ? null : h('span', { class: 'quality-label' }, 'Quality '),
        item.quality == null ? 'Unrated' : `${item.quality}/10`)),
    value,
    h('div', { class: 'item-actions' },
      h('button', { class: 'btn-icon', type: 'button', dataset: { action: 'duplicate' }, 'aria-label': `Duplicate ${item.name}`, title: 'Duplicate' }, icon('copy')),
      h('button', { class: 'btn-icon danger', type: 'button', dataset: { action: 'delete' }, 'aria-label': `Delete ${item.name}`, title: 'Delete' }, icon('trash'))));
}

function barEl(fraction) {
  const fill = h('span', { class: 'bar-fill' });
  fill.style.setProperty('--w', `${Math.max(4, Math.round(fraction * 100))}%`);
  return h('span', { class: 'bar', 'aria-hidden': 'true' }, fill);
}

function renderEmpty(shown) {
  const noItems = data.items.length === 0;
  // Before the first load (no cached copy yet) show nothing rather than a misleading "no items".
  const show = shown === 0 && (data.loaded || !noItems);
  el.empty.classList.toggle('hidden', !show);
  qs('.toolbar').classList.toggle('hidden', show && noItems && !ui.search && ui.filter === 'all');
  qs('.list-head').classList.toggle('hidden', shown === 0);
  if (!show) return;
  qs('#empty-title').textContent = noItems ? 'No items yet' : 'Nothing matches';
  qs('#empty-text').textContent = noItems
    ? `Add your first item to see what ${target()} g of protein costs.`
    : 'Try another search, or show all items.';
  qs('#empty-actions').classList.toggle('hidden', !noItems);
}

function renderControls() {
  if (el.search.value !== ui.search) el.search.value = ui.search;
  qs(`input[name="filter"][value="${ui.filter}"]`).checked = true;
  el.sortKey.value = ui.sortKey;
  qs('option[value="costPerTarget"]', el.sortKey).textContent = `Cost / ${target()} g`;
  qs('#head-target').textContent = `Cost per ${target()} g`;
  el.sortDir.classList.toggle('is-desc', ui.sortDir === 'desc');
  el.sortDir.setAttribute('aria-label', ui.sortDir === 'asc' ? 'Sorted ascending; reverse' : 'Sorted descending; reverse');
}

function renderStatus({ state, pending }) {
  const text = {
    loading: 'Connecting…',
    synced: 'Synced',
    saving: 'Saving…',
    offline: pending ? `Offline · ${pending} change${pending === 1 ? '' : 's'} waiting` : 'Offline · saved copy',
  }[state];
  el.sync.dataset.state = state;
  qs('.sync-text', el.sync).textContent = text;
}

function renderLegacy() {
  el.legacyBanner.classList.toggle('hidden', !legacy.length);
  if (legacy.length) {
    qs('#legacy-text').textContent =
      `This browser still has ${legacy.length} item${legacy.length === 1 ? '' : 's'} from the old version. ` +
      'Import them so every device sees them?';
  }
}

// ---------- toasts ----------

function toast(message, action) {
  const node = h('div', { class: 'toast', role: 'status' }, h('span', {}, message));
  let timer;
  const close = () => { clearTimeout(timer); node.classList.add('leaving'); setTimeout(() => node.remove(), 200); };
  if (action) {
    node.append(h('button', { class: 'toast-action', type: 'button', onclick: () => { action.run(); close(); } }, action.label));
  }
  el.toasts.append(node);
  timer = setTimeout(close, action ? 6000 : 4000);
}

// ---------- item editor ----------

const F = (name) => el.itemForm.elements[name];

function openEditor(item, isNew) {
  editing = { item, isNew };
  formDirty = false;
  el.itemForm.reset();
  qs('#item-title').textContent = isNew ? (item.name ? 'Duplicate item' : 'Add item') : 'Edit item';
  qs('#item-delete').classList.toggle('hidden', isNew);
  qs('#item-duplicate').classList.toggle('hidden', isNew);

  F('name').value = item.name || '';
  F('brand').value = item.brand || '';
  F('store').value = item.store || '';
  F('notes').value = item.notes || '';
  F('favorite').checked = Boolean(item.favorite);
  for (const key of ['priceTotal', 'packageAmount', 'unitPrice', 'proteinPerServing', 'servingSizeAmount', 'proteinPer100g']) {
    F(key).value = item[key] ?? '';
  }
  F('packageUnit').value = item.packageUnit || 'lb';
  F('unitPriceUnit').value = item.unitPriceUnit || 'lb';
  F('servingSizeUnit').value = item.servingSizeUnit || 'g';
  qs(`input[name="priceMode"][value="${item.priceMode || 'totalPrice'}"]`, el.itemForm).checked = true;
  qs(`input[name="proteinBasis"][value="${item.proteinBasis || 'perServing'}"]`, el.itemForm).checked = true;
  setQuality(item.quality ?? null);
  qs('details.more', el.itemForm).open = Boolean(item.notes || item.quality !== null && item.quality !== undefined);

  const stores = [...new Set(data.items.map((i) => i.store).filter(Boolean))].sort();
  qs('#store-list').replaceChildren(...stores.map((s) => h('option', { value: s })));
  qsa('.currency', el.itemForm).forEach((n) => { n.textContent = symbol(); });
  qs('#pv-target-label').textContent = `per ${target()} g protein`;

  updateModes();
  updatePreview(false);
  el.itemDialog.showModal();
  if (isNew) F('name').focus();
}

function setQuality(value) {
  qualitySet = value !== null;
  F('quality').value = qualitySet ? value : 5;
  F('quality').classList.toggle('unset', !qualitySet);
  qs('#quality-out').textContent = qualitySet ? `${value}/10` : 'not rated';
}

function updateModes() {
  const mode = qs('input[name="priceMode"]:checked', el.itemForm).value;
  const basis = qs('input[name="proteinBasis"]:checked', el.itemForm).value;
  qsa('[data-mode]', el.itemForm).forEach((n) => n.classList.toggle('hidden', n.dataset.mode !== mode));
  qsa('[data-basis]', el.itemForm).forEach((n) => n.classList.toggle('hidden', n.dataset.basis !== basis));
}

function formItem() {
  const base = editing.item;
  const mode = qs('input[name="priceMode"]:checked', el.itemForm).value;
  const basis = qs('input[name="proteinBasis"]:checked', el.itemForm).value;
  return {
    ...base,
    id: base.id,
    name: F('name').value.trim(),
    brand: F('brand').value.trim(),
    store: F('store').value.trim(),
    notes: F('notes').value.trim(),
    favorite: F('favorite').checked,
    quality: qualitySet ? Number(F('quality').value) : null,
    priceMode: mode,
    priceTotal: parseNum(F('priceTotal').value),
    packageAmount: parseNum(F('packageAmount').value),
    packageUnit: F('packageUnit').value,
    unitPrice: parseNum(F('unitPrice').value),
    unitPriceUnit: F('unitPriceUnit').value,
    proteinBasis: basis,
    proteinPerServing: parseNum(F('proteinPerServing').value),
    servingSizeAmount: parseNum(F('servingSizeAmount').value),
    servingSizeUnit: F('servingSizeUnit').value,
    proteinPer100g: parseNum(F('proteinPer100g').value),
    createdAt: base.createdAt || Date.now(),
  };
}

function updatePreview(showError) {
  const d = derive(formItem(), target());
  const err = qs('#pv-error');
  qs('#pv-target').textContent = d.valid ? fmt.money(d.costPerTarget, symbol()) : '—';
  qs('#pv-gram').textContent = d.valid ? fmt.perGram(d.costPerGram, symbol()) : '—';
  const pkg = qs('.pv-package', el.itemForm);
  pkg.classList.toggle('hidden', !(d.valid && d.packageProtein));
  if (d.valid && d.packageProtein) {
    const n = Math.round(d.servings);
    qs('#pv-package').textContent =
      `${Math.round(d.packageProtein).toLocaleString()} g protein in the package (${n < 1 ? 'under 1' : `about ${n}`} × ${target()} g)`;
  }
  // The first missing field is a hint while typing and an error after a failed save.
  const starting = editing.isNew && !formDirty && !showError;
  const reason = d.valid ? '' : starting ? 'Enter a price and protein amount to see the cost.' : d.reason;
  err.textContent = reason;
  err.classList.toggle('hidden', !reason);
  err.classList.toggle('is-error', Boolean(showError && reason));
  return d;
}

function saveEditor() {
  const item = formItem();
  const d = updatePreview(true);
  if (!d.valid) {
    shake(qs('.preview', el.itemForm));
    return;
  }
  sync.putItem(item);
  el.itemDialog.close();
  if (editing.isNew) toast(`Added “${item.name}”`);
}

function shake(node) {
  node.classList.remove('shake');
  void node.offsetWidth; // restart the animation
  node.classList.add('shake');
}

function removeItem(item) {
  sync.deleteItem(item.id);
  toast(`Deleted “${item.name}”`, { label: 'Undo', run: () => sync.putItem(item) });
}

function duplicate(item) {
  const { id, createdAt, updatedAt, ...rest } = item;
  openEditor({ ...rest, id: newId(), name: `${item.name} (copy)`, favorite: false }, true);
}

function blankItem() {
  return { id: newId(), priceMode: 'totalPrice', proteinBasis: 'perServing', quality: null, favorite: false };
}

// ---------- settings ----------

function currentTheme() {
  try { return localStorage.getItem(THEME_KEY) || 'system'; } catch { return 'system'; }
}

function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme === 'light' ? 'paper' : 'dark';
  else delete document.documentElement.dataset.theme;
  try {
    if (theme === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, theme);
  } catch { /* per-session only */ }
}

function openSettings() {
  const f = el.settingsForm.elements;
  f.targetGrams.value = target();
  f.currencySymbol.value = symbol();
  qs(`input[name="theme"][value="${currentTheme()}"]`, el.settingsForm).checked = true;
  el.settingsDialog.showModal();
}

function saveSettings() {
  const f = el.settingsForm.elements;
  const grams = parseInt(f.targetGrams.value, 10);
  const next = {
    targetGrams: Number.isInteger(grams) && grams >= 1 && grams <= 1000 ? grams : 30,
    currencySymbol: f.currencySymbol.value.trim() || '$',
  };
  if (next.targetGrams !== target() || next.currencySymbol !== symbol()) sync.putSettings(next);
  applyTheme(qs('input[name="theme"]:checked', el.settingsForm).value);
  el.settingsDialog.close();
}

async function importList(items, what) {
  try {
    const added = await sync.importItems(items);
    toast(added ? `Added ${added} ${added === 1 ? 'item' : 'items'}${what}` : 'Nothing to add');
    return true;
  } catch (err) {
    toast(`Import failed: ${navigator.onLine ? err.message : 'you’re offline'}`);
    return false;
  }
}

// ---------- events ----------

function saveUi() {
  try { localStorage.setItem(UI_KEY, JSON.stringify({ filter: ui.filter, sortKey: ui.sortKey, sortDir: ui.sortDir })); } catch { /* ignore */ }
}

function bind() {
  const add = () => openEditor(blankItem(), true);
  qs('#add-btn').addEventListener('click', add);
  qs('#fab').addEventListener('click', add);
  qs('#settings-btn').addEventListener('click', openSettings);
  qs('#empty-samples').addEventListener('click', () => importList(SAMPLES, ' (examples)'));
  qs('#settings-samples').addEventListener('click', async () => {
    if (await importList(SAMPLES, ' (examples)')) el.settingsDialog.close();
  });

  el.search.addEventListener('input', () => { ui.search = el.search.value; render(); });
  on(document, 'change', 'input[name="filter"]', (e, t) => { ui.filter = t.value; saveUi(); render(); });
  el.sortKey.addEventListener('change', () => {
    ui.sortKey = el.sortKey.value;
    ui.sortDir = DEFAULT_DIR[ui.sortKey];
    saveUi(); render();
  });
  el.sortDir.addEventListener('click', () => {
    ui.sortDir = ui.sortDir === 'asc' ? 'desc' : 'asc';
    saveUi(); render();
  });

  on(el.list, 'click', '[data-action]', (e, t) => {
    const item = data.items.find((i) => i.id === t.closest('.item').dataset.id);
    if (!item) return;
    const action = t.dataset.action;
    if (action === 'edit') openEditor(item, false);
    else if (action === 'favorite') sync.putItem({ ...item, favorite: !item.favorite });
    else if (action === 'duplicate') duplicate(item);
    else if (action === 'delete') removeItem(item);
  });

  // Editor
  el.itemForm.addEventListener('input', (e) => {
    formDirty = true;
    if (e.target.name === 'quality') setQuality(Number(e.target.value));
    updatePreview(false);
  });
  el.itemForm.addEventListener('change', (e) => {
    if (e.target.name === 'priceMode' || e.target.name === 'proteinBasis') { updateModes(); updatePreview(false); }
  });
  qs('#quality-clear').addEventListener('click', () => { setQuality(null); formDirty = true; });
  el.itemForm.addEventListener('submit', (e) => { e.preventDefault(); saveEditor(); });
  qs('#item-duplicate').addEventListener('click', () => {
    const item = formItem();
    el.itemDialog.close();
    duplicate(item);
  });
  qs('#item-delete').addEventListener('click', () => {
    const item = data.items.find((i) => i.id === editing.item.id) || editing.item;
    el.itemDialog.close();
    removeItem(item);
  });

  // Settings
  el.settingsForm.addEventListener('submit', (e) => { e.preventDefault(); saveSettings(); });
  qs('#import-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { toast('That file isn’t valid JSON'); return; }
    const items = Array.isArray(parsed) ? parsed : parsed?.items;
    if (!Array.isArray(items)) { toast('No items found in that file'); return; }
    if (await importList(items, '')) el.settingsDialog.close();
  });

  // Both dialogs: close buttons, and a backdrop tap closes unless there are unsaved edits.
  for (const dialog of [el.itemDialog, el.settingsDialog]) {
    on(dialog, 'click', '[data-close]', () => dialog.close());
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog && !(dialog === el.itemDialog && formDirty)) dialog.close();
    });
  }

  // Old-version data
  qs('#legacy-import').addEventListener('click', async () => {
    if (await importList(legacy, ' from this browser')) {
      markLegacyHandled();
      legacy = [];
      render();
    }
  });
  qs('#legacy-dismiss').addEventListener('click', () => { markLegacyHandled(); legacy = []; render(); });

  // "/" focuses search
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !e.target.closest('input, textarea, select, dialog')) {
      e.preventDefault();
      el.search.focus();
    }
  });
}

bind();
render();
sync.start();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('/sw.js').catch(() => { /* app works without it */ });
}
