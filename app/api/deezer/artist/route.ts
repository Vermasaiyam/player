import { NextResponse } from 'next/server';
import { withEncryptedResponse } from '@/lib/responseEncryption';
import { singleflight } from '@/lib/singleflight';

/**
 * The display name for a Deezer artist id.
 *
 * A Deezer /artist/<id> link uses an opaque numeric id, not a name slug, so —
 * unlike Apple/JioSaavn/Gaana artist links — it can't be read from the URL. Deezer's
 * public API is keyless: `api.deezer.com/artist/<id>` returns `{ name }`. We
 * resolve here (server-side; the browser can't reach it cross-origin) and open
 * the app's own name-driven artist screen.
 */

export const runtime = 'nodejs';

const ID = /^\d{1,18}$/;

async function nameFor(id: string): Promise<string | null> {
  return singleflight(`deezer:artist:${id}`, async () => {
    try {
      const res = await fetch(`https://api.deezer.com/artist/${id}`, {
        headers: { Accept: 'application/json' },
        next: { revalidate: 86_400 },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { name?: unknown; error?: unknown };
      if (data.error) return null;
      const name = typeof data.name === 'string' ? data.name.trim() : '';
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
