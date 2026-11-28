/**
 * Security headers.
 *
 * The threat model changed the day this app grew accounts. It is no longer only
 * "don't let the page be framed as clickjacking bait and don't leak the URLs
 * people paste"; there is now a session to steal and a listener's own library
 * and messages behind it. What has not changed is that everything the page
 * talks to is named here explicitly — playback (YouTube's API, player and
 * thumbnail CDN), the cover art CDNs of every service a playlist can come from,
 * Google's analytics, and sign-in.
 *
 * ponytail: `'unsafe-inline'` in `script-src` is the remaining real weakness,
 * and it is worth naming rather than hiding. Next's App Router inlines its
 * hydration payload, so removing it means a per-request nonce from middleware —
 * middleware in front of every HTML request. That was a bad trade when there
 * was nothing behind it; with a login it is a genuine debt, not a shrug.
 */

const YT = ['https://www.youtube.com', 'https://www.youtube-nocookie.com'];
/**
 * Signing in with Google needs two hosts that are easy to miss, because nothing
 * fails until somebody actually presses the button:
 *
 *   - `apis.google.com/js/api.js`, which the popup flow loads as a SCRIPT. This
 *     was missing, and the CSP refused it — measured on the live site: pressing
 *     "Continue with Google" logged `script-src-elem blocked …/js/api.js` and
 *     did nothing else, silently, forever.
 *   - the project's own `*.firebaseapp.com` auth helper, which is an IFRAME,
 *     alongside `accounts.google.com`.
 *
 * The auth domain is read from the same env var the client uses, so this stays
 * exact rather than wildcarded; with nothing configured there is nothing to
 * allow, and the entry disappears.
 */
const FIREBASE_AUTH_FRAMES = [
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
    ? `https://${process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}`
    : '',
  'https://accounts.google.com',
].filter(Boolean);

/**
 * The self-hosted audio-extraction service, if the operator runs one. Its
 * origin has to be allowed as a MEDIA source, because `/api/stream` redirects
 * the `<audio>` element to the service's own tunnel URL — CSP checks the final
 * URL after the redirect, not the same-origin one we serve. With nothing
 * configured this is empty and the app plays only the embed. See
 * app/api/stream and lib/audioEngine.
 */
const STREAM_ORIGIN = (() => {
  try {
    return process.env.STREAM_ENDPOINT ? new URL(process.env.STREAM_ENDPOINT).origin : '';
  } catch {
    return '';
  }
})();

const GOOGLE_ANALYTICS = [
  'https://www.googletagmanager.com',
  'https://www.google-analytics.com',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
];

const csp = [
  "default-src 'self'",

  /**
   * `www.gstatic.com` is the push worker, not the page. A service worker
   * inherits the CSP delivered with its own script, and
   * `public/firebase-messaging-sw.js` pulls the Firebase messaging SDK from
   * gstatic with `importScripts` — which `script-src` governs. Without it the
   * worker dies on its first line and notifications simply never arrive, with
   * nothing in the page's console to say why.
   */
  `script-src 'self' 'unsafe-inline' ${YT.join(' ')} https://s.ytimg.com https://apis.google.com https://www.gstatic.com ${GOOGLE_ANALYTICS.join(' ')}`,

  // Tailwind emits a stylesheet, but inline styles carry the 3D scene's
  // per-layer depths and the slider fills.
  "style-src 'self' 'unsafe-inline'",

  // next/font self-hosts, so no Google Fonts origin is needed.
  "font-src 'self' data:",

  /**
   * Cover art. Everything after the YouTube thumbnails is an imported list's
   * artwork, one CDN per service — Spotify, Apple Music, JioSaavn, Gaana,
   * Deezer. A host missing from here is not an error anyone sees: the picture
   * simply never loads, and `components/Artwork.tsx` falls through to the next
   * source.
   *
   * `res.cloudinary.com` is where the ad creatives live (Spotlight reels, the
   * promo images). Without it the browser blocks every one of them — silently,
   * on the website only: the app has no policy, which is why the same reels
   * played there and not here.
   */
  "img-src 'self' data: blob: https://res.cloudinary.com https://i.ytimg.com https://*.ytimg.com https://*.ggpht.com https://*.googleusercontent.com https://*.scdn.co https://*.spotifycdn.com https://*.mzstatic.com https://*.saavncdn.com https://*.gaanacdn.com https://*.dzcdn.net",

  /**
   * `i.ytimg.com` IS LOAD-BEARING HERE, and its absence broke every thumbnail
   * in the app for anyone who had visited twice.
   *
   * These headers are served for `/:path*`, which includes `/sw.js` — and a
   * service worker inherits the CSP delivered with its own script. The worker
   * caches thumbnails, so it calls `fetch()` for them itself, and a `fetch()`
   * from a worker is `connect-src`, not `img-src`. Every one of those was
   * refused, `cacheFirst` threw, and its catch answered the page with the 504
   * that means "this picture is unavailable" — so the artwork vanished on the
   * second visit and never came back, while a first visit (not yet controlled
   * by a worker) looked perfect.
   */
  `connect-src 'self' https://i.ytimg.com https://*.ytimg.com ${GOOGLE_ANALYTICS.join(' ')} https://*.googleapis.com https://firebaseinstallations.googleapis.com https://firebaselogging-pa.googleapis.com https://fcm.googleapis.com`,

  // Playback, and the sign-in helper frames. Everything else is same-origin.
  `frame-src ${YT.join(' ')} ${FIREBASE_AUTH_FRAMES.join(' ')}`.trim(),
  // `*.saavncdn.com` is where JioSaavn serves the actual audio the `<audio>`
  // engine plays (via a 302 from /api/stream); without it the element is
  // blocked and every JioSaavn track fails silently.
  // `res.cloudinary.com` serves the ad videos (Spotlight reels); see img-src.
  `media-src 'self' blob: ${YT.join(' ')} https://*.saavncdn.com https://res.cloudinary.com ${STREAM_ORIGIN}`.trim(),

  "worker-src 'self' blob:",
  "manifest-src 'self'",

  // Nothing legitimately embeds this app, and being frameable is what makes a
  // clickjacking overlay possible.
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  'upgrade-insecure-requests',
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  // Belt and braces for anything predating frame-ancestors.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  /**
   * Playlist ids are in the URL, and they say what someone listens to. Send the
   * origin to other sites, never the path.
   */
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  /**
   * Deny the hardware APIs this app never uses, so a compromised dependency
   * cannot quietly ask for them. `camera=(self)` — and only self, never a
   * third-party frame — because the jam QR scanner (this origin's own code)
   * needs getUserMedia; everything else stays fully denied.
   */
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  },
  // Two years, subdomains included — Vercel serves HTTPS only anyway.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
];

/**
 * A deploy stamp, so it's possible to tell at a glance WHEN the live site was
 * last shipped. Evaluated when Next builds — which on Vercel is deploy time —
 * and inlined into the client bundle. IST, because that's the clock the operator
 * reads. Shape: `prod-2026-08-31-1430`.
 */
const DEPLOY_TAG = (() => {
  // sv-SE formats as "2026-08-31 14:30" — ISO-ish, so no locale surprises.
  const stamp = new Date().toLocaleString('sv-SE', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `prod-${stamp.replace(' ', '-').replace(':', '')}`;
})();

/**
 * WHICH COMMIT IS LIVE, from the one place that knows: Vercel's own build env.
 *
 * The stamp above says *when* the site shipped, which is not enough to put a
 * git tag on the right commit — auto-deploy is off, so the deployed commit is
 * whichever one was picked in the dashboard, and that is not necessarily the
 * tip of main by the time anyone looks. Baking the SHA makes the live site
 * self-describing, and `npm run tag-deploy` reads it back rather than assuming.
 *
 * Empty on a local build, which is correct — a local build is not a deploy.
 */
const DEPLOY_SHA = (process.env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7);

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  env: {
    NEXT_PUBLIC_DEPLOY_TAG: DEPLOY_TAG,
    NEXT_PUBLIC_DEPLOY_SHA: DEPLOY_SHA,
  },

  async redirects() {
    // The page used to be named for where the music was played; the address
    // moved with the name. Old links and search results still land.
    return [{ source: '/spotify-to-youtube', destination: '/spotify-playlist', permanent: true }];
  },

  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        // The service worker must never be served stale, or a bad one pins
        // itself in place: the browser would keep using the cached copy of the
        // very file that controls caching.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
