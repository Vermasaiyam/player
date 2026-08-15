import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { fetchSpotifyList, parseSpotify } from '@/lib/spotify';

/**
 * Reads a Spotify playlist, album or track into a plain track list (titles,
 * artists, durations) with no Spotify account or key. Each track is matched to
 * YouTube separately, on demand, by `/api/resolve`.
 */

export const runtime = 'nodejs';

/**
 * No cap of our own. There used to be one at 100, which silently cut long
 * playlists off and showed "long playlists are limited" for something that was
 * never our limit to impose. What Spotify puts in the embed page is the only
 * ceiling now — measured, that is the whole playlist.
 */

export const GET = withEncryptedResponse(async (request) => {
  const url = new URL(request.url).searchParams.get('url') ?? '';
  const parsed = parseSpotify(url);

  if (!parsed) {
    return NextResponse.json({ error: 'That does not look like a Spotify playlist, album or song link.' }, { status: 400 });
  }

  const list = await fetchSpotifyList(parsed.kind, parsed.id);
  if (!list) {
    return NextResponse.json(
      {
        error:
          'Mehfil could not open that Spotify playlist. It needs to be public — private and collaborative playlists cannot be read.',
      },
      { status: 404 },
    );
  }

  return NextResponse.json(list, {
    headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
  });
});
