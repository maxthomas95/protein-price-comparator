import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from '../server/server.js';

let dir, server, base;
const quiet = { info() {}, error() {} };

async function start() {
  ({ server } = await createServer({ dataDir: dir, log: quiet }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
}
async function stop() { await new Promise((r) => server.close(r)); }

const json = (method, url, body) => fetch(base + url, {
  method,
  headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
  body: body === undefined ? undefined : JSON.stringify(body),
}).then(async (res) => ({ status: res.status, headers: res.headers, body: await res.json().catch(() => null) }));

const item = (over = {}) => ({
  id: 'a1', name: 'Tuna', priceMode: 'totalPrice', priceTotal: 1.5, packageAmount: 5, packageUnit: 'oz',
  proteinBasis: 'per100g', proteinPer100g: 25, updatedAt: 1000, ...over,
});

before(async () => { dir = await mkdtemp(path.join(tmpdir(), 'ppc-')); await start(); });
after(async () => { await stop(); await rm(dir, { recursive: true, force: true }); });

test('empty state, no demo rows', async () => {
  const { body } = await json('GET', '/api/state');
  assert.deepEqual(body.items, []);
  assert.equal(body.settings.targetGrams, 30);
});

test('put, then a stale put is refused and the newer one kept', async () => {
  let r = await json('PUT', '/api/items/a1', item({ updatedAt: 2000 }));
  assert.equal(r.body.status, 'ok');
  r = await json('PUT', '/api/items/a1', item({ name: 'Old edit', updatedAt: 1500 }));
  assert.equal(r.body.status, 'stale');
  assert.equal(r.body.item.name, 'Tuna');
  r = await json('PUT', '/api/items/a1', item({ name: 'Tuna (can)', updatedAt: 2500 }));
  assert.equal(r.body.status, 'ok');
  assert.equal((await json('GET', '/api/state')).body.items[0].name, 'Tuna (can)');
});

test('sanitizes input', async () => {
  const r = await json('PUT', '/api/items/b1', item({ id: 'b1', name: '  Eggs  ', evil: '<script>', quality: 42, packageUnit: 'stone', updatedAt: 3000 }));
  assert.equal(r.body.item.name, 'Eggs');
  assert.equal(r.body.item.evil, undefined);
  assert.equal(r.body.item.quality, null);
  assert.equal(r.body.item.packageUnit, 'lb');
});

test('rejects bad requests', async () => {
  assert.equal((await json('PUT', '/api/items/x', item({ id: 'y' }))).status, 400);
  assert.equal((await json('PUT', '/api/items/c1', item({ id: 'c1', name: '' }))).status, 400);
  assert.equal((await json('PUT', '/api/items/bad%20id', item({ id: 'bad id' }))).status, 400);
  const form = await fetch(`${base}/api/items/a1`, { method: 'PUT', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(form.status, 415);
  assert.equal((await json('GET', '/api/nope')).status, 404);
  assert.equal((await json('POST', '/api/state', {})).status, 405);
});

test('delete leaves a tombstone: an older replayed edit cannot resurrect it, a newer one (Undo) can', async () => {
  await json('PUT', '/api/items/d1', item({ id: 'd1', updatedAt: 5000 }));
  assert.equal((await json('DELETE', '/api/items/d1?deletedAt=6000')).body.status, 'ok');
  assert.equal((await json('PUT', '/api/items/d1', item({ id: 'd1', updatedAt: 5500 }))).body.status, 'deleted');
  assert.equal((await json('PUT', '/api/items/d1', item({ id: 'd1', updatedAt: 7000 }))).body.status, 'ok');
});

test('a delete older than the latest edit keeps the item', async () => {
  await json('PUT', '/api/items/e1', item({ id: 'e1', updatedAt: 9000 }));
  const r = await json('DELETE', '/api/items/e1?deletedAt=8000');
  assert.equal(r.body.status, 'stale');
  assert.ok((await json('GET', '/api/state')).body.items.some((i) => i.id === 'e1'));
});

test('settings: last write wins', async () => {
  assert.equal((await json('PUT', '/api/settings', { targetGrams: 25, currencySymbol: '€', updatedAt: 100 })).body.status, 'ok');
  assert.equal((await json('PUT', '/api/settings', { targetGrams: 40, updatedAt: 50 })).body.status, 'stale');
  assert.equal((await json('GET', '/api/state')).body.settings.targetGrams, 25);
});

test('import adds copies with fresh ids on collision', async () => {
  const before = (await json('GET', '/api/state')).body.items.length;
  const r = await json('POST', '/api/import', { items: [item(), item({ id: 'new1', name: 'Beans' }), { junk: true }] });
  assert.equal(r.body.added, 2);
  const after = (await json('GET', '/api/state')).body.items;
  assert.equal(after.length, before + 2);
  assert.equal(new Set(after.map((i) => i.id)).size, after.length);
});

test('export is a download', async () => {
  const r = await json('GET', '/api/export');
  assert.match(r.headers.get('content-disposition'), /attachment/);
  assert.ok(Array.isArray(r.body.items));
});

test('data survives a restart', async () => {
  const count = (await json('GET', '/api/state')).body.items.length;
  await stop();
  await start();
  assert.equal((await json('GET', '/api/state')).body.items.length, count);
});

test('refuses to start over an unreadable state file', async () => {
  const bad = await mkdtemp(path.join(tmpdir(), 'ppc-bad-'));
  await writeFile(path.join(bad, 'state.json'), '{ not json');
  await assert.rejects(createServer({ dataDir: bad, log: quiet }), /cannot read/);
  assert.equal(await readFile(path.join(bad, 'state.json'), 'utf8'), '{ not json');
  await rm(bad, { recursive: true, force: true });
});

test('reads the v0.1 API format', async () => {
  const old = await mkdtemp(path.join(tmpdir(), 'ppc-old-'));
  await writeFile(path.join(old, 'state.json'), JSON.stringify({ items: [item({ id: 'seed-1' })], settings: { currencySymbol: '£', targetGrams: 20 } }));
  const { store } = await createServer({ dataDir: old, log: quiet });
  const snap = store.snapshot();
  assert.equal(snap.items[0].id, 'seed-1');
  assert.equal(snap.settings.currencySymbol, '£');
  await rm(old, { recursive: true, force: true });
});

test('static files: headers, revalidation, no traversal', async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.equal(res.headers.get('cache-control'), 'no-cache');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  const again = await fetch(`${base}/`, { headers: { 'If-None-Match': res.headers.get('etag') } });
  assert.equal(again.status, 304);
  assert.equal((await fetch(`${base}/js/app.js`)).headers.get('content-type'), 'text/javascript; charset=utf-8');
  for (const p of ['/../server/store.js', '/%2e%2e/server/store.js', '/..%2fpackage.json', '/server/store.js']) {
    assert.equal((await fetch(base + p)).status, 404, p);
  }
});
