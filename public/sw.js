const CACHE_NAME = 'ngwe-sayin-finance-v30';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/manifests/manifest-default.webmanifest',
  '/manifests/manifest-rocket.webmanifest',
  '/manifests/manifest-saturn.webmanifest',
  '/manifests/manifest-astronaut.webmanifest',
  '/manifests/manifest-coin.webmanifest',
  '/manifests/manifest-kpay_blue.webmanifest',
  '/manifests/manifest-wave_yellow.webmanifest',
  '/manifests/manifest-nova.webmanifest',
  '/app-icons/rocket/icon.svg',
  '/app-icons/rocket/pwa-192x192.png',
  '/app-icons/rocket/pwa-512x512.png',
  '/app-icons/rocket/pwa-maskable-512x512.png',
  '/app-icons/rocket/apple-touch-icon.png',
  '/app-icons/saturn/icon.svg',
  '/app-icons/saturn/pwa-192x192.png',
  '/app-icons/saturn/pwa-512x512.png',
  '/app-icons/saturn/pwa-maskable-512x512.png',
  '/app-icons/saturn/apple-touch-icon.png',
  '/app-icons/astronaut/icon.svg',
  '/app-icons/astronaut/pwa-192x192.png',
  '/app-icons/astronaut/pwa-512x512.png',
  '/app-icons/astronaut/pwa-maskable-512x512.png',
  '/app-icons/astronaut/apple-touch-icon.png',
  '/app-icons/coin/icon.svg',
  '/app-icons/coin/pwa-192x192.png',
  '/app-icons/coin/pwa-512x512.png',
  '/app-icons/coin/pwa-maskable-512x512.png',
  '/app-icons/coin/apple-touch-icon.png',
  '/app-icons/kpay_blue/icon.svg',
  '/app-icons/kpay_blue/pwa-192x192.png',
  '/app-icons/kpay_blue/pwa-512x512.png',
  '/app-icons/kpay_blue/pwa-maskable-512x512.png',
  '/app-icons/kpay_blue/apple-touch-icon.png',
  '/app-icons/wave_yellow/icon.svg',
  '/app-icons/wave_yellow/pwa-192x192.png',
  '/app-icons/wave_yellow/pwa-512x512.png',
  '/app-icons/wave_yellow/pwa-maskable-512x512.png',
  '/app-icons/wave_yellow/apple-touch-icon.png',
  '/app-icons/nova/icon.svg',
  '/app-icons/nova/pwa-192x192.png',
  '/app-icons/nova/pwa-512x512.png',
  '/app-icons/nova/pwa-maskable-512x512.png',
  '/app-icons/nova/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function shouldBypassCache(url) {
  const p = url.pathname;
  return (
    p.startsWith('/api/') ||
    p.startsWith('/src/') ||
    p.startsWith('/@') ||
    p.startsWith('/node_modules/') ||
    p.endsWith('.ts') ||
    p.endsWith('.tsx') ||
    p.endsWith('.jsx') ||
    p.endsWith('.mjs')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin === self.location.origin && shouldBypassCache(url)) {
    return;
  }

  // Navigation requests: network first with cached app shell fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return res;
        })
        .catch(() => caches.match('/') || caches.match('/index.html'))
    );
    return;
  }

  // Google fonts: cache-first
  if (url.origin.includes('fonts.googleapis.com') || url.origin.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((res) => {
            if (res.ok || res.type === 'opaque') {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return res;
          })
      )
    );
    return;
  }

  // Static production assets: network-first so updates show immediately
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return res;
        })
        .catch(() => caches.match(request))
    );
  }
});
