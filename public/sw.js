/**
 * Offline shell for Forest Field.
 *
 * Built files are cached on first use, with the app shell and the downloaded models precached so a
 * fresh install can open without a network connection. Navigations go to the network first so a
 * new build is picked up as soon as the device is online; everything else is cache first.
 */

const CACHE = 'forest-field-shell-v1';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './models/low-poly-fish.glb',
  './models/low_poly_elephant.glb',
  './models/low_poly_giraffe.glb',
  './models/fully_rigged_low_poly_rhino.glb',
];

const resolve = (path) => new URL(path, self.registration.scope).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(resolve));

    // The production index points at hashed bundles whose names are not known here. Read the
    // shell once and precache whatever same-origin scripts and styles it references, so opening
    // the installed app offline works after a single visit.
    try {
      const response = await fetch(resolve('index.html'), { cache: 'reload' });
      if (response.ok) {
        const html = await response.text();
        const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
          .map((match) => match[1])
          .filter((url) => !url.startsWith('data:') && !url.startsWith('http'))
          .map((url) => new URL(url, response.url).href)
          .filter((url) => url.startsWith(self.registration.scope));
        await cache.addAll([...new Set(assets)]);
      }
    } catch {
      // The runtime fetch handler below will cache the bundles on the next online load.
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const shell = resolve('index.html');
  try {
    const response = await fetch(request);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    await cache.put(shell, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(shell) ?? await cache.match(resolve('./'));
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
  }
  return response;
}
