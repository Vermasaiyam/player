import { NextResponse, type NextRequest } from 'next/server';
import { rateLimit, type Limit } from '@/lib/ratelimit';

/**
 * The only thing in front of the API routes: a per-IP rate limit.
 *
 * Middleware rather than per-route so a flood is turned away at the edge,
 * before a Node lambda is ever invoked — cheaper for us, and the abusive client
 * never reaches the code that talks to YouTube or LRCLIB.
 *
 * Limits are per route family because their costs differ by orders of
 * magnitude: an oEmbed lookup is a few KB, a YouTube search page is ~1MB.
 */

const LIMITS: Record<string, Limit> = {
  // A 200-track playlist is a handful of batched calls; 60 with a steady
  // refill leaves enormous headroom for a real listener.
  '/api/meta': { capacity: 60, refillPerSec: 1 },
  // One resolve per song played, plus the browser may re-request on a seek past
  // the buffer — generous, since each is a cheap call to the operator's own box.
  '/api/stream': { capacity: 60, refillPerSec: 1 },
  '/api/lyrics': { capacity: 30, refillPerSec: 0.5 },
  // The expensive ones. An import warms 3 tracks ahead, so a listener needs
  // roughly one call per song — not one per second.
  '/api/resolve': { capacity: 40, refillPerSec: 0.4 },
  // Genre/artist search for onboarding + the "Made for you" shelf: a handful of
  // seed queries per home load or wizard step, not a per-keystroke search.
  '/api/saavn-search': { capacity: 30, refillPerSec: 0.5 },
  // Reading a playlist from Spotify, Apple Music, JioSaavn, Gaana or Deezer:
  // one upstream page or endpoint per opened link, and nobody opens playlists
  // in bursts. `/api/spotify` is now only the per-track cover lookup, which is
  // batched ten ids at a time.
  '/api/import': { capacity: 15, refillPerSec: 0.2 },
  '/api/spotify': { capacity: 15, refillPerSec: 0.2 },
  // Reading a playlist page is the same weight as a search, and adding one to
  // the queue is a deliberate act — nobody does it in bursts.
  '/api/ytlist': { capacity: 12, refillPerSec: 0.2 },
  // A mix is one call per opened link, and a much smaller response than a
  // playlist page — but it hits an endpoint we would rather not lean on.
  '/api/ytmix': { capacity: 12, refillPerSec: 0.2 },
  // Same weight as ytlist/ytmix: one request fans out to up to a dozen ~1MB
  // YouTube `browse` continuations, so it belongs in the strict tier, not the
  // generous default it silently inherited by being absent from this table.
  '/api/ytchannel': { capacity: 12, refillPerSec: 0.2 },
  // Fetched once per tab, cheap, but trivially loopable.
  '/api/enc': { capacity: 20, refillPerSec: 0.5 },
  // A browser registers for notifications once, when it says yes, and again
  // only if the browser rotates its token. Anything more is somebody playing.
  '/api/push/register': { capacity: 5, refillPerSec: 0.05 },
  // Sending reaches every listener at once, so the ceiling is deliberately
  // low — an admin sends a handful a week, and a mistake here is loud.
  '/api/push/send': { capacity: 6, refillPerSec: 0.02 },
  // One call per error/review report, fired from any visitor's browser (no
  // admin auth — see the route). Capacity covers a full MAX_PER_SESSION burst
  // from one real session; the slow refill still stops a scripted flood.
  '/api/admin-alert': { capacity: 10, refillPerSec: 0.1 },
};

const DEFAULT_LIMIT: Limit = { capacity: 30, refillPerSec: 0.5 };

function limitFor(pathname: string): Limit {
  for (const prefix in LIMITS) {
    if (pathname.startsWith(prefix)) return LIMITS[prefix];
  }
  return DEFAULT_LIMIT;
}

/**
 * Vercel sets `x-forwarded-for` itself and it cannot be spoofed past their
 * proxy; the left-most entry is the client. Everything unidentifiable shares
 * one bucket, which is the safe direction to fail.
 */
function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'unknown';
}

/**
 * ORIGIN LOCK (opt-in via API_LOCK_ENABLED=1).
 *
 * Turns away anything that isn't our own website or our own app, so nobody can
 * point their own front-end at these routes or script them from a shell.
 *
 *  • Our web page  → `Sec-Fetch-Site: same-origin|same-site`. The browser sets
 *    this and it's a forbidden header, so page JS can't forge it — a cross-site
 *    fetch gets `cross-site` and is refused. Origin/Referer host-match is the
 *    fallback for browsers too old to send Sec-Fetch-Site (Safari < 16.4).
 *  • Our native app → the shared `X-Mehfil-Key`, compiled into the build
 *    (`--dart-define=MEHFIL_API_KEY`), checked against APP_API_KEY.
 *
 * ponytail: the Origin/Referer fallback and the shared key are both spoofable by
 * a determined attacker (curl can set any Origin; the key is extractable from
 * the APK). This stops other *sites* embedding the API and casual scripting —
 * the ceiling. Upgrade path for true attestation: Firebase App Check.
 *
 * OFF by default so already-installed apps (which don't send the key yet) keep
 * working — flip API_LOCK_ENABLED=1 only once a keyed app build is live.
 *
 * `/api/stream` stays open: the media player follows its 302 directly and can't
 * carry the key. It's a thin per-video proxy, not the valuable read/import APIs.
 */
const LOCK_ON = process.env.API_LOCK_ENABLED === '1';
const APP_KEY = process.env.APP_API_KEY;
const OPEN_PATHS = ['/api/stream'];

function hostOf(value: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value).host;
  } catch {
    return null;
  }
}

function fromOwnClient(request: NextRequest): boolean {
  // Our own app, by shared key.
  if (APP_KEY && request.headers.get('x-mehfil-key') === APP_KEY) return true;

  // Our own web page. Unspoofable by fetch(): same-origin/same-site came from us.
  const secSite = request.headers.get('sec-fetch-site');
  if (secSite === 'same-origin' || secSite === 'same-site') return true;

  // Only when the browser sent no Sec-Fetch-Site at all: Origin/Referer must
  // point at the very host serving this request. (`none` = direct navigation,
  // deliberately not allowed through.)
  if (secSite === null) {
    const host = request.headers.get('host');
    const src = hostOf(request.headers.get('origin')) ?? hostOf(request.headers.get('referer'));
    if (host && src && src === host) return true;
  }
  return false;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (LOCK_ON && !OPEN_PATHS.some((p) => pathname.startsWith(p)) && !fromOwnClient(request)) {
    return NextResponse.json(
      { success: false, code: 'FORBIDDEN', message: 'Not allowed.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const limit = limitFor(pathname);

  // Date.now() is the only clock available on the edge runtime, and a bucket
  // only ever compares it to itself.
  const verdict = rateLimit(`${clientIp(request)}:${pathname}`, limit, Date.now());

  if (!verdict.ok) {
    return NextResponse.json(
      {
        success: false,
        code: 'RATE_LIMITED',
        message: 'Too many requests. Give it a moment.',
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(verdict.retryAfter),
          'RateLimit-Limit': String(limit.capacity),
          'RateLimit-Remaining': '0',
          'Cache-Control': 'no-store',
        },
      },
    );
  }

  const response = NextResponse.next();
  response.headers.set('RateLimit-Limit', String(limit.capacity));
  response.headers.set('RateLimit-Remaining', String(verdict.remaining));
  return response;
}

export const config = {
  matcher: '/api/:path*',
};
