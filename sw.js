// Service Worker: Damit startet die App auch ohne Internet (z. B. im Flugmodus).
// - Eigene Dateien: erst aus dem Netz (damit Updates sofort ankommen), sonst aus dem Speicher.
// - Firebase-Programmdateien vom CDN: aus dem Speicher (die Version ändert sich nie).
// - Datenbank und Anmeldung (Google-Server) werden NICHT angefasst – das regelt Firebase selbst.

const CACHE = 'budgetplaner-v2';
const SHELL = [
  './', './index.html', './logik.js', './cloud.js', './firebase-config.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];
const FIREBASE_BASE = 'https://www.gstatic.com/firebasejs/13.5.0/';
const FIREBASE_FILES = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => FIREBASE_BASE + f);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    // Firebase vorab laden; schlägt das fehl (offline), wird es später beim ersten Abruf gespeichert.
    await Promise.all(FIREBASE_FILES.map(url => cache.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('budgetplaner-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function timeout(ms) { return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)); }

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        // cache: 'no-cache' = immer beim Server nachfragen, ob es eine neuere Version gibt
        const res = await Promise.race([fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }), timeout(4000)]);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (e) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
        return Response.error();
      }
    })());
    return;
  }

  if (req.url.startsWith(FIREBASE_BASE)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })());
  }
});
