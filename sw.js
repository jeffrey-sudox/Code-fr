// Service worker : garde l'appli disponible hors ligne.
// Les textes des codes sont stockés à part (IndexedDB), pas dans ce cache.
const CACHE = 'codes-appli-v1';
const FICHIERS = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/donnees/')) return;
  // Réponse immédiate depuis le cache, puis mise à jour du cache en arrière-plan.
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const enCache = await cache.match(e.request, { ignoreSearch: true });
    const reseau = fetch(e.request).then((r) => {
      if (r.ok) cache.put(e.request, r.clone());
      return r;
    }).catch(() => enCache);
    if (enCache) { e.waitUntil(reseau); return enCache; }
    return reseau;
  }));
});
