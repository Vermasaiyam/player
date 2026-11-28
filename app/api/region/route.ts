import { NextResponse } from 'next/server';
import { placeTopics, whereFromHeaders } from '@/lib/broadcast';
import { areaLanguages, localThemes } from '@/lib/regionThemes';

/**
 * WHERE THE LISTENER IS — country, state and city (the IP's own coarse guess),
 * no coordinates, nothing stored.
 *
 * Vercel's edge works the visitor's location out from the IP and puts it in
 * request headers. We hand just the country and the state/region code back so
 * the app and the site can lead with what is popular around them. No location
 * permission is asked, no coordinates or city are read, and nothing is logged
 * or saved here. Per-IP rate limiting is the middleware's, like every /api route.
 *
 * NEVER cached: the answer is about where this visitor is RIGHT NOW. A cached
 * one would keep a traveller on the last city's shelves for a day.
 */
export const runtime = 'edge';

export function GET(request: Request) {
  const where = whereFromHeaders((n) => request.headers.get(n));
  // The shelves are decided HERE so the app and the site always agree; the
  // topics are what the app subscribes itself to, so a notification meant for
  // this area reaches it.
  return NextResponse.json(
    { ...where, themes: localThemes(where), languages: areaLanguages(where), topics: placeTopics(where) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
