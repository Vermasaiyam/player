import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { resolveOnYouTube } from '@/lib/resolve';

/**
 * "Artist — Title" → the best matching YouTube video id.
 *
 * Server-side because YouTube's search page cannot be fetched from a browser,
 * and because the result is worth caching hard: the best match for a song does
 * not change. Accepts up to a handful of queries per call so the queue can warm
 * the next few tracks in one round trip.
 */

export const runtime = 'nodejs';
const MAX_QUERIES = 5;

export const GET = withEncryptedResponse(async (request) => {
  const params = new URL(request.url).searchParams;
  const queries = params
    .getAll('q')
    .flatMap((q) => q.split('\n'))
    .map((q) => q.trim())
    .filter(Boolean)
    .slice(0, MAX_QUERIES);

  if (!queries.length) {
    return NextResponse.json({ error: 'q is required' }, { status: 400 });
  }

  // Sequential on purpose: each search page is ~1MB, and hammering several at
  // once is both slower in practice and far more likely to get throttled.
  const results: Record<string, { id: string; title: string } | null> = {};
  for (const query of queries) {
    results[query] = await resolveOnYouTube(query);
  }

  return NextResponse.json(
    { results },
    { headers: { 'Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=604800' } },
  );
});
