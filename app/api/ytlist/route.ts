import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { fetchYouTubeList } from '@/lib/ytlist';
import { SIGNED_IN_TRACK_LIMIT } from '@/lib/limits';

/**
 * The contents of a YouTube playlist — for merging into a queue that is already
 * playing (loading it into the embed would stop the music, which is the one
 * thing adding songs must not do) and for the songs past the two hundredth,
 * which the embed will not play at all.
 *
 * `limit` is what the caller is willing to wait for: the page beyond the first
 * hundred songs is fetched one continuation at a time, so asking for more is
 * asking for more upstream requests. It is clamped here rather than trusted —
 * nothing stops anyone calling this with a made-up number.
 */

export const runtime = 'nodejs';

const LIST_ID = /^[A-Za-z0-9_-]{10,50}$/;

export const GET = withEncryptedResponse(async (request) => {
  const params = new URL(request.url).searchParams;
  const list = params.get('list') ?? '';

  if (!LIST_ID.test(list)) {
    return NextResponse.json({ error: 'That is not a playlist link.' }, { status: 400 });
  }

  const asked = Number(params.get('limit'));
  const limit = Number.isFinite(asked)
    ? Math.min(SIGNED_IN_TRACK_LIMIT, Math.max(1, Math.floor(asked)))
    : 200;

  const tracks = await fetchYouTubeList(list, limit);
  if (!tracks.length) {
    return NextResponse.json(
      {
        error:
          'Could not read that playlist. It needs to be public or unlisted — private playlists cannot be opened here.',
      },
      { status: 404 },
    );
  }

  return NextResponse.json(
    { tracks },
    { headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=86400' } },
  );
});
