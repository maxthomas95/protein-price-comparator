// Service worker: lets the installed app open offline. Network first, so a new release shows up
// on the next load; the cache is only a fallback. API calls are never cached here (sync.js keeps
// its own copy of the data).

const CACHE = 'ppc-shell-v4';
const SHELL = [
  '/', '/css/styles.css', '/manifest.webmanifest', '/icons/icon.svg',
  '/house/house.css', '/house/fonts.css',
  '/house/fonts/ibm-plex-sans-latin-var.woff2', '/house/fonts/jetbrains-mono-latin-var.woff2',
  '/js/app.js', '/js/calc.js', '/js/dom.js', '/js/format.js', '/js/samples.js', '/js/sync.js', '/js/theme.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(event.request)) || (await caches.match('/')) || Response.error()),
  );
});
