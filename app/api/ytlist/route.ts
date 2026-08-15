import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { fetchYouTubeList } from '@/lib/ytlist';

/**
 * The contents of a YouTube playlist, for merging into a queue that is already
 * playing. Loading it into the embed would stop the music, which is the one
 * thing adding songs must not do.
 */

export const runtime = 'nodejs';

const LIST_ID = /^[A-Za-z0-9_-]{10,50}$/;

export const GET = withEncryptedResponse(async (request) => {
  const list = new URL(request.url).searchParams.get('list') ?? '';

  if (!LIST_ID.test(list)) {
    return NextResponse.json({ error: 'That is not a playlist link.' }, { status: 400 });
  }

  const tracks = await fetchYouTubeList(list);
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
