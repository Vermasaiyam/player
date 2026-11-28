import { NextResponse } from 'next/server';
import { localThemes } from '@/lib/regionThemes';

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
  const country = (request.headers.get('x-vercel-ip-country') ?? '').toUpperCase().slice(0, 2);
  const region = (request.headers.get('x-vercel-ip-country-region') ?? '').toUpperCase().slice(0, 3);
  // The city arrives percent-encoded ("New%20Delhi"). Kept to a plain name.
  let city = '';
  try {
    city = decodeURIComponent(request.headers.get('x-vercel-ip-city') ?? '').slice(0, 40);
  } catch {}
  const where = {
    country: /^[A-Z]{2}$/.test(country) ? country : '',
    region: /^[A-Z0-9]{1,3}$/.test(region) ? region : '',
    city: /^[\p{L} .'-]+$/u.test(city) ? city : '',
  };
  // The shelves are decided HERE so the app and the site always agree.
  return NextResponse.json(
    { ...where, themes: localThemes(where) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
