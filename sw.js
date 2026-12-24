const CACHE_NAME = 'kids-art-studio-v8';

// Core shell files precached immediately on install (relative ./ paths for GitHub Pages + offline portability)
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './vendor/perfect-freehand.esm.js',
  './assets/icons/studio-logo.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/packs/index.json',
  './assets/packs/mandala-starter.svg',
  './src/styles/tokens.css',
  './src/styles/studio.css',
  './src/styles/print.css',
  './src/app.js',
  './src/engine/canvasStack.js',
  './src/engine/pointerRouter.js',
  './src/engine/regionLock.js',
  './src/engine/floodFill.js',
  './src/engine/brushes.js',
  './src/engine/stickers.js',
  './src/engine/undoManager.js',
  './src/engine/sfx.js',
  './src/engine/confetti.js',
  './src/engine/photoOutlineWorker.js',
  './src/engine/artBuddyIndex.js',
  './src/storage/galleryDb.js',
  './src/storage/backupCodec.js',
  './src/ui/catalogueModal.js',
  './src/ui/photoWizardModal.js',
  './src/ui/galleryModal.js',
  './src/ui/printModal.js',
  './src/ui/clearSheet.js',
  './src/ui/parentGateModal.js',
  './src/ui/artBuddyModal.js'
];

let devBypassActive = false;

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SET_DEV_BYPASS') {
    devBypassActive = Boolean(event.data.enabled);
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Precache core shell cleanly; pack SVGs are cached alongside via packs/index.json
    await cache.addAll(CORE_ASSETS).catch(() => {});
    try {
      const resp = await fetch('./assets/packs/index.json');
      if (resp.ok) {
        const manifest = await resp.clone().json();
        const packUrls = [];
        for (const pack of manifest.packs || []) {
          if (pack.icon) packUrls.push(`./${pack.icon}`);
          for (const page of pack.pages || []) {
            if (page.src) packUrls.push(`./${page.src}`);
          }
          for (const sticker of pack.stickers || []) {
            if (sticker.src) packUrls.push(`./${sticker.src}`);
          }
        }
        await cache.addAll([...new Set(packUrls)]).catch(() => {});
      }
    } catch {
      // Offline during install or packs not yet generated
    }
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    devBypassActive = url.searchParams.has('dev');
  }
  const isLocalHost = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  const isDevRef = Boolean(req.referrer && req.referrer.includes('dev=1'));
  const isDevRequest = isLocalHost || devBypassActive || url.searchParams.has('dev') || isDevRef;

  if (isDevRequest) {
    // Live-edit mode: always fetch fresh from disk, fallback to cache if offline
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, fresh.clone());
        }
        return fresh;
      } catch {
        const cached = await caches.match(req, { ignoreSearch: true });
        return cached || Response.error();
      }
    })());
    return;
  }

  // Production / SM-T580 offline mode: cache-first with network fallback & backfill
  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const network = await fetch(req);
      if (network && network.ok) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(req, network.clone());
      }
      return network;
    } catch {
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      return Response.error();
    }
  })());
});
