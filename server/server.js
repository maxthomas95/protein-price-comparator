// Protein Price Comparator server: static files from ../public plus a small JSON API.
// No dependencies beyond Node itself.

import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore, ValidationError } from './store.js';

const PUBLIC_DIR = path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
const MAX_BODY = 512 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.md': 'text/markdown; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; " +
    "manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function send(res, status, body, headers = {}) {
  const isJson = body !== undefined && typeof body !== 'string' && !Buffer.isBuffer(body);
  const payload = isJson ? JSON.stringify(body) : body;
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    ...(isJson ? { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } : {}),
    ...headers,
  });
  res.end(payload);
}

async function readJson(req) {
  // Requiring JSON also blocks cross-site form posts: browsers can't send it cross-origin without CORS.
  if (!(req.headers['content-type'] || '').startsWith('application/json')) {
    throw new HttpError(415, 'expected application/json');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, 'body too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null');
  } catch {
    throw new HttpError(400, 'invalid JSON');
  }
}

async function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'bad path'); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(PUBLIC_DIR, '.' + path.posix.normalize(rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) throw new HttpError(404, 'not found');

  let stat;
  try { stat = await fs.stat(file); } catch { throw new HttpError(404, 'not found'); }
  if (!stat.isFile()) throw new HttpError(404, 'not found');

  const etag = `W/"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  // `no-cache` = always revalidate (cheap 304), so a new release is picked up on the next load.
  const headers = { 'Cache-Control': 'no-cache', ETag: etag };
  if (req.headers['if-none-match'] === etag) return send(res, 304, undefined, headers);
  headers['Content-Type'] = MIME[path.extname(file)] || 'application/octet-stream';
  headers['Content-Length'] = stat.size;
  if (req.method === 'HEAD') return send(res, 200, undefined, headers);
  send(res, 200, await fs.readFile(file), headers);
}

export async function createServer({ dataDir, log = console }) {
  const store = await openStore(dataDir);

  async function api(req, res, pathname, query) {
    const m = req.method;
    const itemMatch = pathname.match(/^\/api\/items\/([^/]+)$/);

    if (pathname === '/api/health' && m === 'GET') return send(res, 200, { ok: true, rev: store.snapshot().rev });
    if (pathname === '/api/state' && m === 'GET') return send(res, 200, store.snapshot());
    if (itemMatch && m === 'PUT') {
      const body = await readJson(req);
      if (body?.id !== decodeURIComponent(itemMatch[1])) throw new HttpError(400, 'id mismatch');
      return send(res, 200, await store.putItem(body));
    }
    if (itemMatch && m === 'DELETE') {
      const at = Number(query.get('deletedAt'));
      return send(res, 200, await store.deleteItem(decodeURIComponent(itemMatch[1]), at || Date.now()));
    }
    if (pathname === '/api/settings' && m === 'PUT') return send(res, 200, await store.putSettings(await readJson(req)));
    if (pathname === '/api/import' && m === 'POST') {
      const body = await readJson(req);
      return send(res, 200, await store.importItems(body?.items, () => crypto.randomUUID()));
    }
    if (pathname === '/api/export' && m === 'GET') {
      const { items, settings } = store.snapshot();
      const date = new Date().toISOString().slice(0, 10);
      return send(res, 200, { app: 'protein-price-comparator', exportedAt: new Date().toISOString(), settings, items }, {
        'Content-Disposition': `attachment; filename="protein-prices-${date}.json"`,
      });
    }
    const known = itemMatch || ['/api/health', '/api/state', '/api/settings', '/api/import', '/api/export'].includes(pathname);
    throw known ? new HttpError(405, 'method not allowed') : new HttpError(404, 'not found');
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        await api(req, res, url.pathname, url.searchParams);
        if (req.method !== 'GET') log.info?.(`${req.method} ${url.pathname} -> ${res.statusCode}`);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        await serveStatic(req, res, url.pathname);
      } else {
        throw new HttpError(405, 'method not allowed');
      }
    } catch (err) {
      const status = err instanceof HttpError ? err.status : err instanceof ValidationError ? 400 : 500;
      if (status === 500) log.error?.(`${req.method} ${url.pathname}:`, err);
      if (!res.headersSent) send(res, status, { error: status === 500 ? 'internal error' : err.message });
      else res.destroy();
    }
  });

  return { server, store };
}

// Run directly: node server/server.js
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  const dataDir = process.env.DATA_DIR || '/data';
  try {
    const { server, store } = await createServer({ dataDir });
    server.listen(port, () => console.log(`ppc listening on :${port}, data in ${dataDir}`));
    const stop = async (signal) => {
      console.log(`${signal}: shutting down`);
      server.close();
      await store.flush();
      process.exit(0);
    };
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
