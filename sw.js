/* Service worker de la app Cargas (versión 0.0.1 en adelante)
 * - Guarda la app en el dispositivo para que abra sin conexión y más rápido.
 * - Los iconos y el manifest se guardan la primera vez y luego se usan desde el dispositivo.
 * - La página (index.html) se abre al instante desde la copia guardada, aunque la conexión sea
 *   lenta o mala, y a la vez se descarga la versión nueva en segundo plano para la próxima vez.
 *   La app comprueba sola si hay versión nueva y, si la hay, se recarga con ella.
 * - Si aún no hay copia guardada (primera vez), se pide a internet.
 * - La librería del Excel (SheetJS) se guarda la primera vez y luego se usa desde el dispositivo.
 * - Las peticiones a GitHub (sincronización) y a Recargas.xlsx nunca se guardan: siempre van a internet.
 */
const CACHE = 'cargas-v3';
const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
const PRECACHE = ['./', './index.html', './manifest.webmanifest', './icon-32.png', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Si alguno falla (p. ej. sin conexión), no impide instalar el service worker
    await Promise.all(PRECACHE.map(u => cache.add(u).catch(() => {})));
    try {
      const res = await fetch(XLSX_URL, { mode: 'cors' });
      if (res.ok) await cache.put(XLSX_URL, res);
    } catch (e) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// Página: copia guardada al instante y actualización en segundo plano
async function cacheThenUpdate(event) {
  const request = event.request;
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true })
    || await cache.match('./index.html') || await cache.match('./');
  const update = fetch(request).then(res => {
    if (res && res.ok) return cache.put(request, res.clone()).then(() => res);
    return res;
  });
  if (cached) {
    event.waitUntil(update.catch(() => {}));
    return cached;
  }
  return update;
}

// Archivos que no cambian (librería del Excel): copia guardada primero
async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Sincronización con GitHub y el Excel del servidor: siempre por internet, nunca de la copia
  if (url.hostname === 'api.github.com' || url.pathname.endsWith('.xlsx')) return;

  if (url.href.startsWith('https://cdn.sheetjs.com/')) {
    event.respondWith(cacheFirst(req));
    return;
  }

  if (url.origin === self.location.origin) {
    // Comprobación de versión nueva que hace la propia app: siempre por internet
    if (url.searchParams.has('v')) return;
    if (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
      event.respondWith(cacheThenUpdate(event));
    }
    else if (/\.(png|webmanifest)$/.test(url.pathname)) event.respondWith(cacheFirst(req));
    // Otros archivos del sitio (sw.js...): comportamiento normal del navegador
  }
});
