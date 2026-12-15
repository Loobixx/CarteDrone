/* DroneMap France — Service Worker PWA (Network-First pour toujours avoir HTML+JS synchronisés, cache en secours hors-ligne) */
const CACHE_NAME = 'dronemap-shell-v6';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/logo-80.jpg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Ne jamais mettre en cache les données live (IGN, OSM, Open-Meteo, geo.api.gouv.fr)
  if (url.origin !== self.location.origin) return;

  // Network-First : toujours la dernière version synchronisée quand il y a du réseau, cache en secours hors-ligne
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.status === 200) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return resp;
      })
      .catch(() => caches.match(req))
  );
});
