/* Service worker. VERSION y SHELL los reescribe tools/build.py en cada construcción.
   Los textos (data/) llevan su huella en el nombre: solo se descarga lo que cambia. */
const VERSION = '5d467b259e';
const SHELL = [
 "./",
 "app.css",
 "app.js",
 "data/library.json",
 "fonts/eb-garamond-latin-400-italic.woff2",
 "fonts/eb-garamond-latin-400-normal.woff2",
 "fonts/eb-garamond-latin-500-normal.woff2",
 "fonts/eb-garamond-latin-600-normal.woff2",
 "fonts/source-serif-4-latin-400-italic.woff2",
 "fonts/source-serif-4-latin-400-normal.woff2",
 "fonts/source-serif-4-latin-600-normal.woff2",
 "icons/apple-touch-icon.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "manifest.webmanifest",
 "search-worker.js"
];
const CACHE = 'sermones-app-' + VERSION, DATA = 'sermones-datos';

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sermones-app-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* Otras apps de la misma dirección (…github.io) pueden borrar esta caché al actualizarse: se repone sola. */
async function repair() {
  const c = await caches.open(CACHE), have = new Set((await c.keys()).map(r => r.url));
  const miss = SHELL.filter(u => !have.has(new URL(u, self.registration.scope).href));
  if (!miss.length) return;
  // solo si el servidor sigue teniendo esta misma versión; si no, ya llegará la nueva entera
  const live = await fetch('sw.js', { cache: 'no-store' }).then(r => r.text());
  if (live.includes(`VERSION = '${VERSION}'`)) await c.addAll(miss.map(u => new Request(u, { cache: 'reload' })));
}
self.addEventListener('message', e => {
  if (e.data === 'skipWaiting') self.skipWaiting();
  if (e.data === 'repair') e.waitUntil(repair().catch(() => {}));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    if (!/\.\w+$/.test(url.pathname) || url.pathname.endsWith('index.html'))
      e.respondWith(caches.match('./', { cacheName: CACHE }).then(r => r || fetch(req)));
    return;
  }
  const isData = /\/data\/(?!library\.json)/.test(url.pathname);
  e.respondWith(caches.match(req, { cacheName: isData ? DATA : CACHE, ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok && res.status === 200 && isData) { const copy = res.clone(); e.waitUntil(caches.open(DATA).then(c => c.put(req, copy)).catch(() => {})); }
    return res;
  })));
});
