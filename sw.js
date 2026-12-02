// Service worker: makes the game installable AND keeps files fresh.
// GitHub Pages lets browsers reuse files for ~10 minutes, which could mix an old script with a
// new page after an update (buttons stop working). So every same-origin file is revalidated
// with the server on each load (a cheap "304 not modified" when nothing changed).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req, { cache: 'no-cache' }).catch(() => fetch(req)));
});
