// Keeps a complete copy of one version on the phone, so the app opens instantly and works offline.
// Raise VERSION with every release: the new copy is fetched whole, then replaces the old one.
const VERSION = 2;
const NAME = 'sincerely-aditi';
const CACHE = `${NAME}-v${VERSION}`;
const HOME = new URL('./', location).href;
const FILES = [HOME, 'style.css', 'app.js', 'store.js', 'demo.js', 'manifest.webmanifest', 'qr.png', 'fonts/dmsans-regular.woff2', 'fonts/dmsans-medium.woff2', 'fonts/dmsans-semibold.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && (k === NAME || k.startsWith(`${NAME}-v`))).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(HOME)) return;
  const key = e.request.mode === 'navigate' ? HOME : e.request;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(key)) || fetch(e.request)));
});
