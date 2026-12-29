// Offline cache. Bump VERSION when you change any file so phones pick up the update.
const VERSION = 'v8';
const CACHE = `year2027-${VERSION}`;
const FILES = ['./', 'index.html', 'app.js', 'logic.js', 'keep.js', 'sync.js', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's own HTTP cache (GitHub Pages lets it keep files for 10 min), so a new
  // version always installs the NEW files.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(FILES.map((f) => fetch(new Request(f, { cache: 'reload' })).then((r) => { if (!r.ok) throw new Error(f); return c.put(f, r); }))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('year2027-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
// network-first (so updates show up), fall back to cache when offline
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }) // always revalidate with the server, never a stale HTTP-cached copy
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
