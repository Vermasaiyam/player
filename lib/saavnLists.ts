/**
 * Albums and curated playlists out of JioSaavn's autocomplete response — the
 * "dhurandhar songs" → the film's album (and the editorial playlists) result
 * the song search alone never showed. Each carries its public jiosaavn.com URL,
 * which the ordinary link import already opens: so a hit plays and is
 * remembered exactly like a pasted JioSaavn link.
 *
 * NO IMPORTS: `npm test` runs this file type-stripped under `node --test`.
 */

export type SaavnListHit = {
  title: string;
  /** An album's composer, or a playlist's editor line. */
  subtitle?: string;
  image?: string;
  /** Public jiosaavn.com URL — what the import opens. */
  url: string;
  kind: 'album' | 'playlist';
};

function decode(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

/** Up to four albums then four playlists; covers bumped to 500×500; entries
 *  with no public URL dropped — there would be nothing to open. */
export function parseSaavnLists(body: unknown): SaavnListHit[] {
  if (!body || typeof body !== 'object') return [];
  const b = body as Record<string, unknown>;
  const out: SaavnListHit[] = [];
  for (const section of ['albums', 'playlists'] as const) {
    const block = b[section] as { data?: unknown } | undefined;
    const data = Array.isArray(block?.data) ? (block!.data as Record<string, unknown>[]) : [];
    for (const r of data.slice(0, 4)) {
      if (!r || typeof r !== 'object') continue;
      const title = decode(String(r.title ?? '')).trim();
      const url = String(r.url ?? r.perma_url ?? '');
      if (!title || !url.startsWith('http')) continue;
      // An album credits its composer under `music`; a playlist only carries a
      // description ("Saavn Editor").
      const sub = decode(String(r.music ?? r.description ?? '')).trim();
      const image = String(r.image ?? '').replace('50x50', '500x500').replace('150x150', '500x500');
      out.push({
        title,
        ...(sub ? { subtitle: sub } : {}),
        ...(image ? { image } : {}),
        url,
        kind: section === 'albums' ? 'album' : 'playlist',
      });
    }
  }
  return out;
}

/** Filler a listener types around a film/album/artist name that only narrows
 *  JioSaavn's autocomplete ("dhurandar songs", "animal movie all songs"). */
const FILLER =
  /\b(songs?|playlists?|albums?|movie|film|all|full|hits?|music|ost|soundtrack|gaane|gane|ke|ka|ki)\b/gi;

/** The queries worth asking for `query`: as typed, then with the filler
 *  stripped when that leaves something different. Empty for a blank query. */
export function listQueries(query: string): string[] {
  const q = query.trim();
  if (!q) return [];
  const bare = q.replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  if (!bare || bare.toLowerCase() === q.toLowerCase()) return [q];
  return [q, bare];
}

/** One list per URL across several autocomplete answers, albums first then
 *  playlists, keeping the order each answer ranked them in. */
export function mergeSaavnLists(batches: SaavnListHit[][]): SaavnListHit[] {
  const seen = new Set<string>();
  const out: SaavnListHit[] = [];
  for (const kind of ['album', 'playlist'] as const) {
    for (const b of batches) {
      for (const l of b) {
        if (l.kind === kind && !seen.has(l.url)) {
          seen.add(l.url);
          out.push(l);
        }
      }
    }
  }
  return out;
}
