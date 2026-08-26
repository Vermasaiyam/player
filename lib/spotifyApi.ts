import type { SpotifyList, SpotifyTrack } from './spotify';

/**
 * The OFFICIAL Spotify Web API path — the only way to GUARANTEE a complete
 * playlist, because it paginates deterministically (limit/offset/`next`) instead
 * of scraping the embed page, which can server-render a partial track list.
 *
 * Client-credentials flow: no user login, works for any PUBLIC playlist / album
 * / track. Server-only — the secret lives in SPOTIFY_CLIENT_SECRET (never
 * NEXT_PUBLIC), and this module is imported only by server routes.
 *
 * Enabled only when both SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are set;
 * otherwise the caller (lib/spotify) falls back to the embed reader unchanged.
 */

// Read at module load — present at runtime once the deployment was BUILT with
// SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET in scope (Vercel bakes env at build,
// so adding them requires a redeploy to take effect).
const ID = process.env.SPOTIFY_CLIENT_ID;
const SECRET = process.env.SPOTIFY_CLIENT_SECRET;

export function spotifyApiConfigured(): boolean {
  return Boolean(ID && SECRET);
}

// A token lives ~1h; cache it in the module so a burst of imports shares one.
let token: { value: string; expires: number } | null = null;

async function accessToken(): Promise<string | null> {
  if (!ID || !SECRET) return null;
  if (token && token.expires > Date.now() + 30_000) return token.value;
  try {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${Buffer.from(`${ID}:${SECRET}`).toString('base64')}`,
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    token = { value: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
    return token.value;
  } catch {
    return null;
  }
}

type ApiArtist = { name?: string };
type ApiImage = { url?: string; width?: number };
type ApiTrack = {
  name?: string;
  duration_ms?: number;
  id?: string;
  artists?: ApiArtist[];
  album?: { images?: ApiImage[] };
};
type ApiPage<T> = { items?: T[]; next?: string | null };

/** One API track → our SpotifyTrack shape. Pure, so it is unit-tested. */
export function mapApiTrack(t: ApiTrack | null | undefined): SpotifyTrack | null {
  if (!t || !t.name) return null;
  return {
    title: t.name.trim(),
    artist: (t.artists ?? []).map((a) => a?.name).filter(Boolean).join(', '),
    durationMs: typeof t.duration_ms === 'number' ? t.duration_ms : 0,
    sid: t.id ?? null,
  };
}

async function getJson<T>(url: string, tok: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${tok}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Follow `next` until exhausted, mapping every page's items. */
async function allPages(firstUrl: string, tok: string): Promise<SpotifyTrack[]> {
  const out: SpotifyTrack[] = [];
  let url: string | null = firstUrl;
  // A hard ceiling so a pathological `next` loop cannot run forever; 100/page
  // means 200 pages is 20,000 tracks, far past any real playlist.
  for (let guard = 0; url && guard < 200; guard++) {
    const page: ApiPage<{ track?: ApiTrack } | ApiTrack> | null = await getJson(url, tok);
    if (!page?.items) break;
    for (const item of page.items) {
      // Playlist items wrap the track ({ track }); album items ARE the track.
      const track = (item as { track?: ApiTrack }).track ?? (item as ApiTrack);
      const mapped = mapApiTrack(track);
      if (mapped) out.push(mapped);
    }
    url = page.next ?? null;
  }
  return out;
}

const cover = (images?: ApiImage[]): string | undefined =>
  images?.slice().sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;

/**
 * A complete list from the official API, or null when unconfigured / the call
 * fails (caller then uses the embed). `kind` is 'playlist' | 'album' | 'track'.
 */
export async function fetchSpotifyListViaApi(
  kind: 'playlist' | 'album' | 'track',
  id: string,
): Promise<SpotifyList | null> {
  const tok = await accessToken();
  if (!tok) return null;

  if (kind === 'track') {
    const t = await getJson<ApiTrack>(`https://api.spotify.com/v1/tracks/${id}`, tok);
    const mapped = mapApiTrack(t ?? undefined);
    if (!mapped) return null;
    return { kind, title: t?.name?.trim() || 'Spotify track', art: cover(t?.album?.images) ?? null, tracks: [mapped] };
  }

  const base = kind === 'playlist' ? 'playlists' : 'albums';
  const meta = await getJson<{ name?: string; images?: ApiImage[] }>(
    `https://api.spotify.com/v1/${base}/${id}?fields=name,images`,
    tok,
  );
  const first = `https://api.spotify.com/v1/${base}/${id}/tracks?limit=100&offset=0`;
  const tracks = await allPages(first, tok);
  if (!tracks.length) return null;
  return {
    kind,
    title: (meta?.name ?? 'Spotify playlist').trim(),
    art: cover(meta?.images) ?? null,
    tracks,
  };
}
