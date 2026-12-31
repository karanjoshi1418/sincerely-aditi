// Opens instantly and works offline; picks up a new version the next time the app is opened.
const CACHE = 'sincerely-aditi';
const HOME = new URL('./', location).href;
const FILES = [HOME, 'style.css', 'app.js', 'manifest.webmanifest', 'fonts/dmsans-regular.woff2', 'fonts/dmsans-medium.woff2', 'fonts/dmsans-semibold.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !url.href.startsWith(HOME)) return;
  const key = e.request.mode === 'navigate' ? HOME : e.request;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const saved = await c.match(key);
    const fresh = fetch(url.href, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(key, r.clone()); return r; });
    if (saved) { e.waitUntil(fresh.catch(() => {})); return saved; }
    return fresh;
  }));
});
