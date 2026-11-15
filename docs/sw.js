const CACHE_VERSION = 'forkcount-shell-v2.7.2';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png',
  './apple-touch-icon.png',
  './favicon-32x32.png',
  './favicon-16x16.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then(async (cache) => {
        for (const asset of APP_SHELL_ASSETS) {
          try {
            const resp = await fetch(asset, { cache: 'no-cache' });
            if (!resp || resp.status !== 200) continue;
            const ct = resp.headers.get('content-type') || '';
            if (ct.includes('text/html')) {
              const txt = await resp.clone().text();
              if (!txt.includes('id="root"') || txt.includes('__aistudio_warmup_failed')) {
                continue;
              }
            }
            await cache.put(asset, resp);
          } catch {
            // ignore individual asset fetch errors during install
          }
        }
      })
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((k) => {
            if (k !== CACHE_VERSION) {
              return caches.delete(k);
            }
            return Promise.resolve();
          })
        )
      )
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'SW_UPDATED' });
        });
      })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Never intercept cross-origin API/CDN requests (e.g. TheMealDB, Supabase, Google Fonts)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never intercept Vite dev server modules, node_modules pre-bundles, HMR scripts, or preview bridge scripts
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/_aistudio') ||
    url.pathname.startsWith('/__aistudio') ||
    url.searchParams.has('v') ||
    url.searchParams.has('t')
  ) {
    return;
  }

  // Ignore /api/* requests entirely — do not try to cache them, just pass them through
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Navigation requests: always hit the network first, fall back to cached index.html for offline SPA support
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.status === 200) {
            const textCheck = res.clone();
            const cacheClone = res.clone();
            textCheck
              .text()
              .then((html) => {
                if (html.includes('id="root"') && !html.includes('__aistudio_warmup_failed')) {
                  caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, cacheClone));
                }
              })
              .catch(() => {});
            return res;
          }
          if (res && res.status === 404) {
            return caches.match('./index.html').then((r) => r || caches.match('/index.html') || caches.match('/') || res);
          }
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('/index.html') || caches.match('/')))
    );
    return;
  }

  // Static assets: network-first with cache fallback for offline support
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && (response.type === 'basic' || response.type === 'cors')) {
          const clone = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
