// Minimal service worker: makes the game installable. Network-first, no caching of game files.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* default network behaviour */ });
