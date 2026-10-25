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

/**
 * Bump this whenever the worker's logic changes — AND whenever the CSP in
 * `next.config.js` changes, which is less obvious and cost a whole session.
 *
 * A worker keeps running under the policy that was delivered with its own
 * script when it installed. Fixing `connect-src` so thumbnails could be fetched
 * changed nothing for anyone who already had v4: the browser re-checked
 * `/sw.js`, found the same bytes, and kept the old worker and its old policy.
 * A version bump is the only thing that makes an installed worker adopt one.
 */
const VERSION = 'v8';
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
  /**
   * THE CACHE MUST NEVER BE ABLE TO TAKE DOWN THE REQUEST.
   *
   * Every line below can fail: `caches.open` throws in some private-browsing
   * modes, `match` can reject on a corrupted store, and `put` rejects outright
   * when the quota is full. This function had no error handling, so any one of
   * those rejected the promise handed to `respondWith` — and the asset simply
   * never arrived.
   *
   * For an ordinary image that is a broken picture. For a LAZILY IMPORTED CHUNK
   * it is far worse: the `import()` waiting on it never usefully resolves, so
   * the feature behind it hangs with no error anywhere — which is the shape of
   * the sign-in bug. Caching is an optimisation; it does not get to fail the
   * thing it was meant to speed up.
   */
  let cache = null;
  try {
    cache = await caches.open(cacheName);
    const hit = await cache.match(request);
    if (hit) return hit;
  } catch {
    // Unusable cache — go to the network as though we had none.
    return fetch(request);
  }

  const response = await fetch(request);

  // Opaque cross-origin responses (thumbnails) have status 0 — still cacheable.
  if (response && (response.ok || response.type === 'opaque')) {
    try {
      await cache.put(request, response.clone());
      if (limit) void trim(cache, limit);
    } catch {
      /* full or unwritable: the response is already in hand, so serve it */
    }
  }
  return response;
}

/**
 * A thumbnail we could not fetch.
 *
 * This used to be a 1x1 transparent GIF with a 200 on it, to keep a missing
 * picture quiet. The cost was severe: to the page that is a SUCCESSFUL image
 * load, so `onError` never fired and nothing could fall back to the album cover
 * — one dropped request left an empty square that never repaired itself, which
 * is exactly the "sometimes the artwork just does not come" case.
 *
 * A 504 with no body is just as quiet in the console and, unlike the GIF, tells
 * the truth: the image failed, and <Artwork/> moves to its next source.
 */
function imageUnavailable() {
  return new Response(null, { status: 504, headers: { 'Cache-Control': 'no-store' } });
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
          /**
           * Keep the shell fresh whenever the network does answer — but ONLY
           * from the shell's own URL.
           *
           * This used to store every navigation under SHELL_URL, which was
           * harmless while `/` was the only route: the response was always the
           * player. It stopped being harmless the moment /faq, /download,
           * /how-it-works and /spotify-to-youtube existed — visiting any of
           * them online would overwrite the offline shell, and the next offline
           * launch of `/` would serve that page's HTML instead of the player.
           */
          if (response.ok && url.pathname === SHELL_URL) {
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
     * It IS worth reporting to the page, though, which has other pictures to
     * try; see imageUnavailable above.
     */
    event.respondWith(cacheFirst(request, IMAGES, MAX_IMAGES).catch(() => imageUnavailable()));
    return;
  }

  if (url.origin === self.location.origin && /\.(svg|png|ico|webmanifest|woff2)$/.test(url.pathname)) {
    event.respondWith(cacheFirst(request, STATIC));
  }
});
