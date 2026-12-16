// Cache only the UI on this origin. Never store database responses, scans, or uploaded files.
const cacheName = 'househub-shell-v3'
const shell = ['/', '/manifest.webmanifest', '/househub-mark.svg']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)))
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('househub-shell-') && key !== cacheName)
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
        const copy = response.clone()
        caches.open(cacheName).then(cache => cache.put('/', copy))
      }
      return response
    }).catch(() => caches.match('/')))
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || shell.includes(url.pathname)) {
    event.respondWith(caches.match(request).then(hit => hit ?? fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone()
        caches.open(cacheName).then(cache => cache.put(request, copy))
      }
      return response
    })))
  }
})
