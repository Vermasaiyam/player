import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { fetchSpotifyList, parseSpotify } from '@/lib/spotify';

/**
 * Reads a Spotify playlist, album or track into a plain track list (titles,
 * artists, durations) with no Spotify account or key. Each track is matched to
 * YouTube separately, on demand, by `/api/resolve`.
 */

export const runtime = 'nodejs';
const MAX_TRACKS = 100;

export const GET = withEncryptedResponse(async (request) => {
  const url = new URL(request.url).searchParams.get('url') ?? '';
  const parsed = parseSpotify(url);

  if (!parsed) {
    return NextResponse.json({ error: 'Not a Spotify playlist, album or track link.' }, { status: 400 });
  }

  const list = await fetchSpotifyList(parsed.kind, parsed.id, MAX_TRACKS);
  if (!list) {
    return NextResponse.json(
      {
        error:
          'Could not read that Spotify link. Private and collaborative playlists are not readable — the list has to be public.',
      },
      { status: 404 },
    );
  }

  return NextResponse.json(list, {
    headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
  });
});
