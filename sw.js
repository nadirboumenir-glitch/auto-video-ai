const CACHE_NAME = "auto-video-ai-v10";
const FILES = ["./", "./index.html", "./style.css", "./app.js", "./photo.jpg", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", event => {
  // Un fichier manquant ne fait plus échouer toute l'installation.
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.all(FILES.map(f => cache.add(f).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k.startsWith("auto-video-ai-") && k !== CACHE_NAME)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Clé de cache sans paramètres (?t=...) pour éviter que le cache grossisse sans fin.
function cacheKey(request) {
  const u = new URL(request.url);
  u.search = "";
  return u.href;
}

// Réseau d'abord : les mises à jour arrivent ; le cache sert hors ligne.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.ok && event.request.url.startsWith(self.registration.scope)) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(c => c.put(cacheKey(event.request), copy)));
        }
        return response;
      })
      .catch(() => caches.match(cacheKey(event.request)))
  );
});
