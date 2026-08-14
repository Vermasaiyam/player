/**
 * Offline support.
 *
 * What can honestly work offline: the app shell, so opening Mehfil on a dead
 * connection gives the real interface with your saved library (localStorage,
 * which needs no network) instead of the browser's dinosaur. Playback cannot —
 * audio streams from YouTube, and nothing here downloads or re-hosts it. The UI
 * says so rather than pretending.
 *
 * Strategies, one per kind of request:
 *   navigation    network-first, falling back to the cached shell
 *   /_next/static cache-first — content-hashed filenames, so never stale
 *   thumbnails    cache-first with a cap
 *   /api/*        never cached; bodies are encrypted per tab, so a shared copy
 *                 is undecryptable garbage to the next reader
 *
 * No build step and no Workbox: the whole thing is under 100 lines of the same
 * fetch API the app already uses.
 */

const VERSION = 'v3';
const SHELL = `mehfil-shell-${VERSION}`;
const STATIC = `mehfil-static-${VERSION}`;
const IMAGES = `mehfil-img-${VERSION}`;
const CURRENT = new Set([SHELL, STATIC, IMAGES]);

const SHELL_URL = '/';
const MAX_IMAGES = 60;

self.addEventListener('install', (event) => {
  // Warm the shell so the very first offline open works, then take over
  // immediately rather than waiting for every tab to close.
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.add(SHELL_URL))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => !CURRENT.has(k)).map((k) => caches.delete(k)))),
    /**
     * NOTE: `clients.claim()` deliberately removed.
     *
     * It made a newly installed worker take over pages that were ALREADY open,
     * mid-session. Those pages were loaded from the previous build and ask for
     * its script filenames; a worker from the new build can answer with
     * different ones, and the result is a page whose scripts never finish
     * loading — it renders but nothing responds to clicks. That matches the
     * "play and pause stopped working" report closely enough to remove the
     * cause rather than leave it in.
     *
     * skipWaiting above still means the new worker is ready immediately; it
     * simply takes over on the NEXT navigation, when the page and the worker
     * agree about which build they are on.
     */
  );
});

/** Cache-first, with a hard cap so a long session cannot fill the disk. */
async function cacheFirst(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;

  const response = await fetch(request);
  // Opaque cross-origin responses (thumbnails) have status 0 — still cacheable.
  if (response && (response.ok || response.type === 'opaque')) {
    await cache.put(request, response.clone());
    if (limit) void trim(cache, limit);
  }
  return response;
}

/** A 1x1 transparent GIF, so a missing thumbnail is invisible, not broken. */
function blankImage() {
  const gif = Uint8Array.from([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 0x00,
    0xff, 0xff, 0xff, 0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, 0x2c, 0x00, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x01, 0x00, 0x00, 0x02, 0x02, 0x44, 0x01, 0x00, 0x3b,
  ]);
  return new Response(gif, {
    status: 200,
    headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store' },
  });
}

/** Oldest-first eviction. Cache order is insertion order, which is good enough. */
async function trim(cache, limit) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - limit; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Encrypted, per-tab, and useless to anyone else — plus the whole point of
  // /api/enc is a live key. Straight to the network.
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;

  // The player iframe and its media must never be intercepted.
  if (url.origin !== self.location.origin && !/(^|\.)ytimg\.com$/.test(url.hostname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Keep the shell fresh whenever the network does answer.
          if (response.ok) {
            const copy = response.clone();
            void caches.open(SHELL).then((cache) => cache.put(SHELL_URL, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(SHELL_URL, { cacheName: SHELL });
          return (
            cached ??
            new Response('<h1>Offline</h1>', {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' },
            })
          );
        }),
    );
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }

  if (/(^|\.)ytimg\.com$/.test(url.hostname)) {
    /**
     * A thumbnail that cannot be fetched is not an error worth surfacing —
     * offline, or on a connection dropping requests, it is the expected case.
     * Response.error() made every miss a console ERR_FAILED and a broken-image
     * icon; a transparent 1x1 keeps the layout intact and stays quiet, and the
     * artwork simply appears when the network returns.
     */
    event.respondWith(cacheFirst(request, IMAGES, MAX_IMAGES).catch(() => blankImage()));
    return;
  }

  if (url.origin === self.location.origin && /\.(svg|png|ico|webmanifest|woff2)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request, STATIC));
  }
});
