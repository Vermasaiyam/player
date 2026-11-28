import { NextResponse } from 'next/server';

/**
 * WHERE THE LISTENER IS — country and state, nothing finer, nothing stored.
 *
 * Vercel's edge works the visitor's location out from the IP and puts it in
 * request headers. We hand just the country and the state/region code back so
 * the app and the site can lead with what is popular around them. No location
 * permission is asked, no coordinates or city are read, and nothing is logged
 * or saved here. Per-IP rate limiting is the middleware's, like every /api route.
 *
 * Private + a day: the answer is about THIS visitor, so a shared cache must not
 * hand it to somebody else; a day because people do not move that fast.
 */
export const runtime = 'edge';

export function GET(request: Request) {
  const country = (request.headers.get('x-vercel-ip-country') ?? '').toUpperCase().slice(0, 2);
  const region = (request.headers.get('x-vercel-ip-country-region') ?? '').toUpperCase().slice(0, 3);
  return NextResponse.json(
    { country: /^[A-Z]{2}$/.test(country) ? country : '', region: /^[A-Z0-9]{1,3}$/.test(region) ? region : '' },
    { headers: { 'Cache-Control': 'private, max-age=86400' } },
  );
}
