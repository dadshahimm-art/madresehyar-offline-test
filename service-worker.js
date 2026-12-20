/* Madresehyar offline shell cache. Does not queue or sync user data. */
'use strict';
const CACHE_NAME = 'madresehyar-shell-v1';
const SHELL_URL = './index.html';
const SUPABASE_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.add(SHELL_URL);
    // Cache the classic Supabase script as an opaque response when the CDN permits it.
    try {
      const response = await fetch(SUPABASE_CDN, { mode: 'no-cors', cache: 'reload' });
      if (response && (response.ok || response.type === 'opaque')) {
        await cache.put(SUPABASE_CDN, response);
      }
    } catch (_) { /* Online first load may still succeed; report limitations in test guide. */ }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('madresehyar-shell-') && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin && request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        const cache = await caches.open(CACHE_NAME);
        await cache.put(SHELL_URL, response.clone());
        return response;
      } catch (_) {
        return (await caches.match(SHELL_URL)) || Response.error();
      }
    })());
    return;
  }
  if (request.url === SUPABASE_CDN) {
    event.respondWith((async () => {
      const cached = await caches.match(SUPABASE_CDN);
      if (cached) {
        fetch(request).then(async response => {
          if (response && (response.ok || response.type === 'opaque')) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(SUPABASE_CDN, response);
          }
        }).catch(() => {});
        return cached;
      }
      return fetch(request);
    })());
  }
});
