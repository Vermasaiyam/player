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
/**
 * A song title and artist, generously. Without a cap, `q` is copied straight
 * into an upstream YouTube search URL — a megabyte of `q` becomes a megabyte of
 * outbound request, five times per call.
 */
const MAX_QUERY_LENGTH = 200;

export const GET = withEncryptedResponse(async (request) => {
  const params = new URL(request.url).searchParams;
  const queries = params
    .getAll('q')
    .flatMap((q) => q.split('\n'))
    .map((q) => q.trim().slice(0, MAX_QUERY_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_QUERIES);

  if (!queries.length) {
    return NextResponse.json({ error: 'q is required' }, { status: 400 });
  }

  /**
   * Video ids the caller has already tried and found unplayable — the embed
   * loads them and ignores playVideo() forever (label uploads blocked from
   * embedding). Strict 11-char id shape, because these go into nothing but a
   * comparison; anything else is discarded.
   */
  const exclude = params
    .getAll('not')
    .filter((id) => /^[A-Za-z0-9_-]{11}$/.test(id))
    .slice(0, 8);

  // Sequential on purpose: each search page is ~1MB, and hammering several at
  // once is both slower in practice and far more likely to get throttled.
  /**
   * Null-prototype: the keys here are raw user text, and `results['__proto__']
   * = {…}` on a plain `{}` invokes the prototype setter rather than creating a
   * property. Nothing downstream is exploitable today, but a map keyed by
   * untrusted strings should not inherit from Object in the first place.
   */
  const results: Record<string, { id: string; title: string } | null> = Object.create(null);
  for (const query of queries) {
    results[query] = await resolveOnYouTube(query, exclude);
  }

  return NextResponse.json(
    { results },
    { headers: { 'Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=604800' } },
  );
});
