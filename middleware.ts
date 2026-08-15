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
  // Fetched once per tab, cheap, but trivially loopable.
  '/api/enc': { capacity: 20, refillPerSec: 0.5 },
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

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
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
