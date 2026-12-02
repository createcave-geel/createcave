/* Service worker: maakt de app installeerbaar en laadt de schermen ook bij een zwak netwerk.
   De gegevens (sessies, inschrijvingen) komen altijd rechtstreeks van de server. */
var VERSIE = 'createcave-v7';
var BESTANDEN = ['./', 'index.html', 'styles.css', 'app.js', 'config.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'img/thomasmore_logo_oranje.svg', 'fonts/lato-latin-400-normal.woff2', 'fonts/lato-latin-700-normal.woff2'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSIE).then(function (c) { return c.addAll(BESTANDEN); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (sleutels) {
    return Promise.all(sleutels.filter(function (k) { return k !== VERSIE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Eerst het netwerk (altijd de nieuwste versie), anders de kopie in de cache.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(function (antw) {
    var kopie = antw.clone();
    caches.open(VERSIE).then(function (c) { c.put(req, kopie); });
    return antw;
  }).catch(function () {
    return caches.match(req).then(function (c) { return c || caches.match('index.html'); });
  }));
});
