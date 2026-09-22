import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { searchSaavn, searchSaavnLists, trendingSaavn } from '@/lib/saavn';

/**
 * A genre/artist query → a LIST of matching songs from JioSaavn, for the
 * onboarding wizard and the "Made for you" home shelf.
 *
 * Server-side because JioSaavn's endpoint sends no CORS headers. Display fields
 * only (title/artist/art/length) — playback resolves each song on demand like
 * an imported track, so no media URL leaves here.
 *
 * `kind=lists` returns the ALBUMS AND PLAYLISTS matching the words instead —
 * each with its jiosaavn.com URL, which the ordinary link import opens.
 *
 * `kind=trending` ignores the words and returns the catalogue's own chart for
 * the LANGUAGE named in `q` — what the "Popular right now" shelf shows somebody
 * who has not told us anything yet. See lib/market for how the language is
 * chosen, and lib/saavn trendingSaavn for why a search cannot do this job.
 */

export const runtime = 'nodejs';
// `q` is copied into an upstream search URL; without a cap a megabyte of `q`
// becomes a megabyte of outbound request.
const MAX_QUERY_LENGTH = 120;

export const GET = withEncryptedResponse(async (request) => {
  const params = new URL(request.url).searchParams;
  const q = (params.get('q') ?? '').trim().slice(0, MAX_QUERY_LENGTH);
  if (!q) {
    return NextResponse.json({ error: 'q is required' }, { status: 400 });
  }
  if (params.get('kind') === 'trending') {
    return NextResponse.json({ results: await trendingSaavn(q) });
  }
  if (params.get('kind') === 'lists') {
    return NextResponse.json({ results: await searchSaavnLists(q) });
  }
  const results = await searchSaavn(q, 20);
  return NextResponse.json({ results });
});
