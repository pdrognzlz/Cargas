/* Service worker de la app Cargas (versión 0.0.1 en adelante)
 * - Guarda la app en el dispositivo para que abra sin conexión y más rápido.
 * - Los iconos y el manifest se guardan la primera vez y luego se usan desde el dispositivo.
 * - La página (index.html) se pide primero a internet para tener siempre la última versión;
 *   si no hay conexión o tarda más de 4 s, se usa la copia guardada.
 * - La librería del Excel (SheetJS) se guarda la primera vez y luego se usa desde el dispositivo.
 * - Las peticiones a GitHub (sincronización) y a Recargas.xlsx nunca se guardan: siempre van a internet.
 */
const CACHE = 'cargas-v2';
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

// Página: internet primero (con límite de tiempo) y copia guardada como respaldo
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))
    ]);
    if (res && res.ok) cache.put(request, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const cached = await cache.match(request, { ignoreSearch: true })
      || await cache.match('./index.html')
      || await cache.match('./');
    if (cached) return cached;
    throw e;
  }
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
    if (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/')) {
      event.respondWith(networkFirst(req));
    }
    else if (/\.(png|webmanifest)$/.test(url.pathname)) event.respondWith(cacheFirst(req));
    // Otros archivos del sitio (sw.js...): comportamiento normal del navegador
  }
});
