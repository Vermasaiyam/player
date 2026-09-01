import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { artistSongsSaavn, searchSaavn } from '@/lib/saavn';

/**
 * An ARTIST's real catalogue (top songs) for the artist screen. The plain
 * /api/saavn-search of a bare artist name returns the same mega-hit repeated
 * (see artistSongsSaavn); this reads the artist's page instead. Falls back to
 * the plain search when the artist page can't be reached, so it's never worse.
 *
 * Server-side because JioSaavn sends no CORS headers. Display fields only —
 * playback resolves each song on demand like an imported track.
 */

export const runtime = 'nodejs';
const MAX_QUERY_LENGTH = 120;

export const GET = withEncryptedResponse(async (request) => {
  const q = (new URL(request.url).searchParams.get('q') ?? '')
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
  if (!q) {
    return NextResponse.json({ error: 'q is required' }, { status: 400 });
  }
  let results = await artistSongsSaavn(q);
  if (results.length === 0) results = await searchSaavn(q, 20);
  return NextResponse.json({ results });
});
