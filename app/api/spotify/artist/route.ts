import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { singleflight } from '@/lib/singleflight';

/**
 * The display name for a Spotify artist id.
 *
 * A Spotify /artist/ link carries no track list — it's an identity, not an
 * importable playlist — so it can't go through the import pipeline. Instead we
 * turn the id into the artist's NAME here and open the app's own name-driven
 * artist screen (the JioSaavn catalogue). Spotify's public oEmbed endpoint
 * returns that name in `title` with no account, key or token — the same
 * endpoint the cover-art route already uses. Runs server-side because Spotify
 * oEmbed sends no CORS header, so a browser fetch would be blocked.
 */

export const runtime = 'nodejs';

const ID = /^[A-Za-z0-9]{22}$/;

async function nameFor(id: string): Promise<string | null> {
  return singleflight(`spotify:artist:${id}`, async () => {
    try {
      const res = await fetch(
        `https://open.spotify.com/oembed?url=https://open.spotify.com/artist/${id}`,
        {
          headers: { Accept: 'application/json' },
          next: { revalidate: 86_400 },
          signal: AbortSignal.timeout(6000),
        },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { title?: unknown };
      const name = typeof data.title === 'string' ? data.title.trim() : '';
      return name.length ? name : null;
    } catch {
      return null;
    }
  });
}

export const GET = withEncryptedResponse(async (request: Request) => {
  const id = (new URL(request.url).searchParams.get('id') ?? '').trim();
  if (!ID.test(id)) {
    return NextResponse.json({ name: null }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const name = await nameFor(id);
  return NextResponse.json(
    { name },
    {
      headers: {
        'Cache-Control': name
          ? 'public, s-maxage=86400, stale-while-revalidate=604800'
          : 'no-store',
      },
    },
  );
});
