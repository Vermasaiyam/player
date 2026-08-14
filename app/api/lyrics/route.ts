import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { singleflight } from '@/lib/singleflight';

/**
 * Lyrics via LRCLIB (https://lrclib.net) — a free, open, key-less lyrics
 * database that also serves TIME-SYNCED lyrics in LRC format. Proxied here so
 * the browser makes one same-origin (and encrypted) request, and so responses
 * can be cached instead of hammering a volunteer-run service.
 *
 * Their guidance is to identify your client in the User-Agent, which we do.
 */

export const runtime = 'nodejs';

const DAY = 86_400;
const UA = 'Mehfil/1.0 (https://github.com/Vermasaiyam/player)';

type LrcLibTrack = {
  trackName?: string;
  artistName?: string;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
};

/**
 * Coalesced per path. LRCLIB is volunteer-run and free — being one polite
 * caller per distinct query, however many listeners are on the same song, is
 * the least we can do.
 */
function lrclib(path: string): Promise<unknown | null> {
  return singleflight(`lrclib:${path}`, async () => {
    try {
      const res = await fetch(`https://lrclib.net/api/${path}`, {
        headers: { 'User-Agent': UA, Accept: 'application/json' },
        next: { revalidate: DAY },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null; // no lyrics is a normal outcome, not an error
    }
  });
}

export const GET = withEncryptedResponse(async (request) => {
  const params = new URL(request.url).searchParams;
  const title = (params.get('title') ?? '').trim().slice(0, 200);
  const artist = (params.get('artist') ?? '').trim().slice(0, 120);
  const duration = Number(params.get('duration'));

  if (!title) {
    return NextResponse.json({ error: 'title is required' }, { status: 400 });
  }

  // Exact match first: with a duration LRCLIB can pick the right recording.
  const exact = new URLSearchParams({ track_name: title });
  if (artist) exact.set('artist_name', artist);
  if (Number.isFinite(duration) && duration > 0) {
    exact.set('duration', String(Math.round(duration)));
  }

  let hit = (await lrclib(`get?${exact}`)) as LrcLibTrack | null;

  // Fall back to search: titles from YouTube rarely match a clean track name.
  if (!hit?.syncedLyrics && !hit?.plainLyrics) {
    const found = (await lrclib(
      `search?${new URLSearchParams({ q: `${artist} ${title}`.trim() })}`,
    )) as LrcLibTrack[] | null;
    if (Array.isArray(found) && found.length) {
      hit = found.find((t) => t.syncedLyrics) ?? found.find((t) => t.plainLyrics) ?? null;
    }
  }

  return NextResponse.json(
    {
      found: Boolean(hit?.syncedLyrics || hit?.plainLyrics),
      synced: hit?.syncedLyrics ?? null,
      plain: hit?.plainLyrics ?? null,
      matched: hit ? { title: hit.trackName ?? null, artist: hit.artistName ?? null } : null,
    },
    { headers: { 'Cache-Control': `public, s-maxage=${DAY}, stale-while-revalidate=604800` } },
  );
});
