/* Madresehyar Service Worker
 * Offline app-shell caching for the GitHub Pages deployment.
 * IMPORTANT: authenticated API/database requests are always network-only.
 */
'use strict';

const CACHE_PREFIX = 'madresehyar-shell-';
const CACHE_VERSION = 'v4';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;
const APP_SHELL_URL = new URL('./', self.registration.scope).href;
const SUPABASE_CLIENT_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
const ALLOWED_CDN_HOSTS = new Set(['cdn.jsdelivr.net']);

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && (response.ok || response.type === 'opaque')) {
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Cache the app shell first. A failed CDN request must not prevent SW installation.
    try {
      const shellResponse = await fetch(APP_SHELL_URL, { cache: 'reload' });
      if (shellResponse.ok) await cache.put(APP_SHELL_URL, shellResponse.clone());
    } catch (error) {
      console.warn('[Madresehyar SW] App shell precache failed:', error);
    }

    // The app loads Supabase JS from jsDelivr. Cache this exact URL during the
    // first online installation so the app can initialize offline afterwards.
    try {
      const supabaseRequest = new Request(SUPABASE_CLIENT_URL, { mode: 'cors' });
      const supabaseResponse = await fetch(supabaseRequest, { cache: 'reload' });
      if (supabaseResponse.ok) {
        await cache.put(supabaseRequest, supabaseResponse.clone());
      }
    } catch (error) {
      console.warn('[Madresehyar SW] Supabase CDN precache failed:', error);
    }

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  const sameOriginAndInScope = url.origin === scopeUrl.origin && url.pathname.startsWith(scopeUrl.pathname);
  const approvedSupabaseCdn = ALLOWED_CDN_HOSTS.has(url.hostname) &&
    url.href.split('?')[0] === SUPABASE_CLIENT_URL;

  // Never cache authentication, database, storage, RPC, or other API traffic.
  if (!sameOriginAndInScope && !approvedSupabaseCdn) return;

  if (request.mode === 'navigate' && sameOriginAndInScope) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(APP_SHELL_URL, response.clone());
        }
        return response;
      } catch (_) {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(APP_SHELL_URL)) || new Response(
          '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مدرسه‌یار</title><body style="font-family:Tahoma,Arial;text-align:center;padding:32px;line-height:2"><h2>مدرسه‌یار</h2><p>نسخه آفلاین برنامه در دسترس نیست. یک‌بار با اینترنت وارد برنامه شوید تا فایل‌های ضروری ذخیره شوند.</p></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 }
        );
      }
    })());
    return;
  }

  // Cache-first only for the app's static same-origin files and the Supabase JS
  // library. API endpoints on other hosts are intentionally left untouched.
  event.respondWith(cacheFirst(request).catch(() => Response.error()));
});
