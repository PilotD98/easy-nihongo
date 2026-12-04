/* Shared service worker logic. Each app's sw.js sets self.SW_CONFIG and then
   runs importScripts('./core/sw-files.js', './core/sw-core.js'):

     self.SW_CONFIG = {
       version: '1.6.0',          // bump whenever shell files change
       prefix: 'kp',              // cache-name prefix; never change it (data cache!)
       coreData: ['./data/index.json', ...],   // curriculum stored at install
       shell: ['./', './index.html', ...]      // the app's own shell files
     };

   Strategy:
   - App shell (HTML, CSS, JS, icons): precached on install, served cache-first.
     The shell is the app's list plus core's own files (self.CORE_SHELL, from
     the generated core/sw-files.js). The shell cache is named after the app
     version and the core hash, so a new build of either gets a fresh cache
     and the old one is deleted on activate.
   - Curriculum data (data/*.json): stale-while-revalidate in a stable cache
     ('<prefix>-data'), so content updates arrive on the next visit without a
     version bump, and nothing is downloaded again after an upgrade.
   - Fonts (Google Fonts): stale-while-revalidate ('<prefix>-fonts').
   Friend streaks call the Friend Streak service directly; the worker never
   caches those requests (other origins are left to the browser). */

const CFG = self.SW_CONFIG;
const CORE_TAG = (self.CORE_HASH || '').slice(0, 8);
const SHELL_CACHE = `${CFG.prefix}-shell-${CFG.version}${CORE_TAG ? `-${CORE_TAG}` : ''}`;
const DATA_CACHE = `${CFG.prefix}-data`;
const FONT_CACHE = `${CFG.prefix}-fonts`;
const KEEP = new Set([SHELL_CACHE, DATA_CACHE, FONT_CACHE]);
const SHELL = [...new Set([...CFG.shell, ...(self.CORE_SHELL || [])])];
// On localhost, prefer the network for shell files so edits show up on reload
// without bumping the version. Production (GitHub Pages) stays cache-first.
const DEV = self.location.hostname === 'localhost' || self.location.hostname === '127.0.0.1';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await shell.addAll(SHELL);
    const data = await caches.open(DATA_CACHE);
    await Promise.all(CFG.coreData.map(async (path) => {
      if (await data.match(path)) return; // keep what an earlier version stored
      try { const res = await fetch(path); if (res.ok) await data.put(path, res); } catch { /* fetched on demand later */ }
    }));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    // Only this app's caches are touched: another app on the same origin keeps its own.
    await Promise.all(names.filter((n) => n.startsWith(`${CFG.prefix}-`) && !KEEP.has(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Navigations: serve the cached shell so the app opens offline.
  if (req.mode === 'navigate') {
    event.respondWith(DEV ? networkFirst(req, SHELL_CACHE, './index.html') : cacheFirst(req, SHELL_CACHE, './index.html'));
    return;
  }

  if (url.origin === self.location.origin) {
    if (url.pathname.includes('/data/')) {
      event.respondWith(staleWhileRevalidate(req, DATA_CACHE));
    } else if (DEV) {
      event.respondWith(networkFirst(req, SHELL_CACHE));
    } else {
      event.respondWith(cacheFirst(req, SHELL_CACHE));
    }
    return;
  }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(req, FONT_CACHE));
  }
  // Any other origin: let the browser handle it normally.
});

async function cacheFirst(req, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    if (fallbackKey) { const fb = await cache.match(fallbackKey); if (fb) return fb; }
    return new Response('Offline and not cached.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}

async function networkFirst(req, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req, { ignoreSearch: true }) || (fallbackKey && await cache.match(fallbackKey));
    return hit || new Response('Offline and not cached.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req);
  const refresh = fetch(req).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
    return res;
  }).catch(() => null);
  if (hit) return hit;
  const res = await refresh;
  return res || new Response('Offline and not cached.', { status: 503, headers: { 'Content-Type': 'text/plain' } });
}
