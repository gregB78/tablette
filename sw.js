// Réseau d'abord, copie locale si pas de réseau : toujours la dernière version, et jouable hors ligne.
const CACHE = 'tablette-v4';
const PAGES = ['./', 'dessin/', 'kart/', 'kart/rendu3d.js?v=3', 'kart/three-0.187.0.min.js', 'test/', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PAGES.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request, { cache: 'no-cache' });
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const copie = await cache.match(e.request);
      if (copie) return copie;
      throw err;
    }
  })());
});
