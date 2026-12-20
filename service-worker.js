/* Madresehyar offline shell worker - test branch only */
'use strict';
const CACHE_PREFIX = 'madresehyar-offline-';
const SHELL_CACHE = CACHE_PREFIX + 'shell-v2';
const LIB_CACHE = CACHE_PREFIX + 'libraries-v2';
const SHELL_URLS = ['./', './index.html'];
const LIBRARY_URLS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    for (const url of SHELL_URLS) {
      try { await shell.add(new Request(url, {cache: 'reload'})); }
      catch (error) { console.warn('Could not precache shell resource:', url, error); }
    }
    const libs = await caches.open(LIB_CACHE);
    for (const url of LIBRARY_URLS) {
      try {
        const response = await fetch(url, {mode: 'cors', cache: 'reload'});
        if (response.ok) await libs.put(url, response);
      } catch (error) { console.warn('Could not precache library:', url, error); }
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && ![SHELL_CACHE, LIB_CACHE].includes(key)).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return; // Never cache writes, auth, or database mutations.
  const url = new URL(request.url);

  // Cache the Supabase browser library so the application shell can load offline.
  if (LIBRARY_URLS.some(item => url.href === item || url.href.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'))) {
    event.respondWith((async () => {
      const cache = await caches.open(LIB_CACHE);
      const cached = await cache.match(request) || await cache.match(LIBRARY_URLS[0]);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return new Response('کتابخانه موردنیاز مدرسه‌یار هنوز ذخیره نشده است. یک‌بار با اینترنت برنامه را باز کنید.', {status: 503, headers: {'Content-Type':'text/plain; charset=utf-8'}});
      }
    })());
    return;
  }

  // App navigation: network first, then the cached application shell.
  if (request.mode === 'navigate' || (url.origin === self.location.origin && (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')))) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(SHELL_CACHE);
          await cache.put('./index.html', response.clone());
        }
        return response;
      } catch (_) {
        const cache = await caches.open(SHELL_CACHE);
        return (await cache.match(request)) || (await cache.match('./index.html')) || new Response('نسخه آفلاین مدرسه‌یار هنوز ذخیره نشده است.', {status: 503, headers: {'Content-Type':'text/plain; charset=utf-8'}});
      }
    })());
    return;
  }

  // Same-origin static resources: cache first, then network.
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return new Response('', {status: 503, statusText: 'Offline'});
      }
    })());
  }
});
