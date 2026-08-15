import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { fetchYouTubeMix } from '@/lib/ytmix';

/**
 * The contents of a YouTube Mix. Separate from `/api/ytlist` because a mix has
 * no playlist page — it only exists as the queue beside a playing video.
 */

export const runtime = 'nodejs';

const LIST_ID = /^RD[A-Za-z0-9_-]{2,48}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export const GET = withEncryptedResponse(async (request) => {
  const params = new URL(request.url).searchParams;
  const list = params.get('list') ?? '';
  const seed = params.get('v') ?? '';

  if (!LIST_ID.test(list) || !VIDEO_ID.test(seed)) {
    return NextResponse.json({ error: 'That is not a mix link.' }, { status: 400 });
  }

  const mix = await fetchYouTubeMix(list, seed);
  if (!mix.tracks.length) {
    return NextResponse.json(
      {
        error:
          'Could not read that mix. If the video it is built around is private, age-restricted or gone, YouTube will not hand the mix over.',
      },
      { status: 404 },
    );
  }

  return NextResponse.json(
    mix,
    { headers: { 'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=86400' } },
  );
});
