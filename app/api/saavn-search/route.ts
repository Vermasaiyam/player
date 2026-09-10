import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { searchSaavn, searchSaavnLists } from '@/lib/saavn';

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
  if (params.get('kind') === 'lists') {
    return NextResponse.json({ results: await searchSaavnLists(q) });
  }
  const results = await searchSaavn(q, 20);
  return NextResponse.json({ results });
});
