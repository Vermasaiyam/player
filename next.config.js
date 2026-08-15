/**
 * Security headers.
 *
 * This app has no accounts, no database and no user data — so the threat model
 * is not "steal a session". It is: don't let the page be framed and used as
 * clickjacking bait, don't leak the URLs people paste (which name their
 * playlists) to third parties, and constrain where a script could send data if
 * a dependency were ever compromised.
 *
 * The CSP allowlist is exactly the hosts playback needs: YouTube's iframe API
 * and player, its thumbnail CDN, and Google's analytics endpoints when Firebase
 * is configured.
 */

const YT = ['https://www.youtube.com', 'https://www.youtube-nocookie.com'];
const GOOGLE_ANALYTICS = [
  'https://www.googletagmanager.com',
  'https://www.google-analytics.com',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
];

const csp = [
  "default-src 'self'",

  /**
   * 'unsafe-inline' is a real weakening and worth naming rather than hiding:
   * Next's App Router inlines its hydration payload, so a strict CSP needs a
   * per-request nonce generated in middleware, which would put middleware in
   * front of every HTML request purely for this. With no auth and no user data
   * behind it, that trade is not worth the latency on every page view.
   *
   * ponytail: switch to nonces the day this app grows a login.
   */
  `script-src 'self' 'unsafe-inline' ${YT.join(' ')} https://s.ytimg.com ${GOOGLE_ANALYTICS.join(' ')}`,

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
   */
  "img-src 'self' data: blob: https://i.ytimg.com https://*.ytimg.com https://*.ggpht.com https://*.scdn.co https://*.spotifycdn.com https://*.mzstatic.com https://*.saavncdn.com https://*.gaanacdn.com https://*.dzcdn.net",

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
  `connect-src 'self' https://i.ytimg.com https://*.ytimg.com ${GOOGLE_ANALYTICS.join(' ')} https://*.googleapis.com https://firebaseinstallations.googleapis.com https://firebaselogging-pa.googleapis.com`,

  // Playback itself. Everything else is same-origin.
  `frame-src ${YT.join(' ')}`,
  `media-src 'self' blob: ${YT.join(' ')}`,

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
   * cannot quietly ask for them.
   */
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  },
  // Two years, subdomains included — Vercel serves HTTPS only anyway.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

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
