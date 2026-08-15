import { usePlayer } from '@/store/player';
import { cacheGet, cacheSetMany } from '@/lib/trackCache';

/**
 * Fills in each Spotify track's own cover, in the background.
 *
 * An import arrives with titles and artists and one picture for the whole
 * playlist, so the queue showed the same mosaic sixteen times. Covers are looked
 * up in small batches, from cache first, and written into the tracks as they
 * land — the list is usable throughout and nothing waits on this.
 *
 * Kept out of the load path deliberately: opening a playlist must not get slower
 * because it also wants to be prettier.
 */

const BATCH = 10;
/** One request in flight at a time: this is decoration, not the main event. */
let running = false;

export async function hydrateSpotifyArt(): Promise<void> {
  if (running) return;
  running = true;
  try {
    // Whatever a previous visit already looked up, applied in one pass and for
    // free — a re-opened playlist has its covers before the first request.
    applyCached();

    for (;;) {
      const pending = missingIds().slice(0, BATCH);
      if (!pending.length) return;

      const art = await fetchArt(pending);
      // Remember the misses too, as null, or a playlist with an unavailable
      // track asks for it again on every visit.
      cacheSetMany(
        'art',
        Object.fromEntries(pending.map((id) => [id, art[id] ?? null])),
      );
      applyArt(art);

      // The list changed underneath us (someone loaded another one): stop.
      if (!usePlayer.getState().tracks.some((t) => t.sid)) return;
    }
  } finally {
    running = false;
  }
}

function missingIds(): string[] {
  return usePlayer
    .getState()
    .tracks.filter((t) => t.sid && !t.art && !t.id && cacheGet<string | null>('art', t.sid!) === undefined)
    .map((t) => t.sid!);
}

function applyCached(): void {
  const art: Record<string, string> = {};
  for (const t of usePlayer.getState().tracks) {
    if (!t.sid || t.art) continue;
    const hit = cacheGet<string | null>('art', t.sid);
    if (hit) art[t.sid] = hit;
  }
  applyArt(art);
}

function applyArt(art: Record<string, string>): void {
  if (!Object.keys(art).length) return;
  const state = usePlayer.getState();
  state.set({
    tracks: state.tracks.map((t) => (t.sid && art[t.sid] && !t.art ? { ...t, art: art[t.sid] } : t)),
  });
}

async function fetchArt(ids: string[]): Promise<Record<string, string>> {
  try {
    const res = await fetch(`/api/spotify/art?ids=${ids.join(',')}`);
    if (!res.ok) return {};
    const data = (await res.json()) as { art?: Record<string, string> };
    return data.art ?? {};
  } catch {
    return {};
  }
}
