// Server-backed state shared by every device.
//
// The server is the source of truth. This module keeps:
//   - the last server snapshot, cached in localStorage so the list shows instantly and offline;
//   - an outbox of pending writes (also in localStorage). Each write is a whole item, a delete or
//     the settings, so replaying it is safe; the server keeps whichever version is newest.
// The view the UI renders is the snapshot with the outbox applied on top.

import { isUntouchedSample } from './samples.js';

const CACHE_KEY = 'ppc:v2:cache';
const OUTBOX_KEY = 'ppc:v2:outbox';
const POLL_MS = 30_000;
const RETRY_MS = 10_000;

export const DEFAULT_SETTINGS = { currencySymbol: '$', targetGrams: 30, updatedAt: 0 };

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode / quota: memory only */ }
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

class NetworkError extends Error {}

async function request(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch (err) {
    throw new NetworkError(err.message);
  }
  if (res.status >= 500 || res.status === 0) throw new NetworkError(`server error ${res.status}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * @param {{onChange: Function, onStatus: Function, onNotice: Function}} hooks
 */
export function createSync({ onChange, onStatus, onNotice }) {
  const cached = readJson(CACHE_KEY, null);
  let server = cached && Array.isArray(cached.items)
    ? cached
    : { rev: -1, items: [], settings: { ...DEFAULT_SETTINGS } };
  let outbox = readJson(OUTBOX_KEY, []);
  let loaded = Boolean(cached);
  let flushing = false;
  let reachable = true;
  let retryTimer = null;
  let pollTimer = null;
  let confirmed = 0; // writes the server has acknowledged, to spot snapshots that raced them

  function status() {
    if (!reachable) return { state: 'offline', pending: outbox.length };
    if (outbox.length || flushing) return { state: 'saving', pending: outbox.length };
    return { state: loaded ? 'synced' : 'loading', pending: 0 };
  }

  function view() {
    const items = new Map(server.items.map((i) => [i.id, i]));
    let settings = server.settings;
    for (const op of outbox) {
      if (op.type === 'put') items.set(op.item.id, op.item);
      else if (op.type === 'delete') items.delete(op.id);
      else if (op.type === 'settings') settings = op.settings;
    }
    return { items: [...items.values()], settings, loaded };
  }

  function emit() {
    onChange(view());
    onStatus(status());
  }

  function saveServer() { writeJson(CACHE_KEY, server); }
  function saveOutbox() { writeJson(OUTBOX_KEY, outbox); }

  function applyServerItem(item) {
    const i = server.items.findIndex((x) => x.id === item.id);
    if (i === -1) server.items.push(item);
    else server.items[i] = item;
  }

  function applyResult(op, result) {
    if (op.type === 'put') {
      if (result.item) applyServerItem(result.item);
      if (result.status === 'stale') onNotice(`“${result.item.name}” was changed on another device; kept that version.`);
      if (result.status === 'deleted') {
        server.items = server.items.filter((x) => x.id !== op.item.id);
        onNotice(`“${op.item.name}” was deleted on another device.`);
      }
    } else if (op.type === 'delete') {
      if (result.status === 'stale') {
        applyServerItem(result.item);
        onNotice(`“${result.item.name}” was edited on another device, so it was kept.`);
      } else {
        server.items = server.items.filter((x) => x.id !== op.id);
      }
    } else if (op.type === 'settings') {
      server.settings = result.settings;
    }
    server.rev = Math.max(server.rev, result.rev ?? server.rev);
    confirmed += 1;
  }

  function send(op) {
    if (op.type === 'put') return request('PUT', `/api/items/${encodeURIComponent(op.item.id)}`, op.item);
    if (op.type === 'delete') return request('DELETE', `/api/items/${encodeURIComponent(op.id)}?deletedAt=${op.deletedAt}`);
    return request('PUT', '/api/settings', op.settings);
  }

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => { flush(); }, RETRY_MS);
  }

  async function flush() {
    if (flushing || !outbox.length) return;
    flushing = true;
    onStatus(status());
    try {
      while (outbox.length) {
        const op = outbox[0];
        try {
          const result = await send(op);
          reachable = true;
          applyResult(op, result);
        } catch (err) {
          if (err instanceof NetworkError) {
            reachable = false;
            scheduleRetry();
            return;
          }
          // The server refused this write (bad data). Drop it so it can't block everything else.
          onNotice(`Couldn’t save a change: ${err.message}`);
        }
        outbox.shift();
        saveOutbox();
        saveServer();
      }
    } finally {
      flushing = false;
      emit();
    }
  }

  function enqueue(op) {
    // Keep only the newest pending write per item: offline edits collapse into one request.
    const key = (o) => (o.type === 'settings' ? 'settings' : o.type === 'put' ? o.item.id : o.id);
    outbox = outbox.filter((o) => key(o) !== key(op));
    outbox.push(op);
    saveOutbox();
    emit();
    flush();
  }

  async function refresh() {
    const before = confirmed;
    try {
      const snap = await request('GET', '/api/state');
      reachable = true;
      // Skip a snapshot taken before a write that was confirmed while it was in flight; it would
      // briefly roll that write back. Otherwise the server wins, even if its rev went down (restore).
      if (confirmed === before || snap.rev >= server.rev) {
        server = snap;
        loaded = true;
        saveServer();
      }
      flush();
    } catch (err) {
      reachable = !(err instanceof NetworkError);
      if (!reachable) scheduleRetry();
    }
    emit();
  }

  function startPolling() {
    const tick = () => { if (document.visibilityState === 'visible') refresh(); };
    clearInterval(pollTimer);
    pollTimer = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    window.addEventListener('online', () => { refresh(); });
  }

  return {
    view,
    status,
    async start() {
      emit();
      startPolling();
      await refresh();
    },
    refresh,
    putItem(item) { enqueue({ type: 'put', item: { ...item, updatedAt: Date.now() } }); },
    deleteItem(id) { enqueue({ type: 'delete', id, deletedAt: Date.now() }); },
    putSettings(settings) { enqueue({ type: 'settings', settings: { ...settings, updatedAt: Date.now() } }); },
    async importItems(items) {
      const result = await request('POST', '/api/import', { items });
      await refresh();
      return result.added;
    },
  };
}

// --- The pre-2.0 app kept everything in this browser's localStorage under `ppc:v1`. ---

const LEGACY_KEY = 'ppc:v1';
const LEGACY_DONE_KEY = 'ppc:v1:handled';

/** Items saved by the old local-only version, minus its untouched demo rows. */
export function legacyItems() {
  try {
    if (localStorage.getItem(LEGACY_DONE_KEY)) return [];
    const data = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
    if (!data || !Array.isArray(data.items)) return [];
    return data.items.filter((i) => i && i.name && !isUntouchedSample(i));
  } catch {
    return [];
  }
}

/** Remember the choice. The old data itself is left in place. */
export function markLegacyHandled() {
  try { localStorage.setItem(LEGACY_DONE_KEY, new Date().toISOString()); } catch { /* ignore */ }
}
