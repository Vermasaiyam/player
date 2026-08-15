import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { PLATFORM_NAME, parseSource } from '@/lib/importLinks';
import { fetchList } from '@/lib/importList';

/**
 * Reads a playlist, album or song from any service we can read without a key —
 * Spotify, Apple Music, JioSaavn, Gaana, Deezer — into a plain track list
 * (titles, artists, durations, covers).
 *
 * Nothing is played from here: each track is matched to a YouTube video
 * separately, on demand, by `/api/resolve`.
 *
 * There is no cap of our own. There used to be one at 100, which silently cut
 * long playlists off and blamed a limit that was never ours to impose. What the
 * source puts in one response is the only ceiling.
 */

export const runtime = 'nodejs';

export const GET = withEncryptedResponse(async (request) => {
  const url = new URL(request.url).searchParams.get('url') ?? '';
  const source = parseSource(url);

  if (!source) {
    return NextResponse.json(
      { error: 'That does not look like a playlist, album or song link.' },
      { status: 400 },
    );
  }

  const list = await fetchList(source);
  if (!list) {
    const name = PLATFORM_NAME[source.platform];
    return NextResponse.json(
      {
        error: `Mehfil could not open that ${name} link. It needs to be public — private and collaborative playlists cannot be read.`,
      },
      { status: 404 },
    );
  }

  return NextResponse.json(list, {
    headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
  });
});
